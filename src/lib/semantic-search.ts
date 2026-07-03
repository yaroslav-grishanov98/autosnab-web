import type { Product } from './mock-data'

export interface RankedProduct {
  product: Product
  score: number
  reason: 'exact' | 'semantic'
}

interface SemanticRule {
  triggers: string[]
  terms: string[]
  categories: string[]
}

const SEMANTIC_RULES: SemanticRule[] = [
  {
    triggers: ['краб', 'камчат', 'камчатский', 'морепродукт', 'морской деликатес'],
    terms: [
      'треск',
      'тунец',
      'сайра',
      'сардин',
      'сельд',
      'шпрот',
      'кильк',
      'морской капуст',
    ],
    categories: ['рыба и морепродукты'],
  },
  {
    triggers: ['красная рыба', 'лосось', 'семга', 'форель'],
    terms: ['рыба', 'тунец', 'сельд', 'треск'],
    categories: ['рыба и морепродукты'],
  },
  {
    triggers: ['зерно', 'эспрессо', 'капучино', 'латте'],
    terms: ['кофе', 'ambassador', 'lavazza'],
    categories: ['кофе'],
  },
  {
    triggers: ['молочка', 'молочные продукты', 'сырники'],
    terms: ['молоко', 'сыр', 'творог', 'маскарпоне', 'моцарелла', 'рикотта'],
    categories: ['сыр,масло,яйца'],
  },
]

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const hasTerm = (haystack: string, term: string) => haystack.includes(normalize(term))

export function getSemanticHints(query: string): SemanticRule[] {
  const normalizedQuery = normalize(query)
  if (!normalizedQuery) return []

  return SEMANTIC_RULES.filter((rule) =>
    rule.triggers.some((trigger) => hasTerm(normalizedQuery, trigger))
  )
}

export function searchProducts(
  products: Product[],
  query: string,
  category: string,
  allCategoryLabel: string
): RankedProduct[] {
  const normalizedQuery = normalize(query)
  const semanticHints = getSemanticHints(query)

  return products
    .map((product) => {
      if (category !== allCategoryLabel && product.category !== category) {
        return null
      }

      if (!normalizedQuery) {
        return { product, score: 1, reason: 'exact' as const }
      }

      const name = normalize(product.name)
      const supplier = normalize(product.supplier)
      const article = normalize(product.article)
      const productCategory = normalize(product.category)
      let score = 0
      let semanticScore = 0

      if (name.includes(normalizedQuery)) score += 120
      if (article.includes(normalizedQuery)) score += 100
      if (supplier.includes(normalizedQuery)) score += 30
      if (productCategory.includes(normalizedQuery)) score += 60

      for (const hint of semanticHints) {
        if (hint.categories.some((hintCategory) => hasTerm(productCategory, hintCategory))) {
          semanticScore += 70
        }

        for (const term of hint.terms) {
          if (hasTerm(name, term)) semanticScore += 35
          if (hasTerm(productCategory, term)) semanticScore += 25
        }
      }

      score += semanticScore

      if (score <= 0) return null

      return {
        product,
        score,
        reason: semanticScore > 0 && score === semanticScore ? 'semantic' : 'exact',
      }
    })
    .filter((item): item is RankedProduct => item !== null)
    .sort((a, b) => b.score - a.score || a.product.name.localeCompare(b.product.name, 'ru'))
}
