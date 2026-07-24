'use client'

import { CopilotChat } from '@copilotkit/react-core/v2'

export function SupplierCopilotAssistant() {
  return (
    <section className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
      <CopilotChat
        agentId="default"
        className="h-full min-h-[620px]"
        labels={{
          modalHeaderTitle: 'Загрузка товаров',
          welcomeMessageText:
            'Пришлите строки прайса и попросите загрузить их. Например: «Загрузи товары: Молоко 1 л — 95 ₽».',
          chatInputPlaceholder: 'Вставьте прайс или задайте вопрос…',
          chatDisclaimerText:
            'Проверяйте названия, цены и единицы измерения перед загрузкой.',
        }}
      />
    </section>
  )
}
