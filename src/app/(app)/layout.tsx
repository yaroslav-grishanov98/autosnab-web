'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useEffect } from 'react'
import { useStore } from '@/lib/store'
import { ROLES } from '@/lib/mock-data'
import { cn } from '@/lib/utils'

const ESTABLISHMENT_NAV = [
  { href: '/order', label: 'Заказ', icon: '📋' },
  { href: '/catalog', label: 'Каталог', icon: '🔍' },
  { href: '/favorites', label: 'Избранное', icon: '♥' },
  { href: '/history', label: 'История', icon: '🕒' },
]

const SUPPLIER_NAV = [
  { href: '/supplier-upload', label: 'Загрузка товаров', icon: '📦' },
]

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const user = useStore((s) => s.user)
  const role = useStore((s) => s.role)
  const logout = useStore((s) => s.logout)
  const cartItems = useStore((s) => s.cartItems)
  const roleLabel = ROLES.find((r) => r.id === role)?.label ?? 'Гость'
  const cartCount = cartItems.length
  const navigation = role === 'supplier' ? SUPPLIER_NAV : ESTABLISHMENT_NAV

  useEffect(() => {
    if (!user) {
      router.replace('/login')
    }
  }, [user, router])

  if (!user) return null

  const handleLogout = () => {
    logout()
    router.push('/login')
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-200 px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <span className="text-lg font-bold text-blue-600">АвтоСнаб</span>
          <nav className="flex items-center gap-1">
            {navigation.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={cn(
                  'relative flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium transition-colors',
                  pathname === n.href
                    ? 'bg-blue-50 text-blue-700'
                    : 'text-gray-600 hover:bg-gray-100'
                )}
              >
                <span>{n.icon}</span>
                {n.label}
                {n.href === '/order' && cartCount > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-blue-600 text-white text-[10px] font-bold flex items-center justify-center">
                    {cartCount}
                  </span>
                )}
              </Link>
            ))}
          </nav>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/profile"
            className={cn(
              'flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors',
              pathname === '/profile'
                ? 'bg-blue-50 text-blue-700'
                : 'text-gray-600 hover:bg-gray-100'
            )}
          >
            🗂️ Мой кабинет
          </Link>
          <div className="text-right border-l border-gray-200 pl-3">
            <p className="text-sm font-medium text-gray-800">{user.name}</p>
            <p className="text-xs text-gray-500">{roleLabel}</p>
          </div>
          <button
            onClick={handleLogout}
            className="text-xs text-gray-400 hover:text-gray-700 border border-gray-200 rounded-lg px-3 py-1.5 hover:bg-gray-50 transition-colors"
          >
            Выйти
          </button>
        </div>
      </header>

      <main className="flex-1 p-6 max-w-7xl mx-auto w-full">
        {children}
      </main>
    </div>
  )
}
