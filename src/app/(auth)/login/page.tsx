'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useStore } from '@/lib/store'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'

export default function LoginPage() {
  const router = useRouter()
  const login = useStore((s) => s.login)

  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) {
        setError(data.error || 'Ошибка входа')
        return
      }
      login(data.user)
      router.push(data.user.role === 'supplier' ? '/supplier-upload' : '/catalog')
    } catch {
      setError('Ошибка сети')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-white rounded-2xl shadow-xl p-10 w-full max-w-md">
      <div className="mb-8 text-center">
        <div className="text-2xl font-bold text-blue-600 mb-1">АвтоСнаб</div>
        <h1 className="text-xl font-semibold text-gray-800">Вход в систему</h1>
        <p className="text-sm text-gray-500 mt-1">Система закупок для заведений</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Email</label>
          <Input
            type="email"
            placeholder="you@example.com"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
            required
            autoFocus
          />
        </div>
        <div>
          <label className="text-sm font-medium text-gray-700 block mb-1">Пароль</label>
          <Input
            type="password"
            placeholder="••••••••"
            value={form.password}
            onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
            required
          />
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
          {loading ? 'Входим...' : 'Войти'}
        </Button>
      </form>

      <p className="text-sm text-center text-gray-500 mt-6">
        Нет аккаунта?{' '}
        <Link href="/register" className="text-blue-600 hover:underline font-medium">
          Зарегистрироваться
        </Link>
      </p>
    </div>
  )
}
