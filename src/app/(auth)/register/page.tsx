'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useStore } from '@/lib/store'
import { ROLES } from '@/lib/mock-data'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import type { Role } from '@/lib/mock-data'

const ROLE_ICONS: Record<Role, string> = {
  kitchen: '🍳',
  bar: '🍸',
  hall: '🪑',
  admin: '👤',
  supplier: '📦',
}

export default function RegisterPage() {
  const router = useRouter()
  const login = useStore((s) => s.login)

  const [form, setForm] = useState({ email: '', password: '', name: '', role: '' as Role | '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!form.role) {
      setError('Выберите подразделение')
      return
    }
    if (!/^[а-яёА-ЯЁ\s\-]+$/.test(form.name.trim())) {
      setError('ФИО должно быть на русском языке')
      return
    }
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Ошибка регистрации')
        return
      }
      login(data.user)
      router.push(form.role === 'supplier' ? '/supplier-upload' : '/catalog')
    } catch {
      setError('Ошибка сети')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl shadow-xl p-10 w-full max-w-md">
      <div className="mb-7 text-center">
        <div className="text-2xl font-bold text-blue-600 mb-1">АвтоСнаб</div>
        <h1 className="text-xl font-semibold text-gray-800">Регистрация</h1>
        <p className="text-sm text-gray-500 mt-1">Создайте аккаунт для закупок</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">ФИО</label>
          <Input
            placeholder="Иванов Иван Иванович"
            value={form.name}
            onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            required
            autoFocus
          />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Email</label>
          <Input
            type="email"
            placeholder="you@example.com"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            required
          />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Пароль</label>
          <Input
            type="password"
            placeholder="Минимум 6 символов"
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            minLength={6}
            required
          />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-2">Подразделение</label>
          <div className="grid grid-cols-2 gap-2">
            {ROLES.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setForm((f) => ({ ...f, role: r.id }))}
                className={`flex items-center gap-2 px-4 py-3 rounded-xl border-2 text-sm font-medium transition-all ${
                  form.role === r.id
                    ? 'border-blue-500 bg-blue-50 text-blue-700'
                    : 'border-gray-200 text-gray-600 hover:border-blue-300 hover:bg-blue-50'
                }`}
              >
                <span>{ROLE_ICONS[r.id]}</span>
                {r.label}
              </button>
            ))}
          </div>
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}

        <Button
          type="submit"
          className="w-full bg-blue-600 hover:bg-blue-700 text-white"
          disabled={loading}
        >
          {loading ? 'Регистрируем...' : 'Зарегистрироваться'}
        </Button>
      </form>

      <p className="text-sm text-center text-gray-500 mt-5">
        Уже есть аккаунт?{' '}
        <Link href="/login" className="text-blue-600 hover:underline font-medium">
          Войти
        </Link>
      </p>
    </div>
  )
}
