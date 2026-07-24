import {
  CopilotRuntime,
  copilotRuntimeNextJSAppRouterEndpoint,
} from '@copilotkit/runtime'
import { BuiltInAgent, defineTool } from '@copilotkit/runtime/v2'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { uploadSupplierPriceText } from '@/lib/copilotkit/supplier-upload'

export const runtime = 'nodejs'

const uploadSupplierPrice = defineTool({
  name: 'uploadSupplierPrice',
  description:
    'Загрузить текстовый прайс текущего поставщика в АвтоСнаб и запустить фоновую нормализацию. Вызывай только после явной просьбы пользователя загрузить или обновить товары.',
  parameters: z.object({
    text: z
      .string()
      .min(1)
      .max(200_000)
      .describe('Строки прайса с названиями товаров, единицами измерения и ценами.'),
    sourceFileName: z
      .string()
      .max(255)
      .optional()
      .describe('Необязательное понятное имя загрузки.'),
    useAi: z
      .boolean()
      .default(true)
      .describe('Использовать AI для неоднозначных строк прайса.'),
  }),
  execute: async ({ text, sourceFileName, useAi }) => {
    const result = await uploadSupplierPriceText({ text, sourceFileName, useAi })
    return {
      ok: true,
      uploadId: result.upload.id,
      status: result.upload.status,
      normalization: result.normalization,
      statusUrl: result.statusUrl,
      message:
        'Прайс принят. Товар появится в catalog API после обработки; синхронизация Qdrant выполняется отдельно и не блокирует каталог.',
    }
  },
})

function createRuntime() {
  const apiKey = process.env.OPENAI_API_KEY?.trim() || process.env.Open_AI_API_KEY?.trim()
  const agent = new BuiltInAgent({
    model: 'openai:gpt-4o-mini',
    apiKey,
    maxSteps: 3,
    prompt: [
      'Ты помощник АвтоСнаб по загрузке товаров поставщика.',
      'Отвечай кратко и по-русски.',
      'Если пользователь просто спрашивает о формате, объясни и не запускай загрузку.',
      'Если пользователь явно просит загрузить или обновить товары и передал строки прайса, вызови uploadSupplierPrice.',
      'Не проси supplier_id: поставщик определяется серверной конфигурацией.',
      'После вызова сообщи uploadId и объясни, что обработка идёт в фоне.',
    ].join(' '),
    tools: [uploadSupplierPrice],
  })
  return new CopilotRuntime({ agents: { default: agent } })
}

export async function POST(request: NextRequest) {
  const { handleRequest } = copilotRuntimeNextJSAppRouterEndpoint({
    runtime: createRuntime(),
    endpoint: '/api/copilotkit',
  })
  return handleRequest(request)
}
