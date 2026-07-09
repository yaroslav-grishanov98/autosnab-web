import type { Product } from './mock-data'
import { parseSearchQuery } from './semantic-search'
import { understandSearchQuery, type QueryUnderstanding } from './query-understanding'

type EmbeddingResponse = {
  data?: Array<{
    embedding?: number[]
  }>
}

export interface VectorSearchResult {
  productId: string
  similarity: number
  score: number
}

export interface VectorSearchResponse {
  enabled: boolean
  model: string
  engine: string
  queryUnderstanding: QueryUnderstanding
  results: VectorSearchResult[]
}

type ProductVector = {
  productId: string
  embedding: number[]
}

const EMBEDDING_BATCH_SIZE = 128
const VECTOR_SCORE_WEIGHT = 180
const MIN_SIMILARITY = 0.2
const CATEGORY_GUARD_BOOST = 35

let catalogVectorCache: Promise<ProductVector[]> | null = null

const normalizeSearchText = (value: string) =>
  value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const productToEmbeddingText = (product: Product) =>
  normalizeSearchText(
    [
      product.name,
      `категория ${product.category}`,
      `поставщик ${product.supplier}`,
      `артикул ${product.article}`,
      `единица ${product.unit}`,
    ].join(' ')
  )

const categoryMatchesHint = (product: Product, rawHint?: string) => {
  const hint = normalizeSearchText(rawHint ?? '')

  if (!hint) return false

  const category = normalizeSearchText(product.category)
  const name = normalizeSearchText(product.name)

  if (category.includes(hint) || hint.includes(category) || name.includes(hint)) {
    return true
  }

  const aliases: Record<string, string[]> = {
    морепродукт: ['рыба и морепродукты'],
    рыба: ['рыба и морепродукты'],
    сладост: ['кондитерские изделия'],
    кондитер: ['кондитерские изделия'],
    молоч: ['молочные продукты', 'сыр,масло,яйца'],
    фрукт: ['фрукты и ягоды'],
    ягод: ['фрукты и ягоды'],
    овощ: ['овощи и грибы'],
    соус: ['соусы и приправы'],
    приправа: ['соусы и приправы'],
    бакалея: ['бакалея'],
    чай: ['чай'],
    кофе: ['кофе, какао'],
    хлеб: ['хлеб и хлебобулочные изделия'],
    мясо: ['мясо и птица'],
    птица: ['мясо и птица'],
  }

  return Object.entries(aliases).some(
    ([alias, categories]) =>
      hint.includes(alias) && categories.some((aliasCategory) => category.includes(aliasCategory))
  )
}

const applyCategoryGuard = (
  results: VectorSearchResult[],
  products: Product[],
  categoryHint?: string
) => {
  if (!categoryHint) return results

  const productsById = new Map(products.map((product) => [product.id, product]))

  return results
    .map((result) => {
      const product = productsById.get(result.productId)

      if (!product || !categoryMatchesHint(product, categoryHint)) {
        return result
      }

      return {
        ...result,
        score: result.score + CATEGORY_GUARD_BOOST,
      }
    })
    .sort((a, b) => b.score - a.score || b.similarity - a.similarity)
}

const cosineSimilarity = (a: number[], b: number[]) => {
  let dot = 0
  let normA = 0
  let normB = 0

  for (let i = 0; i < Math.min(a.length, b.length); i += 1) {
    dot += a[i] * b[i]
    normA += a[i] * a[i]
    normB += b[i] * b[i]
  }

  if (normA === 0 || normB === 0) return 0

  return dot / (Math.sqrt(normA) * Math.sqrt(normB))
}

async function createEmbeddings(input: string[], apiKey: string, model: string) {
  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ model, input }),
  })

  if (!response.ok) {
    const message = await response.text().catch(() => '')
    throw new Error(`OpenAI embeddings failed: ${response.status} ${message}`)
  }

  const data = (await response.json()) as EmbeddingResponse
  const embeddings = data.data?.map((item) => item.embedding).filter((item): item is number[] => Array.isArray(item))

  if (!embeddings || embeddings.length !== input.length) {
    throw new Error('OpenAI embeddings response has unexpected shape.')
  }

  return embeddings
}

