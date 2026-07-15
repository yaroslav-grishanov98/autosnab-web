import type { Product } from './mock-data'
import { SEMANTIC_RULES, type SemanticRule } from './product-taxonomy'

export interface RankedProduct {
  product: Product
  score: number
  reason: 'exact' | 'semantic' | 'vector' | 'hybrid'
}

export interface ParsedSearchQuery {
  query: string
  maxPrice?: number
}

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s-]/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const hasTerm = (haystack: string, term: string) => haystack.includes(normalize(term))

const hasWholeToken = (haystack: string, term: string) =>
  haystack.split(' ').includes(normalize(term))

const hasSearchPhrase = (haystack: string, phrase: string) => {
  const normalizedPhrase = normalize(phrase)

  if (!normalizedPhrase) return false
  if (normalizedPhrase.includes(' ')) return haystack.includes(normalizedPhrase)
  if (normalizedPhrase.length <= 3) return hasWholeToken(haystack, normalizedPhrase)

  return haystack.includes(normalizedPhrase)
}

const typoDistanceLimit = (token: string) => {
  if (token.length < 4 || /^\d+$/.test(token)) return 0
  return token.length >= 7 ? 2 : 1
}

const isWithinEditDistance = (left: string, right: string, maxDistance: number) => {
  if (left === right) return true
  if (maxDistance === 0 || Math.abs(left.length - right.length) > maxDistance) return false

  const previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  const beforePrevious = [...previous]

  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex]
    let rowMinimum = current[0]

    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const substitutionCost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1
      let distance = Math.min(
        previous[rightIndex] + 1,
        current[rightIndex - 1] + 1,
        previous[rightIndex - 1] + substitutionCost
      )

      if (
        leftIndex > 1 &&
        rightIndex > 1 &&
        left[leftIndex - 1] === right[rightIndex - 2] &&
        left[leftIndex - 2] === right[rightIndex - 1]
      ) {
        distance = Math.min(distance, beforePrevious[rightIndex - 2] + 1)
      }

      current[rightIndex] = distance
      rowMinimum = Math.min(rowMinimum, distance)
    }

    if (rowMinimum > maxDistance) return false
    beforePrevious.splice(0, beforePrevious.length, ...previous)
    previous.splice(0, previous.length, ...current)
  }

  return previous[right.length] <= maxDistance
}

const hasFuzzyToken = (haystack: string, queryToken: string) => {
  const normalizedToken = normalize(queryToken)
  const maxDistance = typoDistanceLimit(normalizedToken)

  if (maxDistance === 0) return false

  return haystack
    .split(/[\s-]+/)
    .some((candidate) => isWithinEditDistance(normalizedToken, candidate, maxDistance))
}

const hasFuzzyPhrase = (haystack: string, phrase: string) => {
  const tokens = normalize(phrase).split(' ').filter(Boolean)
  return tokens.length > 0 && tokens.every((token) => hasFuzzyToken(haystack, token))
}

const queryAliases: Record<string, string> = {
  вишенка: 'вишня',
  вишенки: 'вишня',
  вешенка: 'вешенки',
}

const applyQueryAlias = (query: string) => queryAliases[query] ?? query

const matchesRuleCategory = (productCategory: string, rule: SemanticRule) =>
  rule.categories.some((hintCategory) => hasTerm(productCategory, hintCategory))

const matchesRuleTerm = (name: string, productCategory: string, rule: SemanticRule) =>
  rule.terms.some((term) => hasTerm(name, term) || hasTerm(productCategory, term))

const isExcludedByRule = (name: string, rule: SemanticRule) =>
  rule.excludeTerms?.some((term) => hasTerm(name, term)) ?? false

const isCategoryExcludedByRule = (productCategory: string, rule: SemanticRule) =>
  rule.excludeCategories?.some((category) => hasTerm(productCategory, category)) ?? false

const matchesStrictRule = (name: string, productCategory: string, rule: SemanticRule) => {
  if (isCategoryExcludedByRule(productCategory, rule)) {
    return false
  }

  if (rule.requireTerm) {
    return !isExcludedByRule(name, rule) && matchesRuleTerm(name, productCategory, rule)
  }

  if (matchesRuleCategory(productCategory, rule)) {
    return !isExcludedByRule(name, rule)
  }

  if (isExcludedByRule(name, rule)) {
    return false
  }

  return matchesRuleTerm(name, productCategory, rule)
}

export function parseSearchQuery(query: string): ParsedSearchQuery {
  let normalizedQuery = normalize(query)
  let maxPrice: number | undefined

  const priceMatch = normalizedQuery.match(
    /(?:до|дешевле|меньше|не дороже|цена до)\s*(\d+(?:[.,]\d+)?)/
  )

  if (priceMatch) {
    maxPrice = Number(priceMatch[1].replace(',', '.'))
    normalizedQuery = normalize(
      normalizedQuery.replace(
        /(?:до|дешевле|меньше|не дороже|цена до)\s*\d+(?:[.,]\d+)?\s*(?:р|руб|рублей)?/g,
        ' '
      )
    )
  }

  normalizedQuery = normalize(
    normalizedQuery.replace(/\b(товары|товар|найди|покажи|есть|что|из|каталога|руб|рублей|р)\b/g, ' ')
  )
  normalizedQuery = applyQueryAlias(normalizedQuery)

  return {
    query: maxPrice !== undefined ? normalizedQuery : normalizedQuery || query.trim(),
    maxPrice,
  }
}

export function getSemanticHints(query: string): SemanticRule[] {
  const normalizedQuery = parseSearchQuery(query).query
  if (!normalizedQuery) return []

  return SEMANTIC_RULES.filter((rule) =>
    rule.triggers.some(
      (trigger) => hasTerm(normalizedQuery, trigger) || hasFuzzyPhrase(normalizedQuery, trigger)
    )
  )
}

export function searchProducts(
  products: Product[],
  query: string,
  category: string,
  allCategoryLabel: string
): RankedProduct[] {
  const parsedQuery = parseSearchQuery(query)
  const normalizedQuery = parsedQuery.query
  const semanticHints = getSemanticHints(normalizedQuery)
  const strictHints = semanticHints.filter((hint) => hint.strict)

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

      if (
        strictHints.length > 0 &&
        !strictHints.some((hint) => matchesStrictRule(name, productCategory, hint))
      ) {
        return null
      }

      let score = 0
      let semanticScore = 0

      if (hasSearchPhrase(name, normalizedQuery)) score += 120
      if (hasSearchPhrase(article, normalizedQuery)) score += 100
      if (hasSearchPhrase(supplier, normalizedQuery)) score += 30
      if (hasSearchPhrase(productCategory, normalizedQuery)) score += 60

      if (!hasSearchPhrase(name, normalizedQuery) && hasFuzzyPhrase(name, normalizedQuery)) score += 18
      if (
        !hasSearchPhrase(productCategory, normalizedQuery) &&
        hasFuzzyPhrase(productCategory, normalizedQuery)
      ) {
        score += 10
      }
      if (!hasSearchPhrase(supplier, normalizedQuery) && hasFuzzyPhrase(supplier, normalizedQuery)) {
        score += 6
      }

      for (const token of normalizedQuery.split(' ')) {
        if (token.length > 2 && hasSearchPhrase(name, token)) score += 20
        else if (hasFuzzyToken(name, token)) score += 8
      }

      for (const hint of semanticHints) {
        if (matchesRuleCategory(productCategory, hint)) {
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
