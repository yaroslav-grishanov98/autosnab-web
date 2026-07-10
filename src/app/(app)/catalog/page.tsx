'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '@/lib/store'
import { MOCK_CATALOG } from '@/lib/mock-data'
import type { Product } from '@/lib/mock-data'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useRouter } from 'next/navigation'
import { getSemanticHints, parseSearchQuery, searchProducts } from '@/lib/semantic-search'
import { cleanVoiceSearchQuery } from '@/lib/voice-search'
import { reciprocalRankFusion } from '@/lib/rrf'
import { ImageUp, Mic, MicOff, SlidersHorizontal, X } from 'lucide-react'

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike

interface SpeechRecognitionLike {
  lang: string
  interimResults: boolean
  continuous: boolean
  maxAlternatives: number
  start: () => void
  stop: () => void
  abort: () => void
  onstart: (() => void) | null
  onend: (() => void) | null
  onerror: ((event: { error: string }) => void) | null
  onresult: ((event: SpeechRecognitionResultLike) => void) | null
}

interface SpeechRecognitionResultLike {
  results: {
    [index: number]: {
      [index: number]: {
        transcript: string
      }
    }
  }
}

interface WindowWithSpeechRecognition extends Window {
  SpeechRecognition?: SpeechRecognitionConstructor
  webkitSpeechRecognition?: SpeechRecognitionConstructor
}

type SortMode = 'relevance' | 'name' | 'price-asc' | 'price-desc'
type PriceRangeId = 'all' | 'under-100' | '100-300' | '300-700' | '700-plus'
type SearchSource = 'text' | 'voice' | 'image' | 'image-suggestion'
type SearchFeedbackAction = 'bad_result' | 'expected_product_missing'
type VectorSearchScore = {
  similarity: number
  score: number
}
type VectorSearchMetadata = {
  enabled: boolean
  engine?: string
  model?: string
  queryUnderstanding?: {
    query?: string
    intent?: string
    categoryHint?: string
    usedModel?: boolean
    model?: string
  }
}
type VisionSearchMetadata = {
  query?: string
  rawText?: string
  mode?: string
  fallbackReason?: string
  suggestions: string[]
  suggestionIndex: number
  imageName?: string
  imageType?: string
  imageSize?: number
}

const ALL_CATEGORY_LABEL = 'Все'
const ALL_SUPPLIERS_LABEL = 'Все поставщики'
const ALL_UNITS_LABEL = 'Все ед.'
const INITIAL_PRODUCT_LIMIT = 30
const PRICE_RANGES: { id: PriceRangeId; label: string; min?: number; max?: number }[] = [
  { id: 'all', label: 'Любая цена' },
  { id: 'under-100', label: 'До 100 ₽', max: 100 },
  { id: '100-300', label: '100-300 ₽', min: 100, max: 300 },
  { id: '300-700', label: '300-700 ₽', min: 300, max: 700 },
  { id: '700-plus', label: 'От 700 ₽', min: 700 },
]

const getStableSampleScore = (product: Product, index: number) => {
  const seed = `${product.id}:${product.article}:${index}`
  let hash = 0

  for (let charIndex = 0; charIndex < seed.length; charIndex += 1) {
    hash = (hash * 31 + seed.charCodeAt(charIndex)) >>> 0
  }

  return hash
}

