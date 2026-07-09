import { getCatalogSource } from '@/lib/catalog-source'
import { vectorSearchProducts } from '@/lib/vector-search'

export const runtime = 'nodejs'

type VectorSearchPayload = {
  query?: string
  limit?: number
}

export async function POST(request: Request) {
  let payload: VectorSearchPayload

  try {
    payload = await request.json()
  } catch {
    return Response.json({ error: 'Некорректный JSON.' }, { status: 400 })
  }

  const query = typeof payload.query === 'string' ? payload.query.trim() : ''
  const limit =
    typeof payload.limit === 'number' && Number.isFinite(payload.limit)
      ? Math.min(Math.max(Math.round(payload.limit), 1), 200)
      : 80

  if (!query) {
    return Response.json({ enabled: false, model: null, engine: null, results: [] })
  }

  try {
    const catalog = await getCatalogSource()
    const result = await vectorSearchProducts(catalog.products, query, limit)

    return Response.json({
      ...result,
      catalog: {
        source: catalog.source,
        updatedAt: catalog.updatedAt,
      },
    })
  } catch (error) {
    console.error('[vector-search] failed', error)
    return Response.json({ enabled: false, model: null, engine: null, results: [] }, { status: 202 })
  }
}
