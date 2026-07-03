'use client'

import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Role, FavoriteItem, FavoriteList, Order, Product } from './mock-data'
import { MOCK_FAVORITE_LISTS, MOCK_ORDERS } from './mock-data'

export interface AuthUser {
  id: string
  email: string
  name: string
  role: Role
  telegram_id: string | null
  restaurant_name: string
  created_at: string
}

interface AppStore {
  user: AuthUser | null
  role: Role | null
  restaurantName: string
  favorites: FavoriteItem[]
  favoriteLists: FavoriteList[]
  cartItems: FavoriteItem[]
  orders: Order[]

  // Авторизация
  login: (user: AuthUser) => void
  logout: () => void
  updateUser: (fields: Partial<Pick<AuthUser, 'name' | 'role' | 'restaurant_name'>>) => void

  setRole: (role: Role) => void
  setRestaurantName: (name: string) => void

  // Избранное
  addToFavorites: (product: Product) => void
  removeFromFavorites: (id: string) => void
  addToFavoriteList: (product: Product, listId: string) => void
  removeFromFavoriteList: (productId: string, listId: string) => void
  createFavoriteList: (name: string) => string
  deleteFavoriteList: (listId: string) => void

  // Корзина (заказ)
  addToCart: (product: Product, quantity?: number, comment?: string) => void
  removeFromCart: (id: string) => void
  updateCartQuantity: (id: string, quantity: number) => void
  updateCartComment: (id: string, comment: string) => void
  clearCart: () => void
  submitOrder: () => void
}

export const useStore = create<AppStore>()(
  persist(
    (set, get) => ({
      user: null,
      role: null,
      restaurantName: 'Кафе Центральное',
      favorites: [],
      favoriteLists: MOCK_FAVORITE_LISTS,
      cartItems: [],
      orders: MOCK_ORDERS,

      login: (user) => set({ user, role: user.role, restaurantName: user.restaurant_name || 'Кафе Центральное' }),
      logout: () => set({ user: null, role: null, cartItems: [], favorites: [], favoriteLists: MOCK_FAVORITE_LISTS }),
      updateUser: (fields) => {
        const { user } = get()
        if (!user) return
        const updated = { ...user, ...fields }
        set({
          user: updated,
          role: fields.role ?? user.role,
          restaurantName: fields.restaurant_name ?? get().restaurantName,
        })
      },

      setRole: (role) => set({ role }),
      setRestaurantName: (name) => set({ restaurantName: name }),

      addToFavorites: (product) => {
        const { favorites } = get()
        if (favorites.find((f) => f.id === product.id)) return
        set({ favorites: [...favorites, { ...product, quantity: 0, comment: '' }] })
      },

      removeFromFavorites: (id) =>
        set((s) => ({ favorites: s.favorites.filter((f) => f.id !== id) })),

      addToFavoriteList: (product, listId) => {
        const { favoriteLists } = get()
        set({
          favoriteLists: favoriteLists.map((list) => {
            if (list.id !== listId) return list
            if (list.items.find((i) => i.id === product.id)) return list
            return { ...list, items: [...list.items, { ...product, quantity: 0, comment: '' }] }
          }),
        })
      },

      removeFromFavoriteList: (productId, listId) => {
        const { favoriteLists } = get()
        set({
          favoriteLists: favoriteLists.map((list) =>
            list.id === listId
              ? { ...list, items: list.items.filter((i) => i.id !== productId) }
              : list
          ),
        })
      },

      createFavoriteList: (name) => {
        const newList: FavoriteList = { id: `list-${Date.now()}`, name, items: [] }
        set((s) => ({ favoriteLists: [...s.favoriteLists, newList] }))
        return newList.id
      },

      deleteFavoriteList: (listId) =>
        set((s) => ({ favoriteLists: s.favoriteLists.filter((l) => l.id !== listId) })),

      addToCart: (product, quantity = 1, comment = '') => {
        const { cartItems } = get()
        const existing = cartItems.find((c) => c.id === product.id)
        if (existing) {
          set({
            cartItems: cartItems.map((c) =>
              c.id === product.id ? { ...c, quantity: c.quantity + quantity } : c
            ),
          })
        } else {
          set({ cartItems: [...cartItems, { ...product, quantity, comment }] })
        }
      },

      removeFromCart: (id) =>
        set((s) => ({ cartItems: s.cartItems.filter((c) => c.id !== id) })),

      updateCartQuantity: (id, quantity) =>
        set((s) => ({
          cartItems: s.cartItems.map((c) => (c.id === id ? { ...c, quantity } : c)),
        })),

      updateCartComment: (id, comment) =>
        set((s) => ({
          cartItems: s.cartItems.map((c) => (c.id === id ? { ...c, comment } : c)),
        })),

      clearCart: () => set({ cartItems: [] }),

      submitOrder: () => {
        const { cartItems, role, orders } = get()
        const items = cartItems
          .filter((c) => c.quantity > 0)
          .map((c) => ({
            productId: c.id,
            name: c.name,
            supplier: c.supplier,
            unit: c.unit,
            quantity: c.quantity,
            price: c.price,
            status: 'pending' as const,
            comment: c.comment || undefined,
          }))

        if (!items.length) return

        const newOrder = {
          id: String(Date.now()),
          number: `ЗК-2024-${String(orders.length + 1).padStart(3, '0')}`,
          date: new Date().toISOString().split('T')[0],
          role: role || 'kitchen',
          items,
        }

        set({ orders: [newOrder, ...orders], cartItems: [] })
      },
    }),
    { name: 'autosnab-store' }
  )
)
