import { getCatalogSource } from '@/lib/catalog-source'

export const runtime = 'nodejs'

export async function GET() {
  try {
    const catalog = await getCatalogSource()
    const publicCatalog = {
      products: catalog.products,
      source: catalog.source,
      updatedAt: catalog.updatedAt,
    }

    return Response.json(publicCatalog)
  } catch (error) {
    console.error('[catalog] failed to load external catalog', error)
    return Response.json({ error: 'Failed to load catalog.' }, { status: 500 })
  }
}
