'use client'

import { useState } from 'react'
import { useStore } from '@/lib/store'
import { ROLES, STATUS_LABELS } from '@/lib/mock-data'
import type { Role } from '@/lib/mock-data'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

const ROLE_ICONS: Record<Role, string> = {
  kitchen: '🍳',
  bar: '🍸',
  hall: '🪑',
  admin: '👤',
  supplier: '📦',
}

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-700',
  confirmed: 'bg-blue-100 text-blue-700',
  shipped: 'bg-purple-100 text-purple-700',
  delivered: 'bg-green-100 text-green-700',
  cancelled: 'bg-red-100 text-red-700',
}

export default function ProfilePage() {
  const user = useStore((s) => s.user)
  const orders = useStore((s) => s.orders)
  const favorites = useStore((s) => s.favorites)
  const favoriteLists = useStore((s) => s.favoriteLists)
  const updateUser = useStore((s) => s.updateUser)

  const [editing, setEditing] = useState(false)
  const [editForm, setEditForm] = useState({ name: '', restaurant_name: '', role: '' as Role })
  const [tab, setTab] = useState<'info' | 'orders' | 'favorites'>('info')
  const [expandedOrder, setExpandedOrder] = useState<string | null>(null)

  const startEdit = () => {
    setEditForm({
      name: user?.name ?? '',
      restaurant_name: user?.restaurant_name ?? '',
      role: user?.role ?? 'kitchen',
    })
    setEditing(true)
  }

  const saveEdit = () => {
    updateUser(editForm)
    setEditing(false)
  }

  if (!user) return null

  return (
    <div className="max-w-3xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Мой кабинет</h1>
          <p className="text-sm text-gray-500 mt-0.5">Личные данные и история заказов</p>
        </div>
      </div>

      {/* Вкладки */}
      <div className="flex gap-1 bg-gray-100 rounded-xl p-1 mb-6 w-fit">
        {(['info', 'orders', 'favorites'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-5 py-2 rounded-lg text-sm font-medium transition-all ${
              tab === t ? 'bg-white text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-800'
            }`}
          >
            {t === 'info' && 'Профиль'}
            {t === 'orders' && `Заказы (${orders.length})`}
            {t === 'favorites' && `Избранное (${favorites.length})`}
          </button>
        ))}
      </div>

      {/* Профиль */}
      {tab === 'info' && (
        <div className="bg-white rounded-xl border border-gray-200 p-6">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-lg font-semibold text-gray-800">Компания / Сотрудник</h2>
            {!editing ? (
              <Button variant="outline" onClick={startEdit}>Редактировать</Button>
            ) : (
              <div className="flex gap-2">
                <Button className="bg-blue-600 hover:bg-blue-700 text-white" onClick={saveEdit}>
                  Сохранить
                </Button>
                <Button variant="outline" onClick={() => setEditing(false)}>Отмена</Button>
              </div>
            )}
          </div>

          {!editing ? (
            <div className="space-y-4">
              <Row label="ФИО" value={user.name} />
              <Row label="Email" value={user.email} />
              <Row label="Заведение" value={user.restaurant_name || '—'} />
              <Row label="Подразделение" value={
                <span className="flex items-center gap-2">
                  <span>{ROLE_ICONS[user.role]}</span>
                  {ROLES.find((r) => r.id === user.role)?.label}
                </span>
              } />
              <Row label="Зарегистрирован" value={new Date(user.created_at).toLocaleDateString('ru-RU')} />
              {user.telegram_id && <Row label="Telegram ID" value={String(user.telegram_id)} />}
            </div>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">ФИО</label>
                <Input
                  value={editForm.name}
                  onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Email</label>
                <Input value={user.email} disabled className="bg-gray-50 text-gray-500" />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-1">Название заведения</label>
                <Input
                  placeholder="Кафе Центральное"
                  value={editForm.restaurant_name}
                  onChange={(e) => setEditForm((f) => ({ ...f, restaurant_name: e.target.value }))}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-gray-700 block mb-2">Подразделение</label>
                <div className="grid grid-cols-2 gap-2">
                  {ROLES.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setEditForm((f) => ({ ...f, role: r.id }))}
                      className={`flex items-center gap-2 px-4 py-3 rounded-xl border-2 text-sm font-medium transition-all ${
                        editForm.role === r.id
                          ? 'border-blue-500 bg-blue-50 text-blue-700'
                          : 'border-gray-200 text-gray-600 hover:border-blue-300'
                      }`}
                    >
                      <span>{ROLE_ICONS[r.id]}</span>
                      {r.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* История заказов */}
      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.length === 0 ? (
            <div className="bg-white rounded-xl border border-gray-200 flex flex-col items-center py-16 gap-3">
              <div className="text-4xl">📋</div>
              <p className="text-gray-500">Заказов ещё нет</p>
            </div>
          ) : (
            orders.map((order) => {
              const isOpen = expandedOrder === order.id
              const totalQty = order.items.reduce((s, i) => s + i.quantity, 0)
              const totalSum = order.items.reduce((s, i) => s + (i.price ?? 0) * i.quantity, 0)
              return (
                <div key={order.id} className="bg-white rounded-xl border border-gray-200 overflow-hidden">
                  <button
                    onClick={() => setExpandedOrder(isOpen ? null : order.id)}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-gray-50 transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      <div className="text-left">
                        <p className="font-semibold text-gray-900 text-sm">{order.number}</p>
                        <p className="text-xs text-gray-500 mt-0.5">{order.date} · {totalQty} позиций</p>
                      </div>
                      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                        {ROLE_ICONS[order.role]} {ROLES.find((r) => r.id === order.role)?.label}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {totalSum > 0 && (
                        <span className="text-sm font-medium text-gray-700">{totalSum.toLocaleString()} ₽</span>
                      )}
                      <span className="text-gray-400">{isOpen ? '▲' : '▼'}</span>
                    </div>
                  </button>
                  {isOpen && (
                    <div className="border-t border-gray-100">
                      <table className="w-full text-sm">
                        <thead className="bg-gray-50">
                          <tr>
                            <th className="text-left px-5 py-2 text-xs font-medium text-gray-500">Товар</th>
                            <th className="text-left px-3 py-2 text-xs font-medium text-gray-500">Поставщик</th>
                            <th className="text-center px-3 py-2 text-xs font-medium text-gray-500">Кол-во</th>
                            <th className="text-right px-5 py-2 text-xs font-medium text-gray-500">Статус</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-gray-50">
                          {order.items.map((item) => (
                            <tr key={item.productId} className="hover:bg-gray-50">
                              <td className="px-5 py-2.5 font-medium text-gray-800">{item.name}</td>
                              <td className="px-3 py-2.5 text-gray-500 text-xs">{item.supplier}</td>
                              <td className="px-3 py-2.5 text-center text-gray-700">
                                {item.quantity} {item.unit}
                              </td>
                              <td className="px-5 py-2.5 text-right">
                                <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLORS[item.status]}`}>
                                  {STATUS_LABELS[item.status]}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>
      )}

      {/* Избранное */}
      {tab === 'favorites' && (
        <div className="space-y-4">
          {favorites.length > 0 && (
            <div className="bg-white rounded-xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">Все избранные товары ({favorites.length})</h3>
              <div className="flex flex-wrap gap-2">
                {favorites.map((f) => (
                  <span key={f.id} className="text-sm bg-blue-50 text-blue-700 px-3 py-1.5 rounded-lg border border-blue-200">
                    {f.name}
                  </span>
                ))}
              </div>
            </div>
          )}
          {favoriteLists.map((list) => (
            <div key={list.id} className="bg-white rounded-xl border border-gray-200 p-5">
              <h3 className="text-sm font-semibold text-gray-700 mb-3">
                📋 {list.name} <span className="text-gray-400 font-normal">({list.items.length} товаров)</span>
              </h3>
              <div className="flex flex-wrap gap-2">
                {list.items.map((item) => (
                  <span key={item.id} className="text-sm bg-gray-100 text-gray-700 px-3 py-1.5 rounded-lg">
                    {item.name}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {favorites.length === 0 && favoriteLists.every((l) => l.items.length === 0) && (
            <div className="bg-white rounded-xl border border-gray-200 flex flex-col items-center py-16 gap-3">
              <div className="text-4xl">♥</div>
              <p className="text-gray-500">Избранного ещё нет</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex">
      <span className="w-44 text-sm text-gray-500 shrink-0">{label}</span>
      <span className="text-sm text-gray-900 font-medium flex items-center gap-1">{value}</span>
    </div>
  )
}
