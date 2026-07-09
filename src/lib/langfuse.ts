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

function getLangfuseConfig() {
  const publicKey = process.env.LANGFUSE_PUBLIC_KEY
  const secretKey = process.env.LANGFUSE_SECRET_KEY
  const baseUrl = trimTrailingSlash(process.env.LANGFUSE_BASE_URL ?? 'https://cloud.langfuse.com')

  if (!publicKey || !secretKey) {
    return null
  }

  return { publicKey, secretKey, baseUrl }
}

function buildLangfuseUrl(baseUrl: string) {
  return baseUrl.endsWith('/api/public')
    ? `${baseUrl}/ingestion`
    : `${baseUrl}/api/public/ingestion`
}

export async function captureSearchTrace(input: SearchTraceInput) {
  const config = getLangfuseConfig()
  if (!config || !input.query.trim()) {
    return { enabled: false }
  }

  const traceId = crypto.randomUUID()
  const timestamp = new Date().toISOString()
  const auth = Buffer.from(`${config.publicKey}:${config.secretKey}`).toString('base64')

  const response = await fetch(buildLangfuseUrl(config.baseUrl), {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      batch: [
        {
          id: crypto.randomUUID(),
          timestamp,
          type: 'trace-create',
          body: {
            id: traceId,
            name: 'catalog-search',
            userId: input.user?.id,
            sessionId: input.user?.restaurantName,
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
              ...input.metadata,
            },
            tags: ['autosnab', 'catalog-search', input.source],
          },
        },
      ],
      metadata: {
        sdkIntegration: 'autosnab-next-route',
        sdkName: 'manual-langfuse-ingestion',
      },
    }),
  })

  if (!response.ok) {
    const message = await response.text().catch(() => '')
    throw new Error(`Langfuse ingestion failed: ${response.status} ${message}`)
  }

  return { enabled: true, traceId }
}
