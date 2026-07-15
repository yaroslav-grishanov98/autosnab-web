# Qdrant vector backend

Веб-поиск использует исходный проектный стек:

- embeddings: `sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2`;
- vector storage и ANN-поиск: Qdrant Cloud;
- API: FastAPI на `http://127.0.0.1:8010`;
- объединение текстовой и векторной выдачи: RRF в веб-приложении.

FAISS, zvec, in-memory Qdrant и локальный OpenAI vector fallback в веб-поиске не используются.

## Настройка

Обязательные переменные в `.env.local`:

```dotenv
QDRANT_URL=https://your-cluster.cloud.qdrant.io
QDRANT_API_KEY=your-api-key
```

Дополнительные переменные:

```dotenv
QDRANT_COLLECTION=autosnab_web_products
VECTOR_MODEL=sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2
VECTOR_MIN_SIMILARITY=0.2
AUTOSNAB_CATALOG_PATH=data/catalog.price.json
```

Установка и запуск:

```powershell
python -m pip install -r requirements-vector.txt
npm run vector:dev
```

Проверка:

```powershell
Invoke-RestMethod http://127.0.0.1:8010/health
```

## Каталог и embeddings

По умолчанию backend индексирует полный `data/catalog.price.json` (3169 товаров). Имя физической Qdrant-коллекции содержит хэш модели embeddings и fingerprint каталога.

- Если модель, каталог и количество точек совпадают, готовые embeddings переиспользуются.
- Если модель или каталог изменились, создаётся новая версионная коллекция и embeddings пересчитываются.
- Старые коллекции автоматически не удаляются.
- Если явно заданный `AUTOSNAB_CATALOG_PATH` не существует, backend завершает инициализацию ошибкой вместо скрытого перехода на демо-каталог.

Это исключает смешивание несовместимых векторов и сохраняет Qdrant единственным векторным хранилищем проекта.
