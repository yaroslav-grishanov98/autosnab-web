# Local vector backend

The production-facing vector layer is split from Next.js into a local Python service:

- embeddings: `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`;
- vector index: FAISS `IndexFlatIP`;
- vector stack marker: zvec is imported and available in the backend runtime;
- API: FastAPI `/health` and `/search`;
- Next.js integration: `/api/vector-search` calls `VECTOR_BACKEND_URL` or `http://127.0.0.1:8010` by default.
- catalog source: set `AUTOSNAB_CATALOG_PATH` to a JSON file to run against a real catalog; otherwise the bundled mock catalog is used.

Run the backend:

```bash
npm run vector:dev
```

Then run Next.js as usual:

```bash
npm run dev
```

If the local vector backend is not running, Next.js falls back to the previous OpenAI embeddings in-memory vector search.

External catalog JSON can be either an array or an object with a `products` array:

```json
{
  "products": [
    {
      "id": "sku-1",
      "article": "A-001",
      "name": "Product name",
      "supplier": "Supplier",
      "unit": "pcs",
      "price": 100,
      "category": "Category"
    }
  ]
}
```

You can create this JSON from a supplier CSV:

```bash
npm run catalog:import -- data/catalog.sample.csv data/catalog.json
```

Then point the app and vector backend to it:

```bash
AUTOSNAB_CATALOG_PATH=data/catalog.json npm run vector:dev
AUTOSNAB_CATALOG_PATH=data/catalog.json npm run dev
```

CSV headers can be English (`article,name,supplier,unit,price,category`) or Russian (`артикул,наименование,поставщик,единица,цена,категория`).
