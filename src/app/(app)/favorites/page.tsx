'use client'

import { useState } from 'react'
import { useStore } from '@/lib/store'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useRouter } from 'next/navigation'

type Tab = 'all' | 'lists'

export default function FavoritesPage() {
  const router = useRouter()
  const favorites = useStore((s) => s.favorites)
  const favoriteLists = useStore((s) => s.favoriteLists)
  const removeFromFavorites = useStore((s) => s.removeFromFavorites)
  const removeFromFavoriteList = useStore((s) => s.removeFromFavoriteList)
  const addToCart = useStore((s) => s.addToCart)
  const createFavoriteList = useStore((s) => s.createFavoriteList)
  const deleteFavoriteList = useStore((s) => s.deleteFavoriteList)

  const [tab, setTab] = useState<Tab>('all')
  const [activeList, setActiveList] = useState<string | null>(favoriteLists[0]?.id ?? null)
  const [newListName, setNewListName] = useState('')
  const [showNewList, setShowNewList] = useState(false)

  const handleCreateList = () => {
    if (!newListName.trim()) return
    const id = createFavoriteList(newListName.trim())
    setActiveList(id)
    setNewListName('')
    setShowNewList(false)
  }

  const currentList = favoriteLists.find((l) => l.id === activeList)

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Избранное</h1>
          <p className="text-sm text-gray-500 mt-0.5">Сохранённые товары и списки закупок</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => router.push('/catalog')} variant="outline">
            Каталог
          </Button>
          <Button onClick={() => router.push('/order')} className="bg-blue-600 hover:bg-blue-700 text-white">
            К заказу
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 mb-4 bg-gray-100 p-1 rounded-xl w-fit">
        <button
          onClick={() => setTab('all')}
          className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
            tab === 'all' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Все избранное
          <span className="ml-1.5 text-xs text-gray-400">{favorites.length}</span>
        </button>
        <button
          onClick={() => setTab('lists')}
          className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
            tab === 'lists' ? 'bg-white text-gray-900 shadow-sm' : 'text-gray-500 hover:text-gray-700'
          }`}
        >
          Списки
          <span className="ml-1.5 text-xs text-gray-400">{favoriteLists.length}</span>
        </button>
      </div>

      {/* All favorites */}
      {tab === 'all' && (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          {favorites.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 gap-3">
              <div className="text-4xl">♡</div>
              <p className="text-gray-500">Нет избранных товаров</p>
              <Button onClick={() => router.push('/catalog')} variant="outline" className="mt-2">
                Перейти в каталог
              </Button>
            </div>
          ) : (
            <>
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Товар</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Поставщик</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Ед.</th>
                    <th className="text-left px-4 py-3 font-medium text-gray-600">Цена</th>
                    <th className="w-24"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {favorites.map((item) => (
                    <tr key={item.id} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium text-gray-900">{item.name}</td>
                      <td className="px-4 py-3 text-gray-600">{item.supplier}</td>
                      <td className="px-4 py-3 text-gray-500">{item.unit}</td>
                      <td className="px-4 py-3 text-gray-600">
                        {item.price ? `${item.price} ₽` : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          onClick={() => removeFromFavorites(item.id)}
                          className="text-xs text-red-500 hover:text-red-700 transition-colors"
                        >
                          Удалить
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="px-4 py-3 border-t border-gray-100 flex justify-end">
                <Button
                  className="bg-blue-600 hover:bg-blue-700 text-white"
                  onClick={() => {
                    favorites.forEach((item) => addToCart(item, 1))
                    router.push('/order')
                  }}
                >
                  Добавить в заказ
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {/* Lists */}
      {tab === 'lists' && (
        <div className="flex gap-4">
          {/* Sidebar со списками */}
          <div className="w-56 shrink-0 flex flex-col gap-2">
            {favoriteLists.map((list) => (
              <div
                key={list.id}
                className={`group relative rounded-xl border transition-colors ${
                  activeList === list.id
                    ? 'border-blue-300 bg-blue-50'
                    : 'border-gray-200 bg-white hover:border-blue-200'
                }`}
              >
                <button
                  onClick={() => setActiveList(list.id)}
                  className="w-full text-left px-4 py-3"
                >
                  <div className={`text-sm font-medium ${activeList === list.id ? 'text-blue-700' : 'text-gray-700'}`}>
                    {list.name}
                  </div>
                  <div className="text-xs text-gray-400 mt-0.5">{list.items.length} товаров</div>
                </button>
                <button
                  onClick={() => {
                    deleteFavoriteList(list.id)
                    if (activeList === list.id) setActiveList(favoriteLists.find((l) => l.id !== list.id)?.id ?? null)
                  }}
                  className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 text-gray-300 hover:text-red-500 transition-all text-xs px-1"
                  title="Удалить список"
                >
                  ✕
                </button>
              </div>
            ))}

            {showNewList ? (
              <div className="flex flex-col gap-2 mt-1">
                <Input
                  autoFocus
                  placeholder="Название списка..."
                  value={newListName}
                  onChange={(e) => setNewListName(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleCreateList()}
                />
                <Button onClick={handleCreateList} className="bg-blue-600 text-white w-full">
                  Создать
                </Button>
              </div>
            ) : (
              <button
                onClick={() => setShowNewList(true)}
                className="text-left px-4 py-3 rounded-xl border border-dashed border-gray-300 text-sm text-blue-600 hover:border-blue-400 transition-colors"
              >
                + Новый список
              </button>
            )}
          </div>

          {/* Товары списка */}
          <div className="flex-1 bg-white rounded-xl border border-gray-200 overflow-hidden">
            {!currentList ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="text-4xl">📋</div>
                <p className="text-gray-500">Выберите список слева</p>
              </div>
            ) : currentList.items.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="text-4xl">📋</div>
                <p className="text-gray-500">Список пустой</p>
                <Button onClick={() => router.push('/catalog')} variant="outline">
                  Добавить из каталога
                </Button>
              </div>
            ) : (
              <>
                <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                  <h2 className="font-semibold text-gray-800">{currentList.name}</h2>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-gray-400">{currentList.items.length} товаров</span>
                    <Button
                      size="sm"
                      className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-7"
                      onClick={() => {
                        currentList.items.forEach((item) => addToCart(item, 1))
                        router.push('/order')
                      }}
                    >
                      Добавить в заказ
                    </Button>
                  </div>
                </div>
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-gray-200">
                    <tr>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Товар</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Поставщик</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Ед.</th>
                      <th className="text-left px-4 py-3 font-medium text-gray-600">Цена</th>
                      <th className="w-24"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {currentList.items.map((item) => (
                      <tr key={item.id} className="hover:bg-gray-50">
                        <td className="px-4 py-3 font-medium text-gray-900">{item.name}</td>
                        <td className="px-4 py-3 text-gray-600">{item.supplier}</td>
                        <td className="px-4 py-3 text-gray-500">{item.unit}</td>
                        <td className="px-4 py-3 text-gray-600">
                          {item.price ? `${item.price} ₽` : '—'}
                        </td>
                        <td className="px-4 py-3">
                          <button
                            onClick={() => removeFromFavoriteList(item.id, currentList.id)}
                            className="text-xs text-red-500 hover:text-red-700 transition-colors"
                          >
                            Удалить
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
