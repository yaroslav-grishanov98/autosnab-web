'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { SupplierCopilotAssistant } from '@/components/supplier-copilot-assistant'
import { useStore } from '@/lib/store'

export default function SupplierUploadPage() {
  const router = useRouter()
  const role = useStore((state) => state.role)

  useEffect(() => {
    if (role && role !== 'supplier') {
      router.replace('/catalog')
    }
  }, [role, router])

  if (role !== 'supplier') return null

  return (
    <div className="flex min-h-[calc(100vh-7rem)] flex-col gap-4">
      <header>
        <p className="text-sm font-medium text-blue-600">Кабинет поставщика</p>
        <h1 className="text-2xl font-bold text-gray-950">Загрузка товаров</h1>
        <p className="mt-1 text-sm text-gray-600">
          Вставьте строки прайса и попросите помощника загрузить их.
        </p>
      </header>
      <SupplierCopilotAssistant />
    </div>
  )
}
