from __future__ import annotations

import importlib.util
import unittest
from pathlib import Path
from types import SimpleNamespace


MODULE_PATH = Path(__file__).with_name("vector_backend.py")
SPEC = importlib.util.spec_from_file_location("autosnab_vector_backend", MODULE_PATH)
assert SPEC and SPEC.loader
backend = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(backend)


class FakeVector(list[float]):
    def tolist(self) -> list[float]:
        return list(self)


class FakeModel:
    def __init__(self) -> None:
        self.calls: list[list[str]] = []

    def get_sentence_embedding_dimension(self) -> int:
        return 3

    def encode(self, texts, **_kwargs):
        self.calls.append(list(texts))
        return [FakeVector([1.0, 0.0, 0.0]) for _ in texts]


class FakeQdrant:
    def __init__(self, exists: bool = False, points_count: int = 0) -> None:
        self.exists = exists
        self.points_count = points_count
        self.created: list[str] = []
        self.upserts: list[list] = []

    def collection_exists(self, _name: str) -> bool:
        return self.exists

    def get_collection(self, _name: str):
        vectors = SimpleNamespace(size=3)
        return SimpleNamespace(
            config=SimpleNamespace(params=SimpleNamespace(vectors=vectors)),
            points_count=self.points_count,
        )

    def create_collection(self, collection_name: str, **_kwargs) -> None:
        self.created.append(collection_name)

    def upsert(self, _collection_name: str = "", points=None, **_kwargs) -> None:
        self.upserts.append(list(points or []))


class VectorBackendTests(unittest.TestCase):
    def setUp(self) -> None:
        self.original_model = backend._model
        self.original_fingerprint = backend._catalog_fingerprint

    def tearDown(self) -> None:
        backend._model = self.original_model
        backend._catalog_fingerprint = self.original_fingerprint

    def test_full_default_catalog_contains_3169_products(self) -> None:
        products = backend._load_catalog()
        self.assertEqual(3169, len(products))
        self.assertEqual("naturovo-00001", products[0].id)

    def test_collection_version_changes_with_catalog_or_model_fingerprint(self) -> None:
        products = backend._load_catalog()[:2]
        first = backend._fingerprint(products)
        second = backend._fingerprint(products[:1])
        self.assertNotEqual(first, second)
        self.assertNotEqual(backend._collection_name(first), backend._collection_name(second))

    def test_compatible_complete_collection_reuses_existing_embeddings(self) -> None:
        products = backend._load_catalog()[:2]
        model = FakeModel()
        client = FakeQdrant(exists=True, points_count=len(products))
        backend._model = model
        backend._catalog_fingerprint = backend._fingerprint(products)

        backend._ensure_collection(client, "existing", 3, products, model, backend._catalog_fingerprint)

        self.assertEqual([], model.calls)
        self.assertEqual([], client.upserts)

    def test_missing_collection_generates_and_upserts_embeddings(self) -> None:
        products = backend._load_catalog()[:3]
        model = FakeModel()
        client = FakeQdrant(exists=False)
        backend._model = model
        backend._catalog_fingerprint = backend._fingerprint(products)

        backend._ensure_collection(client, "new", 3, products, model, backend._catalog_fingerprint)

        self.assertEqual(["new"], client.created)
        self.assertEqual(3, sum(len(batch) for batch in client.upserts))
        payload = client.upserts[0][0].payload
        self.assertEqual(products[0].id, payload["productId"])
        self.assertEqual(backend.MODEL_NAME, payload["embeddingModel"])

    def test_point_ids_are_stable_qdrant_uuids(self) -> None:
        first = backend._point_id("product-42")
        self.assertEqual(first, backend._point_id("product-42"))
        self.assertNotEqual(first, backend._point_id("product-43"))


if __name__ == "__main__":
    unittest.main()
