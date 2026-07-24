'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useStore } from '@/lib/store'

export default function RootPage() {
  const router = useRouter()
  const user = useStore((s) => s.user)

  useEffect(() => {
    if (user) {
      router.replace(user.role === 'supplier' ? '/supplier-upload' : '/catalog')
    } else {
      router.replace('/login')
    }
  }, [user, router])

  return null
}
