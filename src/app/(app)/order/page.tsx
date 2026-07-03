'use client'

import { useState, useEffect } from 'react'
import { useStore } from '@/lib/store'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ROLES, MOCK_CATALOG } from '@/lib/mock-data'

const RECOMMENDATIONS = [
  MOCK_CATALOG[0],  // Куриное филе
  MOCK_CATALOG[3],  // Картофель
  MOCK_CATALOG[8],  // Молоко 3.2%
  MOCK_CATALOG[11], // Яйца С1
  MOCK_CATALOG[17], // Кофе Lavazza
  MOCK_CATALOG[18], // Мука пшеничная
]

export default function OrderPage() {
  const router = useRouter()
  const role = useStore((s) => s.role)
  const cartItems = useStore((s) => s.cartItems)
  const addToCart = useStore((s) => s.addToCart)
  const removeFromCart = useStore((s) => s.removeFromCart)
  const updateCartQuantity = useStore((s) => s.updateCartQuantity)
  const updateCartComment = useStore((s) => s.updateCartComment)
  const clearCart = useStore((s) => s.clearCart)
  const submitOrder = useStore((s) => s.submitOrder)

  const [submitted, setSubmitted] = useState(false)

  const roleLabel = ROLES.find((r) => r.id === role)?.label ?? ''
  const filledItems = cartItems.filter((c) => c.quantity > 0)
  const total = filledItems.reduce((sum, c) => sum + (c.price ?? 0) * c.quantity, 0)

  const groupedBySupplier = cartItems.reduce<Record<string, typeof cartItems>>((acc, item) => {
    if (!acc[item.supplier]) acc[item.supplier] = []
    acc[item.supplier].push(item)
    return acc
  }, {})

  const cartProductIds = new Set(cartItems.map((c) => c.id))

  const handleSubmit = () => {
    if (!filledItems.length) return
    submitOrder()
    setSubmitted(true)
    setTimeout(() => {
      setSubmitted(false)
      router.push('/history')
    }, 2000)
  }

  useEffect(() => {
    if (!role) router.push('/')
  }, [role, router])

  if (!role) return null

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Корзина</h1>
          <p className="text-sm text-gray-500 mt-0.5">Роль: {roleLabel}</p>
        </div>
        <Button variant="outline" onClick={() => router.push('/catalog')}>
          + Добавить из каталога
        </Button>
      </div>

      {submitted ? (
        <div className="flex flex-col items-center justify-center py-24 gap-3">
          <div className="text-5xl">✅</div>
          <p className="text-xl font-semibold text-gray-800">Заказ оформлен!</p>
          <p className="text-sm text-gray-500">Переходим в историю заказов...</p>
        </div>
      ) : cartItems.length === 0 ? (
        <div>
          <div className="flex flex-col items-center justify-center py-10 gap-2">
            <div className="text-4xl">🛒</div>
            <p className="text-gray-700 font-medium text-lg">Корзина пуста</p>
            <p className="text-sm text-gray-400">Добавьте товары из каталога или из рекомендаций</p>
          </div>

          <div className="mt-2">
            <p className="text-sm font-semibold text-gray-600 mb-3">Часто заказывают:</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {RECOMMENDATIONS.map((product) => (
                <div
                  key={product.id}
                  className="bg-white rounded-xl border border-gray-200 p-4 flex flex-col gap-2"
                >
                  <div>
                    <p className="font-medium text-gray-900 text-sm">{product.name}</p>
                    <p className="text-xs text-gray-400 mt-0.5">{product.supplier}</p>
                  </div>
                  <div className="flex items-center justify-between mt-auto">
                    <span className="text-sm text-gray-600">
                      {product.price ? `${product.price} ₽/${product.unit}` : product.unit}
                    </span>
                    <button
                      onClick={() => addToCart(product, 1)}
                      className="text-xs px-2.5 py-1.5 rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors font-medium"
                    >
                      + Добавить
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-4 mb-4">
            {Object.entries(groupedBySupplier).map(([supplier, items]) => {
              const supplierTotal = items.reduce((sum, c) => sum + (c.price ?? 0) * c.quantity, 0)
              return (
                <div key={supplier} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2.5 bg-blue-50 border-b border-blue-100">
                    <span className="text-sm font-semibold text-blue-800">{supplier}</span>
                    {supplierTotal > 0 && (
                      <span className="text-sm font-semibold text-blue-700">{supplierTotal.toLocaleString()} ₽</span>
                    )}
                  </div>
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 border-b border-gray-200">
                      <tr>
                        <th className="text-left px-4 py-2 font-medium text-gray-600">Товар</th>
                        <th className="text-left px-4 py-2 font-medium text-gray-600">Ед.</th>
                        <th className="text-left px-4 py-2 font-medium text-gray-600">Цена</th>
                        <th className="text-left px-4 py-2 font-medium text-gray-600 w-28">Кол-во</th>
                        <th className="text-left px-4 py-2 font-medium text-gray-600">Комментарий</th>
                        <th className="w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {items.map((item) => (
                        <tr key={item.id} className={item.quantity > 0 ? 'bg-blue-50/30' : ''}>
                          <td className="px-4 py-3 font-medium text-gray-900">{item.name}</td>
                          <td className="px-4 py-3 text-gray-500">{item.unit}</td>
                          <td className="px-4 py-3 text-gray-600">
                            {item.price
                              ? item.quantity > 0
                                ? <span className="font-medium text-gray-900">{(item.price * item.quantity).toLocaleString()} ₽</span>
                                : `${item.price} ₽`
                              : '—'}
                          </td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-1">
                              <button
                                onClick={() => updateCartQuantity(item.id, Math.max(0, item.quantity - 1))}
                                className="w-7 h-7 rounded-md border border-gray-200 flex items-center justify-center text-gray-600 hover:bg-gray-100 text-base"
                              >
                                −
                              </button>
                              <Input
                                type="number"
                                min={0}
                                value={item.quantity || ''}
                                placeholder="0"
                                onChange={(e) => updateCartQuantity(item.id, Number(e.target.value))}
                                className="w-16 text-center h-7 px-1"
                              />
                              <button
                                onClick={() => updateCartQuantity(item.id, item.quantity + 1)}
                                className="w-7 h-7 rounded-md border border-gray-200 flex items-center justify-center text-gray-600 hover:bg-gray-100 text-base"
                              >
                                +
                              </button>
                            </div>
                          </td>
                          <td className="px-4 py-3">
                            <Input
                              placeholder="Комментарий..."
                              value={item.comment}
                              onChange={(e) => updateCartComment(item.id, e.target.value)}
                              className="h-7 text-xs"
                            />
                          </td>
                          <td className="px-4 py-3">
                            <button
                              onClick={() => removeFromCart(item.id)}
                              className="text-gray-300 hover:text-red-400 transition-colors"
                              title="Удалить"
                            >
                              ✕
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            })}
          </div>

          {RECOMMENDATIONS.filter((p) => !cartProductIds.has(p.id)).length > 0 && (
            <div className="mb-4">
              <p className="text-xs font-medium text-gray-400 mb-2">Добавить ещё:</p>
              <div className="flex gap-2 flex-wrap">
                {RECOMMENDATIONS.filter((p) => !cartProductIds.has(p.id)).map((product) => (
                  <button
                    key={product.id}
                    onClick={() => addToCart(product, 1)}
                    className="text-xs px-3 py-1.5 rounded-full border border-gray-200 text-gray-600 hover:border-blue-300 hover:bg-blue-50 hover:text-blue-700 transition-colors"
                  >
                    + {product.name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between bg-white rounded-xl border border-gray-200 px-6 py-4">
            <div className="flex items-center gap-4">
              <span className="text-sm text-gray-500">
                Позиций: <span className="font-semibold text-gray-800">{filledItems.length}</span>
              </span>
              {total > 0 && (
                <span className="text-sm text-gray-500">
                  Сумма: <span className="font-semibold text-gray-800">{total.toLocaleString()} ₽</span>
                </span>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={clearCart}>
                Очистить
              </Button>
              <Button
                onClick={handleSubmit}
                disabled={filledItems.length === 0}
                className="bg-blue-600 hover:bg-blue-700 text-white"
              >
                Оформить заказ
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