export default function CatalogPage() {
  const router = useRouter()
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const restaurantName = useStore((s) => s.restaurantName)
  const favorites = useStore((s) => s.favorites)
  const favoriteLists = useStore((s) => s.favoriteLists)
  const cartItems = useStore((s) => s.cartItems)
  const addToFavorites = useStore((s) => s.addToFavorites)
  const removeFromFavorites = useStore((s) => s.removeFromFavorites)
  const addToFavoriteList = useStore((s) => s.addToFavoriteList)
  const createFavoriteList = useStore((s) => s.createFavoriteList)
  const addToCart = useStore((s) => s.addToCart)

  const [products, setProducts] = useState<Product[]>(MOCK_CATALOG)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState(ALL_CATEGORY_LABEL)
  const [isListening, setIsListening] = useState(false)
  const [voiceMessage, setVoiceMessage] = useState('')
  const [imageMessage, setImageMessage] = useState('')
  const [imagePreview, setImagePreview] = useState('')
  const [imageSuggestions, setImageSuggestions] = useState<string[]>([])
  const [imageSuggestionIndex, setImageSuggestionIndex] = useState(0)
  const [visionMetadata, setVisionMetadata] = useState<VisionSearchMetadata | null>(null)
  const [isImageSearching, setIsImageSearching] = useState(false)
  const [searchSource, setSearchSource] = useState<SearchSource>('text')
  const [vectorScores, setVectorScores] = useState<Record<string, VectorSearchScore>>({})
  const [vectorSearchEnabled, setVectorSearchEnabled] = useState(false)
  const [isVectorSearching, setIsVectorSearching] = useState(false)
  const [vectorMetadata, setVectorMetadata] = useState<VectorSearchMetadata>({ enabled: false })
  const [showFilters, setShowFilters] = useState(false)
  const [supplier, setSupplier] = useState(ALL_SUPPLIERS_LABEL)
  const [unit, setUnit] = useState(ALL_UNITS_LABEL)
  const [priceRange, setPriceRange] = useState<PriceRangeId>('all')
  const [sortMode, setSortMode] = useState<SortMode>('relevance')
  const [onlyFavorites, setOnlyFavorites] = useState(false)
  const [onlyCart, setOnlyCart] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  const lastSearchEventKeyRef = useRef('')

  // Модалка: добавить в избранное
  const [pendingFav, setPendingFav] = useState<Product | null>(null)
  const [newListName, setNewListName] = useState('')
  const [showNewListInput, setShowNewListInput] = useState(false)

  // Модалка: добавить в заказ
  const [pendingOrder, setPendingOrder] = useState<Product | null>(null)
  const [orderQty, setOrderQty] = useState('')
  const [orderComment, setOrderComment] = useState('')

  // Модалка: не нашли товар
  const [showNotFound, setShowNotFound] = useState(false)
  const [notFoundForm, setNotFoundForm] = useState({ name: '', quantity: '', unit: '', comment: '', role: '' })
  const [feedbackProduct, setFeedbackProduct] = useState<Product | null>(null)
  const [feedbackExpected, setFeedbackExpected] = useState('')
  const [feedbackComment, setFeedbackComment] = useState('')
  const [feedbackMessage, setFeedbackMessage] = useState('')

  const favoriteIds = new Set(favorites.map((f) => f.id))
  const cartIds = new Set(cartItems.map((item) => item.id))
  const suppliers = useMemo(
    () => [
      ALL_SUPPLIERS_LABEL,
      ...Array.from(new Set(products.map((p) => p.supplier))).sort((a, b) => a.localeCompare(b, 'ru')),
    ],
    [products]
  )
  const units = useMemo(
    () => [
      ALL_UNITS_LABEL,
      ...Array.from(new Set(products.map((p) => p.unit))).sort((a, b) => a.localeCompare(b, 'ru')),
    ],
    [products]
  )
  const productsById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products]
  )

  const parsedSearch = parseSearchQuery(search)
  const activeVectorScores = search.trim() ? vectorScores : {}
  const localRankedProducts = searchProducts(products, search, category, ALL_CATEGORY_LABEL)
  const localRankedProductById = new Map(localRankedProducts.map((item) => [item.product.id, item]))
  const vectorRankedProducts = Object.entries(activeVectorScores)
    .sort(([, a], [, b]) => b.score - a.score)
    .map(([productId, vector]) => {
      const product = productsById.get(productId)

      if (!product || (category !== ALL_CATEGORY_LABEL && product.category !== category)) {
        return null
      }

      return {
        product,
        score: vector.score,
        reason: 'vector' as const,
      }
    })
    .filter((item): item is { product: Product; score: number; reason: 'vector' } => item !== null)
  const vectorRankedProductById = new Map(vectorRankedProducts.map((item) => [item.product.id, item]))
  const rrfScores =
    search.trim()
      ? reciprocalRankFusion([
          {
            name: 'lexical-taxonomy',
            items: localRankedProducts.map(({ product }) => product.id),
            weight: 1.35,
          },
          {
            name: 'vector',
            items: vectorRankedProducts.map(({ product }) => product.id),
            weight: 1,
          },
        ])
      : []
  const rankedProducts = search.trim()
    ? rrfScores
        .map((rrfScore) => {
          const localItem = localRankedProductById.get(rrfScore.id)
          const vectorItem = vectorRankedProductById.get(rrfScore.id)
          const item = localItem ?? vectorItem

          if (!item) return null

          return {
            product: item.product,
            score: Math.round(rrfScore.score * 100000),
            reason: rrfScore.sources.length > 1 ? ('hybrid' as const) : item.reason,
          }
        })
        .filter((item): item is NonNullable<typeof item> => item !== null)
    : localRankedProducts
  const activePriceRange = PRICE_RANGES.find((range) => range.id === priceRange) ?? PRICE_RANGES[0]
  const filteredRankedProducts = rankedProducts
    .filter(({ product }) => {
      const matchSupplier = supplier === ALL_SUPPLIERS_LABEL || product.supplier === supplier
      const matchUnit = unit === ALL_UNITS_LABEL || product.unit === unit
      const price = product.price ?? 0
      const matchPrice =
        (activePriceRange.id === 'all' ||
          ((activePriceRange.min === undefined || price >= activePriceRange.min) &&
            (activePriceRange.max === undefined || price <= activePriceRange.max))) &&
        (parsedSearch.maxPrice === undefined || price <= parsedSearch.maxPrice)
      const matchFavorites = !onlyFavorites || favoriteIds.has(product.id)
      const matchCart = !onlyCart || cartIds.has(product.id)

      return matchSupplier && matchUnit && matchPrice && matchFavorites && matchCart
    })
    .sort((a, b) => {
      if (sortMode === 'name') {
        return a.product.name.localeCompare(b.product.name, 'ru')
      }

      if (sortMode === 'price-asc') {
        return (a.product.price ?? Number.MAX_SAFE_INTEGER) - (b.product.price ?? Number.MAX_SAFE_INTEGER)
      }

      if (sortMode === 'price-desc') {
        return (b.product.price ?? 0) - (a.product.price ?? 0)
      }

      return b.score - a.score || a.product.name.localeCompare(b.product.name, 'ru')
    })
  const filtered = filteredRankedProducts.map((item) => item.product)
  const activeFilterCount = [
    category !== ALL_CATEGORY_LABEL,
    supplier !== ALL_SUPPLIERS_LABEL,
    unit !== ALL_UNITS_LABEL,
    priceRange !== 'all',
    parsedSearch.maxPrice !== undefined,
    onlyFavorites,
    onlyCart,
  ].filter(Boolean).length
  const isInitialCatalogView = !search.trim() && activeFilterCount === 0 && sortMode === 'relevance'
  const initialProductSample = useMemo(() => {
    if (products.length <= INITIAL_PRODUCT_LIMIT) return products

    return products
      .map((product, index) => ({ product, score: getStableSampleScore(product, index) }))
      .sort((a, b) => a.score - b.score)
      .slice(0, INITIAL_PRODUCT_LIMIT)
      .map(({ product }) => product)
  }, [products])
  const visibleProducts = isInitialCatalogView ? initialProductSample : filtered
  const hasSemanticResults = rankedProducts.some((item) => item.reason === 'semantic' || item.reason === 'hybrid')
  const hasVectorResults = Boolean(search.trim()) && vectorSearchEnabled && rankedProducts.some((item) => item.reason === 'vector' || item.reason === 'hybrid')
  const semanticHints = getSemanticHints(search)
  const activeFilters = [
    category !== ALL_CATEGORY_LABEL ? { label: category, reset: () => setCategory(ALL_CATEGORY_LABEL) } : null,
    supplier !== ALL_SUPPLIERS_LABEL ? { label: supplier, reset: () => setSupplier(ALL_SUPPLIERS_LABEL) } : null,
    unit !== ALL_UNITS_LABEL ? { label: unit, reset: () => setUnit(ALL_UNITS_LABEL) } : null,
    priceRange !== 'all' ? { label: activePriceRange.label, reset: () => setPriceRange('all') } : null,
    parsedSearch.maxPrice !== undefined ? { label: `до ${parsedSearch.maxPrice} ₽`, reset: () => setSearch(parsedSearch.query) } : null,
    onlyFavorites ? { label: 'В избранном', reset: () => setOnlyFavorites(false) } : null,
    onlyCart ? { label: 'В заказе', reset: () => setOnlyCart(false) } : null,
  ].filter((filter): filter is { label: string; reset: () => void } => filter !== null)

  const resetFilters = () => {
    setCategory(ALL_CATEGORY_LABEL)
    setSupplier(ALL_SUPPLIERS_LABEL)
    setUnit(ALL_UNITS_LABEL)
    setPriceRange('all')
    setOnlyFavorites(false)
    setOnlyCart(false)
    setSortMode('relevance')
  }

  const logSearchAction = (
    action: 'open_favorite' | 'add_to_favorites' | 'add_to_favorite_list' | 'open_add_to_order' | 'add_to_cart',
    product: Product,
    extraMetadata: Record<string, unknown> = {}
  ) => {
    const query = search.trim() || product.name
    const selectedIndex = filteredRankedProducts.findIndex((item) => item.product.id === product.id)
    const selectedRankedProduct = selectedIndex >= 0 ? filteredRankedProducts[selectedIndex] : undefined
    const topResults = filteredRankedProducts.slice(0, 5).map(({ product: itemProduct, score }) => ({
      id: itemProduct.id,
      name: itemProduct.name,
      price: itemProduct.price,
      category: itemProduct.category,
      score,
    }))

    void fetch('/api/search-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: searchSource,
        query,
        normalizedQuery: parsedSearch.query,
        resultCount: filteredRankedProducts.length,
        topResults,
        filters: {
          category,
          supplier,
          unit,
          priceRange,
          maxPrice: parsedSearch.maxPrice,
          onlyFavorites,
          onlyCart,
          sortMode,
        },
        metadata: {
          action,
          searchStack: 'lexical-taxonomy-vector-rrf',
          vector: vectorMetadata,
          vision:
            searchSource === 'image' || searchSource === 'image-suggestion'
              ? visionMetadata
              : undefined,
          semanticCategories: semanticHints.flatMap((hint) => hint.categories),
          selectedProduct: {
            id: product.id,
            name: product.name,
            category: product.category,
            price: product.price,
            rank: selectedIndex >= 0 ? selectedIndex + 1 : null,
            score: selectedRankedProduct?.score,
            reason: selectedRankedProduct?.reason,
          },
          hadSearchQuery: Boolean(search.trim()),
          ...extraMetadata,
        },
        user: {
          id: user?.id,
          role: role ?? undefined,
          restaurantName,
        },
      }),
    }).catch(() => {
      // Search analytics must never block catalog actions.
    })
  }

  const logSearchFeedback = (
    action: SearchFeedbackAction,
    product?: Product,
    extraMetadata: Record<string, unknown> = {}
  ) => {
    const query = search.trim() || product?.name || notFoundForm.name.trim()
    const selectedIndex = product
      ? filteredRankedProducts.findIndex((item) => item.product.id === product.id)
      : -1
    const selectedRankedProduct = selectedIndex >= 0 ? filteredRankedProducts[selectedIndex] : undefined
    const topResults = filteredRankedProducts.slice(0, 5).map(({ product: itemProduct, score }) => ({
      id: itemProduct.id,
      name: itemProduct.name,
      price: itemProduct.price,
      category: itemProduct.category,
      score,
    }))

    if (!query) return

    void fetch('/api/search-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        source: searchSource,
        query,
        normalizedQuery: parsedSearch.query,
        resultCount: filteredRankedProducts.length,
        topResults,
        filters: {
          category,
          supplier,
          unit,
          priceRange,
          maxPrice: parsedSearch.maxPrice,
          onlyFavorites,
          onlyCart,
          sortMode,
        },
        metadata: {
          action,
          searchStack: 'lexical-taxonomy-vector-rrf',
          vector: vectorMetadata,
          vision:
            searchSource === 'image' || searchSource === 'image-suggestion'
              ? visionMetadata
              : undefined,
          semanticCategories: semanticHints.flatMap((hint) => hint.categories),
          selectedProduct: product
            ? {
                id: product.id,
                name: product.name,
                category: product.category,
                price: product.price,
                rank: selectedIndex >= 0 ? selectedIndex + 1 : null,
                score: selectedRankedProduct?.score,
                reason: selectedRankedProduct?.reason,
              }
            : undefined,
          feedback: extraMetadata,
          hadSearchQuery: Boolean(search.trim()),
        },
        user: {
          id: user?.id,
          role: role ?? undefined,
          restaurantName,
        },
      }),
    }).catch(() => {
      // Feedback logging must never block catalog actions.
    })
  }

  const handleOpenBadResultFeedback = (product: Product) => {
    setFeedbackProduct(product)
    setFeedbackExpected('')
    setFeedbackComment('')
    setFeedbackMessage('')
  }

  const handleCloseBadResultFeedback = () => {
    setFeedbackProduct(null)
    setFeedbackExpected('')
    setFeedbackComment('')
  }

  const handleSubmitBadResultFeedback = () => {
    if (!feedbackProduct) return

    logSearchFeedback('bad_result', feedbackProduct, {
      expectedProduct: feedbackExpected.trim() || undefined,
      comment: feedbackComment.trim() || undefined,
    })
    handleCloseBadResultFeedback()
    setFeedbackMessage('Спасибо, записал сигнал качества для разбора выдачи.')
  }

  const handleSubmitMissingProductFeedback = () => {
    const expectedProduct = notFoundForm.name.trim()
    if (!expectedProduct) return

    logSearchFeedback('expected_product_missing', undefined, {
      expectedProduct,
      quantity: notFoundForm.quantity || undefined,
      unit: notFoundForm.unit || undefined,
      department: notFoundForm.role || undefined,
      comment: notFoundForm.comment || undefined,
    })
    setShowNotFound(false)
    setNotFoundForm({ name: '', quantity: '', unit: '', comment: '', role: '' })
    setFeedbackMessage('Спасибо, записал товар как отсутствующий в выдаче.')
  }

  useEffect(() => {
    let cancelled = false

    void fetch('/api/catalog')
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.products)) return

        const loadedProducts = data.products.filter(
          (product: Product) =>
            product &&
            typeof product.id === 'string' &&
            typeof product.name === 'string' &&
            typeof product.category === 'string'
        )

        if (loadedProducts.length > 0) {
          setProducts(loadedProducts)
        }
      })
      .catch(() => {
        // The bundled catalog keeps the UI usable when an external source is unavailable.
      })

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const query = search.trim()

    if (!query) {
      const timeoutId = window.setTimeout(() => {
        setIsVectorSearching(false)
        setVectorScores({})
        setVectorSearchEnabled(false)
        setVectorMetadata({ enabled: false })
      }, 0)

      return () => window.clearTimeout(timeoutId)
    }

    if (typeof window === 'undefined') {
      return
    }

    let cancelled = false
    const pendingStateTimeoutId = window.setTimeout(() => {
      if (!cancelled) {
        setIsVectorSearching(true)
      }
    }, 0)
    const timeoutId = window.setTimeout(async () => {
      try {
        const response = await fetch('/api/vector-search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, limit: 120 }),
        })
        const data = await response.json()

        if (!response.ok || cancelled) return

        const scores: Record<string, VectorSearchScore> = {}

        if (Array.isArray(data.results)) {
          data.results.forEach((item: { productId?: unknown; similarity?: unknown; score?: unknown }) => {
            if (
              typeof item.productId === 'string' &&
              typeof item.similarity === 'number' &&
              typeof item.score === 'number'
            ) {
              scores[item.productId] = {
                similarity: item.similarity,
                score: item.score,
              }
            }
          })
        }

        setVectorScores(scores)
        setVectorSearchEnabled(Boolean(data.enabled))
        setVectorMetadata({
          enabled: Boolean(data.enabled),
          engine: typeof data.engine === 'string' ? data.engine : undefined,
          model: typeof data.model === 'string' ? data.model : undefined,
          queryUnderstanding:
            typeof data.queryUnderstanding === 'object' && data.queryUnderstanding !== null
              ? {
                  query:
                    typeof data.queryUnderstanding.query === 'string'
                      ? data.queryUnderstanding.query
                      : undefined,
                  intent:
                    typeof data.queryUnderstanding.intent === 'string'
                      ? data.queryUnderstanding.intent
                      : undefined,
                  categoryHint:
                    typeof data.queryUnderstanding.categoryHint === 'string'
                      ? data.queryUnderstanding.categoryHint
                      : undefined,
                  usedModel:
                    typeof data.queryUnderstanding.usedModel === 'boolean'
                      ? data.queryUnderstanding.usedModel
                      : undefined,
                  model:
                    typeof data.queryUnderstanding.model === 'string'
                      ? data.queryUnderstanding.model
                      : undefined,
                }
              : undefined,
        })
      } catch {
        if (!cancelled) {
          setVectorScores({})
          setVectorSearchEnabled(false)
          setVectorMetadata({ enabled: false })
        }
      } finally {
        if (!cancelled) {
          setIsVectorSearching(false)
        }
      }
    }, 450)

    return () => {
      cancelled = true
      window.clearTimeout(pendingStateTimeoutId)
      window.clearTimeout(timeoutId)
    }
  }, [search])

  useEffect(() => {
    const query = search.trim()
    if (!query) return
    if (isVectorSearching) return

    const timeoutId = window.setTimeout(() => {
      const topResults = filteredRankedProducts.slice(0, 5).map(({ product, score }) => ({
        id: product.id,
        name: product.name,
        price: product.price,
        category: product.category,
        score,
      }))
      const eventKey = JSON.stringify({
        source: searchSource,
        query,
        normalizedQuery: parsedSearch.query,
        resultCount: filteredRankedProducts.length,
        topResults,
        filters: {
          category,
          supplier,
          unit,
          priceRange,
          maxPrice: parsedSearch.maxPrice,
          onlyFavorites,
          onlyCart,
          sortMode,
        },
        vector: vectorMetadata,
        vision: searchSource === 'image' || searchSource === 'image-suggestion' ? visionMetadata : null,
      })

      if (lastSearchEventKeyRef.current === eventKey) {
        return
      }

      lastSearchEventKeyRef.current = eventKey

      void fetch('/api/search-events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: searchSource,
          query,
          normalizedQuery: parsedSearch.query,
          resultCount: filteredRankedProducts.length,
          topResults,
          filters: {
            category,
            supplier,
            unit,
            priceRange,
            maxPrice: parsedSearch.maxPrice,
            onlyFavorites,
            onlyCart,
            sortMode,
          },
          metadata: {
            searchStack: 'lexical-taxonomy-vector-rrf',
            vector: vectorMetadata,
            vision:
              searchSource === 'image' || searchSource === 'image-suggestion'
                ? visionMetadata
                : undefined,
            semanticCategories: semanticHints.flatMap((hint) => hint.categories),
            resultReasons: filteredRankedProducts.slice(0, 5).map((item) => item.reason),
          },
          user: {
            id: user?.id,
            role: role ?? undefined,
            restaurantName,
          },
        }),
      }).catch(() => {
        // Search analytics must never block the catalog UX.
      })
    }, 900)

    return () => window.clearTimeout(timeoutId)
  }, [
    category,
    filteredRankedProducts,
    isVectorSearching,
    onlyCart,
    onlyFavorites,
    parsedSearch.maxPrice,
    parsedSearch.query,
    priceRange,
    restaurantName,
    role,
    search,
    searchSource,
    sortMode,
    supplier,
    unit,
    user?.id,
    vectorMetadata,
    visionMetadata,
    semanticHints,
  ])

  // Избранное
  const handleFavClick = (product: Product) => {
    if (favoriteIds.has(product.id)) {
      removeFromFavorites(product.id)
    } else {
      logSearchAction('open_favorite', product)
      setPendingFav(product)
    }
  }

  const handleAddToGeneral = () => {
    if (!pendingFav) return
    addToFavorites(pendingFav)
    logSearchAction('add_to_favorites', pendingFav)
    setPendingFav(null)
  }

  const handleAddToList = (listId: string) => {
    if (!pendingFav) return
    addToFavoriteList(pendingFav, listId)
    logSearchAction('add_to_favorite_list', pendingFav, { favoriteListId: listId })
    setPendingFav(null)
  }

  const handleCreateList = () => {
    if (!newListName.trim() || !pendingFav) return
    const listId = createFavoriteList(newListName.trim())
    addToFavoriteList(pendingFav, listId)
    setNewListName('')
    setShowNewListInput(false)
    setPendingFav(null)
  }

  const handleCloseFav = () => {
    setPendingFav(null)
    setShowNewListInput(false)
    setNewListName('')
  }

  // Добавить в заказ
  const handleAddToOrder = (product: Product) => {
    logSearchAction('open_add_to_order', product)
    setPendingOrder(product)
    setOrderQty('')
    setOrderComment('')
  }

  const handleConfirmOrder = () => {
    if (!pendingOrder || !orderQty) return
    addToCart(pendingOrder, Number(orderQty), orderComment)
    logSearchAction('add_to_cart', pendingOrder, {
      quantity: Number(orderQty),
      hasComment: Boolean(orderComment.trim()),
    })
    setPendingOrder(null)
    router.push('/order')
  }

  const handleVoiceSearch = () => {
    if (isListening) {
      recognitionRef.current?.stop()
      setIsListening(false)
      return
    }

    const speechWindow = window as WindowWithSpeechRecognition
    const SpeechRecognition =
      speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition

    if (!SpeechRecognition) {
      setVoiceMessage('Голосовой ввод не поддерживается этим браузером. Введите запрос вручную.')
      return
    }

    const recognition = new SpeechRecognition()
    recognitionRef.current = recognition
    recognition.lang = 'ru-RU'
    recognition.interimResults = false
    recognition.continuous = false
    recognition.maxAlternatives = 1

    recognition.onstart = () => {
      setIsListening(true)
      setVoiceMessage('Слушаю запрос...')
    }

    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? ''
      const query = cleanVoiceSearchQuery(transcript)
      setSearchSource('voice')
      setSearch(query || transcript)
      setVoiceMessage(query ? `Распознано: ${query}` : 'Не удалось разобрать запрос.')
    }

    recognition.onerror = (event) => {
      setVoiceMessage(
        event.error === 'not-allowed'
          ? 'Нет доступа к микрофону. Разрешите микрофон в браузере или введите запрос вручную.'
          : 'Не удалось распознать голос. Попробуйте ещё раз или введите запрос.'
      )
      setIsListening(false)
    }

    recognition.onend = () => {
      setIsListening(false)
    }

    recognition.start()
  }

  const handleImageSearch = async (file: File | null) => {
    if (!file) return

    if (!file.type.startsWith('image/')) {
      setImageMessage('Загрузите фото товара, упаковки или блюда.')
      return
    }

    if (file.size > 8 * 1024 * 1024) {
      setImageMessage('Фото слишком большое. Максимальный размер 8 МБ.')
      return
    }

    setIsImageSearching(true)
    setImageMessage('Распознаю фото...')
    setImageSuggestions([])
    setImageSuggestionIndex(0)
    setImagePreview(URL.createObjectURL(file))

    const formData = new FormData()
    formData.append('image', file)

    try {
      const response = await fetch('/api/vision-search', {
        method: 'POST',
        body: formData,
      })
      const data = await response.json()

      if (!response.ok) {
        setImageMessage(data.error ?? 'Не удалось распознать фото.')
        return
      }

      const suggestions = Array.isArray(data.suggestions) ? data.suggestions.filter(Boolean) : [data.query]
      setImageSuggestions(suggestions)
      setImageSuggestionIndex(0)
      setVisionMetadata({
        query: typeof data.query === 'string' ? data.query : undefined,
        rawText: typeof data.rawText === 'string' ? data.rawText : undefined,
        mode: typeof data.mode === 'string' ? data.mode : undefined,
        fallbackReason: typeof data.fallbackReason === 'string' ? data.fallbackReason : undefined,
        suggestions,
        suggestionIndex: 0,
        imageName: file.name,
        imageType: file.type,
        imageSize: file.size,
      })
      setSearchSource('image')
      setSearch(data.query)
      setImageMessage(`Фото распознано: ${data.query}`)
    } catch {
      setImageMessage('Не удалось отправить фото на распознавание.')
    } finally {
      setIsImageSearching(false)
      if (imageInputRef.current) {
        imageInputRef.current.value = ''
      }
    }
  }

  const clearImageSearch = () => {
    if (imagePreview) {
      URL.revokeObjectURL(imagePreview)
    }
    setImagePreview('')
    setImageMessage('')
    setImageSuggestions([])
    setImageSuggestionIndex(0)
    setVisionMetadata(null)
    setSearch('')
    if (imageInputRef.current) {
      imageInputRef.current.value = ''
    }
  }

  const useNextImageSuggestion = () => {
    if (imageSuggestions.length < 2) return
    const nextIndex = (imageSuggestionIndex + 1) % imageSuggestions.length
    const nextQuery = imageSuggestions[nextIndex]
    setImageSuggestionIndex(nextIndex)
    setVisionMetadata((metadata) =>
      metadata
        ? {
            ...metadata,
            query: nextQuery,
            suggestionIndex: nextIndex,
          }
        : metadata
    )
    setSearchSource('image-suggestion')
    setSearch(nextQuery)
    setImageMessage(`Фото распознано: ${nextQuery}`)
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Каталог товаров</h1>
          <p className="text-sm text-gray-500 mt-0.5">Добавляйте товары в избранное или сразу в заказ</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => setShowNotFound(true)} variant="outline" className="text-red-600 border-red-200 hover:bg-red-50">
            Не нашли товар?
          </Button>
          <Button onClick={() => router.push('/favorites')} variant="outline">
            ♥ Избранное
          </Button>
          <Button onClick={() => router.push('/order')} className="bg-blue-600 hover:bg-blue-700 text-white">
            К заказу
          </Button>
        </div>
      </div>

      {/* Search + filters */}
      <div className="bg-white rounded-xl border border-gray-200 p-4 mb-4">
        <div className="mb-3 flex gap-2">
          <Input
            placeholder="Поиск по названию, поставщику или смыслу: например, камчатский краб"
            value={search}
            onChange={(e) => {
              setSearchSource('text')
              setSearch(e.target.value)
              setVoiceMessage('')
              setImageMessage('')
              setImagePreview('')
              setImageSuggestions([])
              setImageSuggestionIndex(0)
            }}
          />
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => handleImageSearch(e.target.files?.[0] ?? null)}
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            onClick={() => imageInputRef.current?.click()}
            disabled={isImageSearching}
            title="Поиск по фото"
            aria-label="Поиск по фото"
          >
            <ImageUp />
          </Button>
          <Button
            type="button"
            variant={isListening ? 'destructive' : 'outline'}
            size="icon"
            onClick={handleVoiceSearch}
            title={isListening ? 'Остановить голосовой поиск' : 'Голосовой поиск'}
            aria-label={isListening ? 'Остановить голосовой поиск' : 'Голосовой поиск'}
          >
            {isListening ? <MicOff /> : <Mic />}
          </Button>
        </div>
        {(imageMessage || imagePreview) && (
          <div className="mb-3 flex items-center gap-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
            {imagePreview && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={imagePreview}
                alt="Фото для поиска"
                className="h-12 w-12 rounded-md object-cover"
              />
            )}
            <span className="min-w-0 flex-1">{imageMessage}</span>
            {imageSuggestions.length > 1 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={useNextImageSuggestion}
                className="shrink-0"
              >
                Другой вариант
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={clearImageSearch}
              title="Сбросить фото-поиск"
              aria-label="Сбросить фото-поиск"
              className="shrink-0"
            >
              <X className="size-4" />
            </Button>
          </div>
        )}
        {voiceMessage && (
          <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
            {voiceMessage}
          </div>
        )}
        {feedbackMessage && (
          <div className="mb-3 rounded-lg border border-emerald-100 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            {feedbackMessage}
          </div>
        )}
        {search.trim() && (hasSemanticResults || hasVectorResults) && (
          <div className="mb-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm text-blue-800">
            Найдены гибридные совпадения:{' '}
            {semanticHints.length > 0
              ? `запрос сопоставлен с категорией ${semanticHints.flatMap((hint) => hint.categories).join(', ')}`
              : 'запрос сопоставлен с близкими товарами'}
            {hasVectorResults ? ' и векторной близостью.' : ' и близкими товарами.'}
          </div>
        )}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={showFilters ? 'secondary' : 'outline'}
            onClick={() => setShowFilters((value) => !value)}
          >
            <SlidersHorizontal />
            Фильтры
            {activeFilterCount > 0 && (
              <span className="ml-1 rounded-full bg-blue-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {activeFilterCount}
              </span>
            )}
          </Button>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            className="h-8 rounded-lg border border-gray-200 bg-white px-2.5 text-sm text-gray-700 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
          >
            <option value="relevance">Сортировка: релевантность</option>
            <option value="name">Сортировка: название</option>
            <option value="price-asc">Цена: сначала дешевле</option>
            <option value="price-desc">Цена: сначала дороже</option>
          </select>
          <button
            type="button"
            onClick={() => setOnlyFavorites((value) => !value)}
            className={`h-8 rounded-lg border px-3 text-sm font-medium transition-colors ${
              onlyFavorites
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            В избранном
          </button>
          <button
            type="button"
            onClick={() => setOnlyCart((value) => !value)}
            className={`h-8 rounded-lg border px-3 text-sm font-medium transition-colors ${
              onlyCart
                ? 'border-blue-200 bg-blue-50 text-blue-700'
                : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
            }`}
          >
            В заказе
          </button>
          {activeFilterCount > 0 && (
            <button
              type="button"
              onClick={resetFilters}
              className="h-8 px-2 text-sm font-medium text-gray-400 hover:text-gray-700"
            >
              Сбросить
            </button>
          )}
        </div>
        {showFilters && (
          <div className="mb-3 grid grid-cols-1 gap-2 rounded-lg border border-gray-200 bg-gray-50 p-3 md:grid-cols-3">
            <label className="flex flex-col gap-1 text-xs font-medium text-gray-500">
              Поставщик
              <select
                value={supplier}
                onChange={(e) => setSupplier(e.target.value)}
                className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
              >
                {suppliers.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-gray-500">
              Единица
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
              >
                {units.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs font-medium text-gray-500">
              Цена
              <select
                value={priceRange}
                onChange={(e) => setPriceRange(e.target.value as PriceRangeId)}
                className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-blue-300 focus:ring-2 focus:ring-blue-100"
              >
                {PRICE_RANGES.map((range) => (
                  <option key={range.id} value={range.id}>
                    {range.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
        )}
        {activeFilters.length > 0 && (
          <div className="mb-3 flex flex-wrap gap-2">
            {activeFilters.map((filter) => (
              <button
                key={filter.label}
                type="button"
                onClick={filter.reset}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-blue-100 bg-blue-50 px-2.5 text-xs font-medium text-blue-700 hover:border-blue-200 hover:bg-blue-100"
              >
                {filter.label}
                <X className="size-3" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Product grid */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {visibleProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <div className="text-4xl">🔍</div>
            <p className="text-gray-500">Товары не найдены</p>
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b border-gray-200">
              <tr>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Артикул</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Товар</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Поставщик</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Категория</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Ед.</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Цена</th>
                <th className="w-64"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visibleProducts.map((product) => {
                const isFav = favoriteIds.has(product.id)
                return (
                  <tr key={product.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3 text-xs text-gray-400 font-mono">{product.article}</td>
                    <td className="px-4 py-3 font-medium text-gray-900">{product.name}</td>
                    <td className="px-4 py-3 text-gray-600">{product.supplier}</td>
                    <td className="px-4 py-3">
                      <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                        {product.category}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500">{product.unit}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {product.price ? `${product.price} ₽` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleFavClick(product)}
                          className={`text-sm px-2.5 py-1.5 rounded-lg border transition-all font-medium ${
                            isFav
                              ? 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-red-50 hover:text-red-600 hover:border-red-200'
                              : 'border-gray-200 text-gray-500 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700'
                          }`}
                        >
                          {isFav ? '★' : '☆'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleAddToOrder(product)}
                          className="text-sm px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-all font-medium"
                        >
                          + В заказ
                        </button>
                        {search.trim() && (
                          <button
                            type="button"
                            onClick={(event) => {
                              event.preventDefault()
                              event.stopPropagation()
                              handleOpenBadResultFeedback(product)
                            }}
                            className="text-sm px-2.5 py-1.5 rounded-lg border border-red-100 text-red-500 hover:border-red-200 hover:bg-red-50 transition-all font-medium"
                          >
                            Не то
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      <p className="text-xs text-gray-400 mt-3 text-right">
        {isInitialCatalogView
          ? `Показано: ${visibleProducts.length} случайных позиций · всего ${products.length}`
          : `Найдено: ${visibleProducts.length} из ${rankedProducts.length} в текущей выдаче · всего ${products.length}`}
      </p>

      <Dialog open={!!feedbackProduct} onOpenChange={handleCloseBadResultFeedback}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Что не так с результатом?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-500 -mt-2">{feedbackProduct?.name}</p>
          <div className="space-y-3 mt-2">
            <div>
              <label className="text-sm font-medium text-gray-700">Что ожидали найти?</label>
              <Input
                autoFocus
                placeholder="Например: краб камчатский очищенный"
                value={feedbackExpected}
                onChange={(e) => setFeedbackExpected(e.target.value)}
                className="mt-1"
              />
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700">Комментарий</label>
              <Textarea
                placeholder="Почему этот товар не подходит?"
                value={feedbackComment}
                onChange={(e) => setFeedbackComment(e.target.value)}
                className="mt-1 resize-none"
                rows={3}
              />
            </div>
            <Button
              className="w-full bg-blue-600 hover:bg-blue-700 text-white"
              onClick={handleSubmitBadResultFeedback}
            >
              Отправить
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Модалка: добавить в избранное */}
      <Dialog open={!!pendingFav} onOpenChange={handleCloseFav}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Добавить в избранное</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-500 -mt-2">{pendingFav?.name}</p>
          <div className="flex flex-col gap-2 mt-2">
            <button
              onClick={handleAddToGeneral}
              className="w-full text-left px-4 py-3 rounded-lg border border-gray-200 hover:border-blue-300 hover:bg-blue-50 transition-colors text-sm font-medium text-gray-700"
            >
              ♥ Просто в избранное
            </button>
            {favoriteLists.length > 0 && (
              <>
                <p className="text-xs text-gray-400 font-medium px-1 mt-1">Или выбрать список:</p>
                {favoriteLists.map((list) => (
                  <button
                    key={list.id}
                    onClick={() => handleAddToList(list.id)}
                    className="w-full text-left px-4 py-3 rounded-lg border border-gray-200 hover:border-blue-300 hover:bg-blue-50 transition-colors text-sm text-gray-700"
                  >
                    📋 {list.name}
                    <span className="text-xs text-gray-400 ml-2">{list.items.length} товаров</span>
                  </button>
                ))}
              </>
            )}
            {showNewListInput ? (
              <div className="flex gap-2 mt-1">
                <Input
                  autoFocus
                  placeholder="Название списка..."
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateList()}
                />
                <Button onClick={handleCreateList} className="bg-blue-600 text-white shrink-0">
                  Создать
                </Button>
              </div>
            ) : (
              <button
                onClick={() => setShowNewListInput(true)}
                className="w-full text-left px-4 py-3 rounded-lg border border-dashed border-gray-300 hover:border-blue-400 text-sm text-blue-600 transition-colors"
              >
                + Создать новый список
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Модалка: добавить в заказ */}
      <Dialog open={!!pendingOrder} onOpenChange={() => setPendingOrder(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Добавить в заказ</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-500 -mt-2">{pendingOrder?.name}</p>
          <div className="space-y-3 mt-2">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700">Количество *</label>
                <Input
                  autoFocus
                  type="number"
                  min={1}
                  placeholder="0"
                  value={orderQty}
                  onChange={(e) => setOrderQty(e.target.value)}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700">Единица</label>
                <Input
                  value={pendingOrder?.unit ?? ''}
                  disabled
                  className="mt-1 bg-gray-50 text-gray-500"
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700">Комментарий</label>
              <Textarea
                placeholder="Пожелания, уточнения..."
                value={orderComment}
                onChange={(e) => setOrderComment(e.target.value)}
                className="mt-1 resize-none"
                rows={2}
              />
            </div>
            <Button
              className="w-full bg-blue-600 hover:bg-blue-700 text-white"
              onClick={handleConfirmOrder}
              disabled={!orderQty || Number(orderQty) <= 0}
            >
              Добавить в заказ
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Модалка: не нашли товар */}
      <Dialog open={showNotFound} onOpenChange={setShowNotFound}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Не нашли товар?</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-gray-500 -mt-2">Опишите нужный товар и мы добавим его в каталог</p>
          <div className="space-y-3 mt-2">
            <div>
              <label className="text-sm font-medium text-gray-700">Название товара *</label>
              <Input
                placeholder="Например: Трюфельное масло"
                value={notFoundForm.name}
                onChange={(e) => setNotFoundForm((f) => ({ ...f, name: e.target.value }))}
                className="mt-1"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-sm font-medium text-gray-700">Количество</label>
                <Input
                  type="number"
                  placeholder="0"
                  value={notFoundForm.quantity}
                  onChange={(e) => setNotFoundForm((f) => ({ ...f, quantity: e.target.value }))}
                  className="mt-1"
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700">Единица измерения</label>
                <Input
                  placeholder="кг, л, шт..."
                  value={notFoundForm.unit}
                  onChange={(e) => setNotFoundForm((f) => ({ ...f, unit: e.target.value }))}
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700">Подразделение</label>
              <div className="flex gap-2 mt-1 flex-wrap">
                {['Кухня', 'Бар', 'Зал'].map((d) => (
                  <button
                    key={d}
                    onClick={() => setNotFoundForm((f) => ({ ...f, role: d }))}
                    className={`px-3 py-1.5 rounded-lg text-sm border transition-colors ${
                      notFoundForm.role === d
                        ? 'bg-blue-600 text-white border-blue-600'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <label className="text-sm font-medium text-gray-700">Комментарий</label>
              <Textarea
                placeholder="Дополнительная информация..."
                value={notFoundForm.comment}
                onChange={(e) => setNotFoundForm((f) => ({ ...f, comment: e.target.value }))}
                className="mt-1 resize-none"
                rows={3}
              />
            </div>
            <Button
              className="w-full bg-blue-600 hover:bg-blue-700 text-white"
              onClick={handleSubmitMissingProductFeedback}
              disabled={!notFoundForm.name}
            >
              Отправить запрос
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
