from __future__ import annotations

import hashlib
import json
import os
import re
import threading
import uuid
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from pydantic import BaseModel, Field
from qdrant_client import QdrantClient
from qdrant_client.models import Distance, PointStruct, VectorParams
from sentence_transformers import SentenceTransformer


ROOT_DIR = Path(__file__).resolve().parents[1]


def _load_env_file(path: Path) -> None:
    if not path.exists():
        return

    for raw_line in path.read_text(encoding="utf-8-sig").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))


_load_env_file(ROOT_DIR / ".env.local")

DEFAULT_CATALOG_PATH = ROOT_DIR / "data" / "catalog.price.json"
MOCK_CATALOG_PATH = ROOT_DIR / "src" / "lib" / "mock-data.ts"
MODEL_NAME = os.getenv(
    "VECTOR_MODEL",
    "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2",
)
QDRANT_URL = os.getenv("QDRANT_URL") or os.getenv("Qdrant_URL")
QDRANT_API_KEY = os.getenv("QDRANT_API_KEY") or os.getenv("Qdrant_API_KEY")
QDRANT_COLLECTION = os.getenv("QDRANT_COLLECTION", "autosnab_web_products")
QDRANT_TIMEOUT_SECONDS = float(os.getenv("QDRANT_TIMEOUT_SECONDS", "30"))
EMBEDDING_BATCH_SIZE = int(os.getenv("EMBEDDING_BATCH_SIZE", "128"))
VECTOR_SCORE_WEIGHT = 180
MIN_SIMILARITY = float(os.getenv("VECTOR_MIN_SIMILARITY", "0.2"))
ENGINE_NAME = "minilm-l12-qdrant-cloud"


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


app = FastAPI(title="Autosnab Qdrant Vector Backend")

_products: list[Product] | None = None
_model: SentenceTransformer | None = None
_qdrant: QdrantClient | None = None
_active_collection: str | None = None
_catalog_fingerprint: str | None = None
_initialization_lock = threading.Lock()


def _unescape_ts_string(value: str) -> str:
    return value.replace(r'\"', '"').replace(r"\\", "\\")


def _configured_catalog_path() -> Path:
    configured = os.getenv("AUTOSNAB_CATALOG_PATH", "").strip()
    if not configured:
        return DEFAULT_CATALOG_PATH

    path = Path(configured)
    return path if path.is_absolute() else ROOT_DIR / path


def _product_from_mapping(row: dict[str, Any], index: int) -> Product | None:
    name = str(row.get("name") or "").strip()
    if not name:
        return None

    raw_price = row.get("price")
    price = None
    if raw_price not in (None, ""):
        price = float(str(raw_price).replace(",", "."))

    return Product(
        id=str(row.get("id") or f"external-{index + 1}"),
        article=str(row.get("article") or f"EXT-{index + 1:06d}"),
        name=name,
        supplier=str(row.get("supplier") or "External supplier"),
        unit=str(row.get("unit") or "pcs"),
        price=price,
        category=str(row.get("category") or "External catalog"),
    )


def _load_json_catalog(path: Path) -> list[Product]:
    data = json.loads(path.read_text(encoding="utf-8"))
    rows = data if isinstance(data, list) else data.get("products", [])
    products = [
        product
        for index, row in enumerate(rows)
        if isinstance(row, dict) and (product := _product_from_mapping(row, index)) is not None
    ]
    if not products:
        raise RuntimeError(f"No products parsed from {path}")
    return products


def _load_mock_catalog() -> list[Product]:
    source = MOCK_CATALOG_PATH.read_text(encoding="utf-8")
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
    products = [
        Product(
            id=_unescape_ts_string(match.group(1)),
            article=_unescape_ts_string(match.group(2)),
            name=_unescape_ts_string(match.group(3)),
            supplier=_unescape_ts_string(match.group(4)),
            unit=_unescape_ts_string(match.group(5)),
            price=float(match.group(6)),
            category=_unescape_ts_string(match.group(7)),
        )
        for match in pattern.finditer(source)
    ]
    if not products:
        raise RuntimeError(f"No products parsed from {MOCK_CATALOG_PATH}")
    return products


def _load_catalog() -> list[Product]:
    catalog_path = _configured_catalog_path()
    if catalog_path.exists():
        return _load_json_catalog(catalog_path)
    if os.getenv("AUTOSNAB_CATALOG_PATH", "").strip():
        raise FileNotFoundError(f"Configured catalog does not exist: {catalog_path}")
    return _load_mock_catalog()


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


def _fingerprint(products: list[Product]) -> str:
    payload = {
        "model": MODEL_NAME,
        "products": [product.model_dump(mode="json") for product in products],
    }
    encoded = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(encoded.encode("utf-8")).hexdigest()


def _collection_name(fingerprint: str) -> str:
    model_marker = hashlib.sha256(MODEL_NAME.encode("utf-8")).hexdigest()[:8]
    return f"{QDRANT_COLLECTION}_{model_marker}_{fingerprint[:12]}"


