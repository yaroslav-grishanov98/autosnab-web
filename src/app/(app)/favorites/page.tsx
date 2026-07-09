'use client'

import { useState } from 'react'
import { useStore } from '@/lib/store'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { useRouter } from 'next/navigation'

type Tab = 'all' | 'lists'
type ListScope = 'current' | 'all'
type ListSort = 'name' | 'price-asc' | 'price-desc' | 'supplier' | 'category'
type ListGroup = 'none' | 'list' | 'supplier' | 'category'

const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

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
  const [allSearch, setAllSearch] = useState('')
  const [listSearch, setListSearch] = useState('')
  const [listScope, setListScope] = useState<ListScope>('current')
  const [listSupplier, setListSupplier] = useState('Все поставщики')
  const [listCategory, setListCategory] = useState('Все категории')
  const [listUnit, setListUnit] = useState('Все ед.')
  const [listSort, setListSort] = useState<ListSort>('name')
  const [listGroup, setListGroup] = useState<ListGroup>('none')

  const handleCreateList = () => {
    if (!newListName.trim()) return
    const id = createFavoriteList(newListName.trim())
    setActiveList(id)
    setNewListName('')
    setShowNewList(false)
  }

  const normalizedAllSearch = normalize(allSearch)
  const filteredFavorites = favorites.filter((item) => {
    const haystack = normalize(`${item.name} ${item.article} ${item.supplier} ${item.category} ${item.unit}`)
    return !normalizedAllSearch || haystack.includes(normalizedAllSearch)
  })
  const currentList = favoriteLists.find((l) => l.id === activeList)
  const listRows = favoriteLists.flatMap((list) =>
    list.items.map((item) => ({
      ...item,
      listId: list.id,
      listName: list.name,
    }))
  )
  const listSuppliers = ['Все поставщики', ...Array.from(new Set(listRows.map((item) => item.supplier))).sort((a, b) => a.localeCompare(b, 'ru'))]
  const listCategories = ['Все категории', ...Array.from(new Set(listRows.map((item) => item.category))).sort((a, b) => a.localeCompare(b, 'ru'))]
  const listUnits = ['Все ед.', ...Array.from(new Set(listRows.map((item) => item.unit))).sort((a, b) => a.localeCompare(b, 'ru'))]
  const scopedListRows = listScope === 'all' ? listRows : listRows.filter((item) => item.listId === activeList)
  const normalizedListSearch = normalize(listSearch)
  const filteredListRows = scopedListRows
    .filter((item) => {
      const haystack = normalize(
        `${item.name} ${item.article} ${item.supplier} ${item.category} ${item.unit} ${item.listName}`
      )
      const matchSearch = !normalizedListSearch || haystack.includes(normalizedListSearch)
      const matchSupplier = listSupplier === 'Все поставщики' || item.supplier === listSupplier
      const matchCategory = listCategory === 'Все категории' || item.category === listCategory
      const matchUnit = listUnit === 'Все ед.' || item.unit === listUnit

      return matchSearch && matchSupplier && matchCategory && matchUnit
    })
    .sort((a, b) => {
      if (listSort === 'price-asc') return (a.price ?? Number.MAX_SAFE_INTEGER) - (b.price ?? Number.MAX_SAFE_INTEGER)
      if (listSort === 'price-desc') return (b.price ?? 0) - (a.price ?? 0)
      if (listSort === 'supplier') return a.supplier.localeCompare(b.supplier, 'ru')
      if (listSort === 'category') return a.category.localeCompare(b.category, 'ru')
      return a.name.localeCompare(b.name, 'ru')
    })
  const groupedListRows = filteredListRows.reduce<Record<string, typeof filteredListRows>>((acc, item) => {
    const key =
      listGroup === 'supplier'
        ? item.supplier
        : listGroup === 'category'
          ? item.category
          : listGroup === 'list'
            ? item.listName
            : 'Товары'

    if (!acc[key]) acc[key] = []
    acc[key].push(item)
    return acc
  }, {})
  const listFilterCount = [
    listSearch.trim(),
    listScope === 'all',
    listSupplier !== 'Все поставщики',
    listCategory !== 'Все категории',
    listUnit !== 'Все ед.',
    listSort !== 'name',
    listGroup !== 'none',
  ].filter(Boolean).length

  const resetListFilters = () => {
    setListSearch('')
    setListScope('current')
    setListSupplier('Все поставщики')
    setListCategory('Все категории')
    setListUnit('Все ед.')
    setListSort('name')
    setListGroup('none')
  }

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
              <div className="border-b border-gray-100 p-4">
                <Input
                  placeholder="Поиск в избранном: товар, артикул, поставщик, категория..."
                  value={allSearch}
                  onChange={(e) => setAllSearch(e.target.value)}
                />
                <p className="mt-2 text-xs text-gray-400">
                  Найдено {filteredFavorites.length} из {favorites.length} товаров
                </p>
              </div>
              {filteredFavorites.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3">
                  <div className="text-4xl">🔍</div>
                  <p className="text-gray-500">В избранном ничего не найдено</p>
                  <button onClick={() => setAllSearch('')} className="text-sm font-medium text-blue-600">
                    Сбросить поиск
                  </button>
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
                  {filteredFavorites.map((item) => (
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
                    filteredFavorites.forEach((item) => addToCart(item, 1))
                    router.push('/order')
                  }}
                >
                  Добавить в заказ
                </Button>
              </div>
              </>
              )}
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
            <div className="px-4 py-3 border-b border-gray-100">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-gray-800">
                    {listScope === 'all' ? 'Все списки' : currentList?.name ?? 'Список не выбран'}
                  </h2>
                  <p className="text-xs text-gray-400 mt-0.5">
                    Найдено {filteredListRows.length} из {scopedListRows.length} товаров
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {listFilterCount > 0 && (
                    <button
                      onClick={resetListFilters}
                      className="text-xs font-medium text-gray-400 hover:text-gray-700"
                    >
                      Сбросить
                    </button>
                  )}
                  <Button
                    size="sm"
                    className="bg-blue-600 hover:bg-blue-700 text-white text-xs h-7"
                    disabled={filteredListRows.length === 0}
                    onClick={() => {
                      filteredListRows.forEach((item) => addToCart(item, 1))
                      router.push('/order')
                    }}
                  >
                    В заказ
                  </Button>
                </div>
              </div>

              <div className="mt-3 space-y-2">
                <Input
                  placeholder="Поиск в списках: товар, поставщик, категория, артикул..."
                  value={listSearch}
                  onChange={(e) => setListSearch(e.target.value)}
                />
                <div className="flex flex-wrap gap-2">
                  <select
                    value={listScope}
                    onChange={(e) => setListScope(e.target.value as ListScope)}
                    className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-blue-300"
                  >
                    <option value="current">Текущий список</option>
                    <option value="all">Все списки</option>
                  </select>
                  <select
                    value={listSupplier}
                    onChange={(e) => setListSupplier(e.target.value)}
                    className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-blue-300"
                  >
                    {listSuppliers.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                  <select
                    value={listCategory}
                    onChange={(e) => setListCategory(e.target.value)}
                    className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-blue-300"
                  >
                    {listCategories.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                  <select
                    value={listUnit}
                    onChange={(e) => setListUnit(e.target.value)}
                    className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-blue-300"
                  >
                    {listUnits.map((item) => (
                      <option key={item} value={item}>{item}</option>
                    ))}
                  </select>
                  <select
                    value={listSort}
                    onChange={(e) => setListSort(e.target.value as ListSort)}
                    className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-blue-300"
                  >
                    <option value="name">Название</option>
                    <option value="price-asc">Цена дешевле</option>
                    <option value="price-desc">Цена дороже</option>
                    <option value="supplier">Поставщик</option>
                    <option value="category">Категория</option>
                  </select>
                  <select
                    value={listGroup}
                    onChange={(e) => setListGroup(e.target.value as ListGroup)}
                    className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-700 outline-none focus:border-blue-300"
                  >
                    <option value="none">Без группировки</option>
                    <option value="list">По списку</option>
                    <option value="supplier">По поставщику</option>
                    <option value="category">По категории</option>
                  </select>
                </div>
              </div>
            </div>

            {!currentList && listScope === 'current' ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="text-4xl">📋</div>
                <p className="text-gray-500">Выберите список слева или включите поиск по всем спискам</p>
              </div>
            ) : scopedListRows.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="text-4xl">📋</div>
                <p className="text-gray-500">В выбранной области нет товаров</p>
                <Button onClick={() => router.push('/catalog')} variant="outline">
                  Добавить из каталога
                </Button>
              </div>
            ) : filteredListRows.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 gap-3">
                <div className="text-4xl">🔍</div>
                <p className="text-gray-500">По этим фильтрам ничего не найдено</p>
                <button onClick={resetListFilters} className="text-sm font-medium text-blue-600">
                  Сбросить фильтры
                </button>
              </div>
            ) : (
              <div>
                {Object.entries(groupedListRows).map(([groupName, items]) => (
                  <div key={groupName}>
                    {listGroup !== 'none' && (
                      <div className="bg-gray-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-gray-400">
                        {groupName} · {items.length}
                      </div>
                    )}
                    <table className="w-full text-sm">
                      <thead className="bg-gray-50 border-b border-gray-200">
                        <tr>
                          {listScope === 'all' && (
                            <th className="text-left px-4 py-3 font-medium text-gray-600">Список</th>
                          )}
                          <th className="text-left px-4 py-3 font-medium text-gray-600">Товар</th>
                          <th className="text-left px-4 py-3 font-medium text-gray-600">Поставщик</th>
                          <th className="text-left px-4 py-3 font-medium text-gray-600">Категория</th>
                          <th className="text-left px-4 py-3 font-medium text-gray-600">Ед.</th>
                          <th className="text-left px-4 py-3 font-medium text-gray-600">Цена</th>
                          <th className="w-24"></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {items.map((item) => (
                          <tr key={`${item.listId}-${item.id}`} className="hover:bg-gray-50">
                            {listScope === 'all' && (
                              <td className="px-4 py-3 text-xs font-medium text-blue-600">{item.listName}</td>
                            )}
                            <td className="px-4 py-3 font-medium text-gray-900">{item.name}</td>
                            <td className="px-4 py-3 text-gray-600">{item.supplier}</td>
                            <td className="px-4 py-3">
                              <span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">
                                {item.category}
                              </span>
                            </td>
                            <td className="px-4 py-3 text-gray-500">{item.unit}</td>
                            <td className="px-4 py-3 text-gray-600">
                              {item.price ? `${item.price} ₽` : '—'}
                            </td>
                            <td className="px-4 py-3">
                              <button
                                onClick={() => removeFromFavoriteList(item.id, item.listId)}
                                className="text-xs text-red-500 hover:text-red-700 transition-colors"
                              >
                                Удалить
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
