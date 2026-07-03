'use client'

import { useRef, useState } from 'react'
import { useStore } from '@/lib/store'
import { MOCK_CATALOG } from '@/lib/mock-data'
import type { Product } from '@/lib/mock-data'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useRouter } from 'next/navigation'
import { getSemanticHints, searchProducts } from '@/lib/semantic-search'
import { cleanVoiceSearchQuery } from '@/lib/voice-search'
import { ImageUp, Mic, MicOff } from 'lucide-react'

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

const CATEGORIES = ['Все', ...Array.from(new Set(MOCK_CATALOG.map((p) => p.category)))]

export default function CatalogPage() {
  const router = useRouter()
  const favorites = useStore((s) => s.favorites)
  const favoriteLists = useStore((s) => s.favoriteLists)
  const addToFavorites = useStore((s) => s.addToFavorites)
  const removeFromFavorites = useStore((s) => s.removeFromFavorites)
  const addToFavoriteList = useStore((s) => s.addToFavoriteList)
  const createFavoriteList = useStore((s) => s.createFavoriteList)
  const addToCart = useStore((s) => s.addToCart)

  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('Все')
  const [isListening, setIsListening] = useState(false)
  const [voiceMessage, setVoiceMessage] = useState('')
  const [imageMessage, setImageMessage] = useState('')
  const [imagePreview, setImagePreview] = useState('')
  const [isImageSearching, setIsImageSearching] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const imageInputRef = useRef<HTMLInputElement | null>(null)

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

  const favoriteIds = new Set(favorites.map((f) => f.id))

  const rankedProducts = searchProducts(MOCK_CATALOG, search, category, 'Все')
  const filtered = rankedProducts.map((item) => item.product)
  const hasSemanticResults = rankedProducts.some((item) => item.reason === 'semantic')
  const semanticHints = getSemanticHints(search)

  // Избранное
  const handleFavClick = (product: Product) => {
    if (favoriteIds.has(product.id)) {
      removeFromFavorites(product.id)
    } else {
      setPendingFav(product)
    }
  }

  const handleAddToGeneral = () => {
    if (!pendingFav) return
    addToFavorites(pendingFav)
    setPendingFav(null)
  }

  const handleAddToList = (listId: string) => {
    if (!pendingFav) return
    addToFavoriteList(pendingFav, listId)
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
    setPendingOrder(product)
    setOrderQty('')
    setOrderComment('')
  }

  const handleConfirmOrder = () => {
    if (!pendingOrder || !orderQty) return
    addToCart(pendingOrder, Number(orderQty), orderComment)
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
              setSearch(e.target.value)
              setVoiceMessage('')
              setImageMessage('')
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
            <span>{imageMessage}</span>
          </div>
        )}
        {voiceMessage && (
          <div className="mb-3 rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-sm text-gray-700">
            {voiceMessage}
          </div>
        )}
        {search.trim() && hasSemanticResults && (
          <div className="mb-3 rounded-lg border border-blue-100 bg-blue-50 px-3 py-2 text-sm text-blue-800">
            Найдены смысловые совпадения: запрос сопоставлен с категорией{' '}
            {semanticHints.flatMap((hint) => hint.categories).join(', ')} и близкими товарами.
          </div>
        )}
        <div className="flex gap-2 flex-wrap">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-full text-sm font-medium transition-colors ${
                category === cat ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Product grid */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        {filtered.length === 0 ? (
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
                <th className="w-52"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((product) => {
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
                          onClick={() => handleAddToOrder(product)}
                          className="text-sm px-2.5 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-all font-medium"
                        >
                          + В заказ
                        </button>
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
        Найдено: {filtered.length} из {MOCK_CATALOG.length}
      </p>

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
              onClick={() => {
                setShowNotFound(false)
                setNotFoundForm({ name: '', quantity: '', unit: '', comment: '', role: '' })
              }}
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
