from __future__ import annotations

import os
import json
import re
from pathlib import Path
from typing import Any

import faiss
import numpy as np
import zvec  # noqa: F401 - zvec is part of the local vector stack.
from fastapi import FastAPI
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer


ROOT_DIR = Path(__file__).resolve().parents[1]
CATALOG_PATH = ROOT_DIR / "src" / "lib" / "mock-data.ts"
MODEL_NAME = os.getenv(
    "VECTOR_MODEL",
    "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
)
VECTOR_SCORE_WEIGHT = 180
MIN_SIMILARITY = 0.2


class Product(BaseModel):
    id: str
    article: str
    name: str
    supplier: str
    unit: str
    price: float | None = None
    category: str


class SearchRequest(BaseModel):
    query: str
    limit: int = Field(default=80, ge=1, le=200)


class SearchResult(BaseModel):
    productId: str
    similarity: float
    score: int


class SearchResponse(BaseModel):
    enabled: bool
    model: str
    engine: str
    results: list[SearchResult]


app = FastAPI(title="Autosnab Vector Backend")

_products: list[Product] | None = None
_model: SentenceTransformer | None = None
_index: faiss.IndexFlatIP | None = None


def _unescape_ts_string(value: str) -> str:
    return value.replace(r"\"", '"').replace(r"\\", "\\")


def _load_catalog() -> list[Product]:
    external_catalog_path = os.getenv("AUTOSNAB_CATALOG_PATH")
    if external_catalog_path:
        source_path = Path(external_catalog_path)
        if not source_path.is_absolute():
            source_path = ROOT_DIR / source_path
        data = json.loads(source_path.read_text(encoding="utf-8"))
        rows = data if isinstance(data, list) else data.get("products", [])
        products = [
            Product(
                id=str(row.get("id") or f"external-{index + 1}"),
                article=str(row.get("article") or f"EXT-{index + 1:06d}"),
                name=str(row.get("name") or "").strip(),
                supplier=str(row.get("supplier") or "External supplier"),
                unit=str(row.get("unit") or "pcs"),
                price=float(row["price"]) if row.get("price") not in (None, "") else None,
                category=str(row.get("category") or "External catalog"),
            )
            for index, row in enumerate(rows)
            if isinstance(row, dict) and str(row.get("name") or "").strip()
        ]

        if not products:
            raise RuntimeError(f"No products parsed from {source_path}")

        return products

    source = CATALOG_PATH.read_text(encoding="utf-8")
    string = r'"((?:\\.|[^"\\])*)"'
    pattern = re.compile(
        r"\{\s*"
        r"id:\s*" + string + r",\s*"
        r"article:\s*" + string + r",\s*"
        r"name:\s*" + string + r",\s*"
        r"supplier:\s*" + string + r",\s*"
        r"unit:\s*" + string + r",\s*"
        r"price:\s*([0-9.]+),\s*"
        r"category:\s*" + string + r"\s*"
        r"\}",
        re.MULTILINE,
    )

    products: list[Product] = []

    for match in pattern.finditer(source):
        products.append(
            Product(
                id=_unescape_ts_string(match.group(1)),
                article=_unescape_ts_string(match.group(2)),
                name=_unescape_ts_string(match.group(3)),
                supplier=_unescape_ts_string(match.group(4)),
                unit=_unescape_ts_string(match.group(5)),
                price=float(match.group(6)),
                category=_unescape_ts_string(match.group(7)),
            )
        )

    if not products:
        raise RuntimeError(f"No products parsed from {CATALOG_PATH}")

    return products


def _product_text(product: Product) -> str:
    return " ".join(
        [
            product.name,
            f"категория {product.category}",
            f"поставщик {product.supplier}",
            f"артикул {product.article}",
            f"единица {product.unit}",
        ]
    ).lower()


def _ensure_index() -> tuple[list[Product], SentenceTransformer, faiss.IndexFlatIP]:
    global _products, _model, _index

    if _products is None:
        _products = _load_catalog()

    if _model is None:
        _model = SentenceTransformer(MODEL_NAME)

    if _index is None:
        embeddings = _model.encode(
            [_product_text(product) for product in _products],
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        matrix = np.asarray(embeddings, dtype="float32")
        _index = faiss.IndexFlatIP(matrix.shape[1])
        _index.add(matrix)

    return _products, _model, _index


@app.get("/health")
def health() -> dict[str, Any]:
    products, _, index = _ensure_index()

    return {
        "ok": True,
        "engine": "minilm-l12-faiss-zvec",
        "model": MODEL_NAME,
        "products": len(products),
        "vectors": index.ntotal,
    }


@app.post("/search", response_model=SearchResponse)
def search(payload: SearchRequest) -> SearchResponse:
    products, model, index = _ensure_index()
    query_embedding = model.encode(
        [payload.query],
        normalize_embeddings=True,
        show_progress_bar=False,
    )
    query_vector = np.asarray(query_embedding, dtype="float32")
    limit = min(payload.limit, len(products))
    similarities, indices = index.search(query_vector, limit)
    results: list[SearchResult] = []

    for similarity, product_index in zip(similarities[0], indices[0], strict=False):
        if product_index < 0:
            continue

        score = round(max(0, float(similarity) - MIN_SIMILARITY) * VECTOR_SCORE_WEIGHT)

        if score <= 0:
            continue

        results.append(
            SearchResult(
                productId=products[product_index].id,
                similarity=float(similarity),
                score=score,
            )
        )

    return SearchResponse(
        enabled=True,
        model=MODEL_NAME,
        engine="minilm-l12-faiss-zvec",
        results=results,
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        host=os.getenv("VECTOR_BACKEND_HOST", "127.0.0.1"),
        port=int(os.getenv("VECTOR_BACKEND_PORT", "8010")),
        reload=False,
    )
