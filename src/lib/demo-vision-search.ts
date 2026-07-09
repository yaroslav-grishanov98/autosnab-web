import crypto from 'crypto'

const DEMO_QUERIES = [
  'рыба и морепродукты',
  'красная рыба',
  'печень трески',
  'тунец',
  'креветки',
  'кофе зерно',
  'молоко',
  'сыр моцарелла',
  'рис',
  'чай',
]

const FILE_NAME_HINTS: Array<{ tokens: string[]; query: string }> = [
  { tokens: ['krab', 'crab', 'краб', 'seafood', 'more', 'море'], query: 'рыба и морепродукты' },
  { tokens: ['pechen', 'treski', 'cod', 'liver', 'печень', 'треск'], query: 'печень трески' },
  { tokens: ['coffee', 'kofe', 'кофе', 'зерно', 'espresso', 'latte'], query: 'кофе зерно' },
  { tokens: ['milk', 'moloko', 'молоко', 'cream', 'слив'], query: 'молоко' },
  { tokens: ['cheese', 'syr', 'сыр', 'mozzarella', 'mozarella', 'моцар'], query: 'сыр моцарелла' },
  { tokens: ['rice', 'ris', 'рис', 'jasmine', 'басмати'], query: 'рис' },
  { tokens: ['tuna', 'tunec', 'тунец'], query: 'тунец' },
  { tokens: ['salmon', 'losos', 'semga', 'лосос', 'семга', 'форель'], query: 'красная рыба' },
  { tokens: ['shrimp', 'krevet', 'кревет'], query: 'креветки' },
  { tokens: ['tea', 'chai', 'чай'], query: 'чай' },
]

function normalizeFileName(value: string) {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9]+/gi, ' ')
}

function buildSuggestions(query: string) {
  return [query, ...DEMO_QUERIES.filter((item) => item !== query)]
}

export function getDemoVisionQuery(fileName: string, buffer: Buffer) {
  const normalizedName = normalizeFileName(fileName)
  const hint = FILE_NAME_HINTS.find((item) =>
    item.tokens.some((token) => normalizedName.includes(token))
  )

  if (hint) {
    return {
      query: hint.query,
      suggestions: buildSuggestions(hint.query),
      mode: 'demo-filename' as const,
    }
  }

  const digest = crypto.createHash('sha256').update(buffer).digest()
  const index = digest[0] % 5
  const query = DEMO_QUERIES[index]

  return {
    query,
    suggestions: buildSuggestions(query),
    mode: 'demo-hash' as const,
  }
}
