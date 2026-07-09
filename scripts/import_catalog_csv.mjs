import fs from 'node:fs'
import path from 'node:path'

const [, , inputArg, outputArg = 'data/catalog.json'] = process.argv

if (!inputArg) {
  console.error('Usage: node scripts/import_catalog_csv.mjs <input.csv> [output.json]')
  process.exit(1)
}

const rootDir = process.cwd()
const inputPath = path.resolve(rootDir, inputArg)
const outputPath = path.resolve(rootDir, outputArg)

const headerAliases = {
  id: ['id', 'ид', 'код', 'sku', 'product_id', 'productid'],
  article: ['article', 'артикул', 'арт', 'код_товара', 'код товара'],
  name: ['name', 'название', 'наименование', 'товар', 'номенклатура'],
  supplier: ['supplier', 'поставщик', 'контрагент'],
  unit: ['unit', 'ед', 'ед.', 'единица', 'единица измерения', 'еи'],
  price: ['price', 'цена', 'стоимость', 'цена закупки'],
  category: ['category', 'категория', 'группа', 'раздел'],
}

function normalizeHeader(value) {
  return value
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ')
}

function detectDelimiter(source) {
  const firstLine = source.split(/\r?\n/, 1)[0] ?? ''
  const candidates = [',', ';', '\t']

  return candidates
    .map((delimiter) => ({
      delimiter,
      count: firstLine.split(delimiter).length,
    }))
    .sort((a, b) => b.count - a.count)[0].delimiter
}

function parseCsv(source, delimiter) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false

  for (let index = 0; index < source.length; index += 1) {
    const char = source[index]
    const next = source[index + 1]

    if (char === '"') {
      if (inQuotes && next === '"') {
        field += '"'
        index += 1
      } else {
        inQuotes = !inQuotes
      }
      continue
    }

    if (char === delimiter && !inQuotes) {
      row.push(field)
      field = ''
      continue
    }

    if ((char === '\n' || char === '\r') && !inQuotes) {
      if (char === '\r' && next === '\n') {
        index += 1
      }
      row.push(field)
      if (row.some((value) => value.trim())) {
        rows.push(row)
      }
      row = []
      field = ''
      continue
    }

    field += char
  }

  row.push(field)
  if (row.some((value) => value.trim())) {
    rows.push(row)
  }

  return rows
}

function buildHeaderMap(headers) {
  const normalizedHeaders = headers.map(normalizeHeader)
  const map = {}

  for (const [field, aliases] of Object.entries(headerAliases)) {
    const index = normalizedHeaders.findIndex((header) =>
      aliases.some((alias) => normalizeHeader(alias) === header)
    )

    if (index >= 0) {
      map[field] = index
    }
  }

  return map
}

function valueAt(row, headerMap, field) {
  const index = headerMap[field]
  return typeof index === 'number' ? (row[index] ?? '').trim() : ''
}

function parsePrice(value) {
  if (!value) return undefined
  const normalized = value.replace(/\s/g, '').replace(',', '.')
  const parsed = Number(normalized)

  return Number.isFinite(parsed) ? parsed : undefined
}

const source = fs.readFileSync(inputPath, 'utf8').replace(/^\uFEFF/, '')
const delimiter = detectDelimiter(source)
const rows = parseCsv(source, delimiter)

if (rows.length < 2) {
  console.error(`No catalog rows found in ${inputArg}`)
  process.exit(1)
}

const [headers, ...dataRows] = rows
const headerMap = buildHeaderMap(headers)

if (typeof headerMap.name !== 'number') {
  console.error('CSV must contain a product name column: name, название, наименование, товар, or номенклатура.')
  process.exit(1)
}

const products = dataRows
  .map((row, index) => {
    const name = valueAt(row, headerMap, 'name')
    if (!name) return null

    return {
      id: valueAt(row, headerMap, 'id') || `import-${index + 1}`,
      article: valueAt(row, headerMap, 'article') || `IMP-${String(index + 1).padStart(6, '0')}`,
      name,
      supplier: valueAt(row, headerMap, 'supplier') || 'Imported supplier',
      unit: valueAt(row, headerMap, 'unit') || 'pcs',
      price: parsePrice(valueAt(row, headerMap, 'price')),
      category: valueAt(row, headerMap, 'category') || 'Imported catalog',
    }
  })
  .filter(Boolean)

if (!products.length) {
  console.error(`No valid products found in ${inputArg}`)
  process.exit(1)
}

fs.mkdirSync(path.dirname(outputPath), { recursive: true })
fs.writeFileSync(
  outputPath,
  `${JSON.stringify({ products }, null, 2)}\n`,
  'utf8'
)

console.log(`Imported ${products.length} products to ${path.relative(rootDir, outputPath)}`)