async function getCatalogVectors(products: Product[], apiKey: string, model: string) {
  if (!catalogVectorCache) {
    catalogVectorCache = (async () => {
      const vectors: ProductVector[] = []

      for (let index = 0; index < products.length; index += EMBEDDING_BATCH_SIZE) {
        const batch = products.slice(index, index + EMBEDDING_BATCH_SIZE)
        const embeddings = await createEmbeddings(batch.map(productToEmbeddingText), apiKey, model)

        batch.forEach((product, batchIndex) => {
          vectors.push({
            productId: product.id,
            embedding: embeddings[batchIndex],
          })
        })
      }

      return vectors
    })()
  }

  return catalogVectorCache
}

async function searchExternalVectorBackend(query: string, limit: number) {
  const baseUrl = (process.env.VECTOR_BACKEND_URL ?? 'http://127.0.0.1:8010').replace(/\/+$/, '')

  if (!baseUrl) return null

  const response = await fetch(`${baseUrl}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, limit }),
  })

  if (!response.ok) {
    throw new Error(`Vector backend failed: ${response.status}`)
  }

  const data = (await response.json()) as {
    enabled?: unknown
    model?: unknown
    engine?: unknown
    results?: Array<{
      productId?: unknown
      similarity?: unknown
      score?: unknown
    }>
  }

  return {
    enabled: Boolean(data.enabled),
    model: typeof data.model === 'string' ? data.model : 'unknown',
    engine: typeof data.engine === 'string' ? data.engine : 'external-vector-backend',
    results: Array.isArray(data.results)
      ? data.results
          .map((item) => {
            if (
              typeof item.productId !== 'string' ||
              typeof item.similarity !== 'number' ||
              typeof item.score !== 'number'
            ) {
              return null
            }

            return {
              productId: item.productId,
              similarity: item.similarity,
              score: item.score,
            }
          })
          .filter((item): item is VectorSearchResult => item !== null)
      : [],
  }
}

export async function vectorSearchProducts(products: Product[], rawQuery: string, limit = 80): Promise<VectorSearchResponse> {
  const apiKey = process.env.OPENAI_API_KEY ?? process.env.Open_AI_API_KEY
  const model = process.env.OPENAI_EMBEDDING_MODEL ?? 'text-embedding-3-small'
  const queryUnderstanding = await understandSearchQuery(rawQuery)
  const understoodQuery = [queryUnderstanding.query || rawQuery, queryUnderstanding.categoryHint]
    .filter(Boolean)
    .join(' ')
  const query = normalizeSearchText(parseSearchQuery(understoodQuery).query)

  if (query) {
    const externalResults = await searchExternalVectorBackend(query, limit).catch((error) => {
      console.error('[vector-backend] fallback to OpenAI embeddings', error)
      return null
    })

    if (externalResults?.enabled) {
      return {
        ...externalResults,
        results: applyCategoryGuard(externalResults.results, products, queryUnderstanding.categoryHint),
        queryUnderstanding,
      }
    }
  }

  if (!apiKey || !query) {
    return {
      enabled: false,
      model,
      engine: 'openai-in-memory',
      queryUnderstanding,
      results: [],
    }
  }

  const [queryEmbedding] = await createEmbeddings([query], apiKey, model)
  const catalogVectors = await getCatalogVectors(products, apiKey, model)

  const results = applyCategoryGuard(catalogVectors
    .map((item) => {
      const similarity = cosineSimilarity(queryEmbedding, item.embedding)

      return {
        productId: item.productId,
        similarity,
        score: Math.round(Math.max(0, similarity - MIN_SIMILARITY) * VECTOR_SCORE_WEIGHT),
      }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit), products, queryUnderstanding.categoryHint)

  return {
    enabled: true,
    model,
    engine: 'openai-in-memory',
    queryUnderstanding,
    results,
  }
}
