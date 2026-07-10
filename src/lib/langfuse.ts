import { LangfuseSpanProcessor } from '@langfuse/otel'
import { propagateAttributes, startActiveObservation } from '@langfuse/tracing'
import { NodeSDK } from '@opentelemetry/sdk-node'

type SearchTraceInput = {
  source: 'text' | 'voice' | 'image' | 'image-suggestion'
  query: string
  normalizedQuery?: string
  resultCount?: number
  topResults?: Array<{
    id: string
    name: string
    price?: number
    category?: string
    score?: number
  }>
  filters?: Record<string, unknown>
  user?: {
    id?: string
    role?: string
    restaurantName?: string
  }
  metadata?: Record<string, unknown>
}

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '')

declare global {
  var autosnabLangfuseSdk: NodeSDK | undefined
}

function getLangfuseConfig() {
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY
  const secretKey = process.env.LANGFUSE_SECRET_KEY
  const baseUrl = trimTrailingSlash(process.env.LANGFUSE_BASE_URL ?? 'https://cloud.langfuse.com')

  if (!publicKey || !secretKey) {
    return null
  }

  return { publicKey, secretKey, baseUrl }
}

function getLangfuseSdk(config: NonNullable<ReturnType<typeof getLangfuseConfig>>) {
  if (!globalThis.autosnabLangfuseSdk) {
    globalThis.autosnabLangfuseSdk = new NodeSDK({
      spanProcessors: [
        new LangfuseSpanProcessor({
          publicKey: config.publicKey,
          secretKey: config.secretKey,
          baseUrl: config.baseUrl,
          environment: process.env.LANGFUSE_TRACING_ENVIRONMENT ?? 'default',
          exportMode: 'immediate',
        }),
      ],
    })

    globalThis.autosnabLangfuseSdk.start()
  }

  return globalThis.autosnabLangfuseSdk
}

export async function captureSearchTrace(input: SearchTraceInput) {
  const config = getLangfuseConfig()
  if (!config || !input.query.trim()) {
    return { enabled: false }
  }

  getLangfuseSdk(config)

  const result = await startActiveObservation('catalog-search', async (span) => {
    await propagateAttributes(
      {
        userId: input.user?.id,
        sessionId: input.user?.restaurantName,
        tags: ['autosnab', 'catalog-search', input.source],
        traceName: 'catalog-search',
        metadata: {
          source: input.source,
          userRole: input.user?.role ?? '',
          restaurantName: input.user?.restaurantName ?? '',
        },
      },
      async () => {
        span.update({
          input: input.query,
          output: {
            resultCount: input.resultCount ?? 0,
            topResults: input.topResults ?? [],
          },
          metadata: {
            source: input.source,
            normalizedQuery: input.normalizedQuery,
            filters: input.filters,
            userRole: input.user?.role,
            restaurantName: input.user?.restaurantName,
            searchStack: 'lexical-taxonomy-vector-rrf',
            ...input.metadata,
          },
        })
      }
    )

    return { traceId: span.traceId, spanId: span.id }
  })

  return { enabled: true, ...result }
}
