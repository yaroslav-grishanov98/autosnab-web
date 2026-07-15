import fs from 'node:fs/promises'
import path from 'node:path'
import { MOCK_CATALOG, type Product } from './mock-data'

export type CatalogSource = {
  products: Product[]
  source: 'mock' | 'json-file'
  sourcePath?: string
  updatedAt: string
}

type ProductInput = Partial<Record<keyof Product, unknown>>

const asText = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

const asOptionalPrice = (value: unknown) => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string') {
    const parsed = Number(value.replace(',', '.'))
    if (Number.isFinite(parsed)) return parsed
  }
  return undefined
}

function normalizeProduct(input: ProductInput, index: number): Product | null {
  const name = asText(input.name)
  if (!name) return null

  return {
    id: asText(input.id) || `external-${index + 1}`,
    article: asText(input.article) || `EXT-${String(index + 1).padStart(6, '0')}`,
    name,
    supplier: asText(input.supplier) || 'External supplier',
    unit: asText(input.unit) || 'pcs',
    price: asOptionalPrice(input.price),
    category: asText(input.category) || 'External catalog',
  }
}

function resolveCatalogPath() {
  const configuredPath = process.env.AUTOSNAB_CATALOG_PATH?.trim() || 'data/catalog.price.json'
  return path.isAbsolute(configuredPath)
    ? configuredPath
    : path.resolve(/* turbopackIgnore: true */ process.cwd(), configuredPath)
}

export async function getCatalogSource(): Promise<CatalogSource> {
  const catalogPath = resolveCatalogPath()

  try {
    const raw = await fs.readFile(/* turbopackIgnore: true */ catalogPath, 'utf8')
    const data = JSON.parse(raw) as unknown
    const rows = Array.isArray(data)
      ? data
      : typeof data === 'object' && data !== null && Array.isArray((data as { products?: unknown }).products)
        ? (data as { products: unknown[] }).products
        : []
    const products = rows
      .map((row, index) =>
        typeof row === 'object' && row !== null ? normalizeProduct(row as ProductInput, index) : null
      )
      .filter((product): product is Product => product !== null)

    if (!products.length) throw new Error(`No products found in ${catalogPath}`)

    return {
      products,
      source: 'json-file',
      sourcePath: catalogPath,
      updatedAt: new Date().toISOString(),
    }
  } catch (error) {
    if (process.env.AUTOSNAB_CATALOG_PATH) throw error
    return { products: MOCK_CATALOG, source: 'mock', updatedAt: new Date().toISOString() }
  }
}