def _point_id(product_id: str) -> str:
    return str(uuid.uuid5(uuid.NAMESPACE_URL, f"autosnab:{product_id}"))


def _create_client() -> QdrantClient:
    if not QDRANT_URL or not QDRANT_API_KEY:
        raise RuntimeError("QDRANT_URL and QDRANT_API_KEY are required; no local vector fallback is allowed")

    return QdrantClient(
        url=QDRANT_URL,
        api_key=QDRANT_API_KEY,
        timeout=QDRANT_TIMEOUT_SECONDS,
        prefer_grpc=False,
    )


def _vector_size(model: SentenceTransformer) -> int:
    size = model.get_sentence_embedding_dimension()
    if not size:
        size = len(model.encode(["dimension probe"], normalize_embeddings=True)[0])
    return int(size)


def _ensure_collection(
    client: QdrantClient,
    collection_name: str,
    vector_size: int,
    products: list[Product],
    model: SentenceTransformer,
    catalog_fingerprint: str,
) -> None:
    if client.collection_exists(collection_name):
        info = client.get_collection(collection_name)
        configured_vectors = info.config.params.vectors
        configured_size = getattr(configured_vectors, "size", None)
        if configured_size != vector_size:
            raise RuntimeError(
                f"Qdrant collection {collection_name} has vector size {configured_size}, expected {vector_size}"
            )
        if (info.points_count or 0) >= len(products):
            return
    else:
        client.create_collection(
            collection_name=collection_name,
            vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
        )

    for start in range(0, len(products), EMBEDDING_BATCH_SIZE):
        batch = products[start : start + EMBEDDING_BATCH_SIZE]
        embeddings = model.encode(
            [_product_text(product) for product in batch],
            normalize_embeddings=True,
            show_progress_bar=False,
        )
        points = [
            PointStruct(
                id=_point_id(product.id),
                vector=embedding.tolist(),
                payload={
                    "recordType": "product",
                    "productId": product.id,
                    "catalogFingerprint": catalog_fingerprint,
                    "embeddingModel": MODEL_NAME,
                },
            )
            for product, embedding in zip(batch, embeddings, strict=True)
        ]
        client.upsert(collection_name=collection_name, points=points, wait=True)


def _ensure_backend() -> tuple[list[Product], SentenceTransformer, QdrantClient, str]:
    global _products, _model, _qdrant, _active_collection, _catalog_fingerprint

    if _products is not None and _model is not None and _qdrant is not None and _active_collection:
        return _products, _model, _qdrant, _active_collection

    with _initialization_lock:
        if _products is not None and _model is not None and _qdrant is not None and _active_collection:
            return _products, _model, _qdrant, _active_collection

        products = _load_catalog()
        model = SentenceTransformer(MODEL_NAME)
        client = _create_client()
        fingerprint = _fingerprint(products)
        collection_name = _collection_name(fingerprint)

        _ensure_collection(
            client,
            collection_name,
            _vector_size(model),
            products,
            model,
            fingerprint,
        )

        _products = products
        _model = model
        _qdrant = client
        _active_collection = collection_name
        _catalog_fingerprint = fingerprint
        return products, model, client, collection_name


@app.get("/health")
def health() -> dict[str, Any]:
    products, _, client, collection_name = _ensure_backend()
    info = client.get_collection(collection_name)
    return {
        "ok": True,
        "provider": "qdrant-cloud",
        "engine": ENGINE_NAME,
        "model": MODEL_NAME,
        "collection": collection_name,
        "products": len(products),
        "vectors": info.points_count or 0,
    }


@app.post("/search", response_model=SearchResponse)
def search(payload: SearchRequest) -> SearchResponse:
    products, model, client, collection_name = _ensure_backend()
    query_vector = model.encode(
        [payload.query],
        normalize_embeddings=True,
        show_progress_bar=False,
    )[0].tolist()
    limit = min(payload.limit, len(products))
    points = client.query_points(
        collection_name=collection_name,
        query=query_vector,
        limit=limit,
        score_threshold=MIN_SIMILARITY,
        with_payload=["productId"],
    ).points

    results = [
        SearchResult(
            productId=str(point.payload["productId"]),
            similarity=float(point.score),
            score=round(max(0, float(point.score) - MIN_SIMILARITY) * VECTOR_SCORE_WEIGHT),
        )
        for point in points
        if point.payload and point.payload.get("productId")
    ]
    return SearchResponse(
        enabled=True,
        model=MODEL_NAME,
        engine=ENGINE_NAME,
        results=[result for result in results if result.score > 0],
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        app,
        host=os.getenv("VECTOR_BACKEND_HOST", "127.0.0.1"),
        port=int(os.getenv("VECTOR_BACKEND_PORT", "8010")),
        reload=False,
    )
