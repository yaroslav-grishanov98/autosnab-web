import type { Product } from './mock-data'
import { parseSearchQuery } from './semantic-search'
import { understandSearchQuery, type QueryUnderstanding } from './query-understanding'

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

const CATEGORY_GUARD_BOOST = 35

const normalizeSearchText = (value: string) =>
  value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const categoryMatchesHint = (product: Product, rawHint?: string) => {
  const hint = normalizeSearchText(rawHint ?? '')
  if (!hint) return false

  const category = normalizeSearchText(product.category)
  const name = normalizeSearchText(product.name)
  if (category.includes(hint) || hint.includes(category) || name.includes(hint)) return true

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
      if (!product || !categoryMatchesHint(product, categoryHint)) return result
      return { ...result, score: result.score + CATEGORY_GUARD_BOOST }
    })
    .sort((a, b) => b.score - a.score || b.similarity - a.similarity)
}

async function searchQdrantBackend(query: string, limit: number) {
  const baseUrl = (process.env.VECTOR_BACKEND_URL ?? 'http://127.0.0.1:8010').replace(/\/+$/, '')
  const response = await fetch(`${baseUrl}/search`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, limit }),
  })

  if (!response.ok) throw new Error(`Qdrant vector backend failed: ${response.status}`)

  const data = (await response.json()) as {
    enabled?: unknown
    model?: unknown
    engine?: unknown
    results?: Array<{ productId?: unknown; similarity?: unknown; score?: unknown }>
  }

  return {
    enabled: Boolean(data.enabled),
    model: typeof data.model === 'string' ? data.model : 'unknown',
    engine: typeof data.engine === 'string' ? data.engine : 'qdrant-cloud',
    results: Array.isArray(data.results)
      ? data.results
          .map((item) =>
            typeof item.productId === 'string' &&
            typeof item.similarity === 'number' &&
            typeof item.score === 'number'
              ? { productId: item.productId, similarity: item.similarity, score: item.score }
              : null
          )
          .filter((item): item is VectorSearchResult => item !== null)
      : [],
  }
}

export async function vectorSearchProducts(
  products: Product[],
  rawQuery: string,
  limit = 80
): Promise<VectorSearchResponse> {
  const queryUnderstanding = await understandSearchQuery(rawQuery)
  const understoodQuery = [queryUnderstanding.query || rawQuery, queryUnderstanding.categoryHint]
    .filter(Boolean)
    .join(' ')
  const query = normalizeSearchText(parseSearchQuery(understoodQuery).query)

  if (!query) {
    return {
      enabled: false,
      model: process.env.VECTOR_MODEL ?? 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2',
      engine: 'qdrant-cloud',
      queryUnderstanding,
      results: [],
    }
  }

  try {
    const result = await searchQdrantBackend(query, limit)
    return {
      ...result,
      results: applyCategoryGuard(result.results, products, queryUnderstanding.categoryHint),
      queryUnderstanding,
    }
  } catch (error) {
    console.error('[qdrant-backend] unavailable; vector search disabled', error)
    return {
      enabled: false,
      model: process.env.VECTOR_MODEL ?? 'sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2',
      engine: 'qdrant-cloud-unavailable',
      queryUnderstanding,
      results: [],
    }
  }
}
