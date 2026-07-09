import { captureSearchTrace } from '@/lib/langfuse'
import { appendSearchEventLog } from '@/lib/search-event-log'

export const runtime = 'nodejs'

type SearchEventPayload = {
  source?: 'text' | 'voice' | 'image' | 'image-suggestion'
  query?: string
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
  metadata?: Record<string, unknown>
  user?: {
    id?: string
    role?: string
    restaurantName?: string
  }
}

type SearchSource = NonNullable<SearchEventPayload['source']>

const SOURCES = new Set<SearchSource>(['text', 'voice', 'image', 'image-suggestion'])

export async function POST(request: Request) {
  let payload: SearchEventPayload

  try {
    payload = await request.json()
  } catch {
    return Response.json({ error: 'Некорректный JSON.' }, { status: 400 })
  }

  const query = typeof payload.query === 'string' ? payload.query.trim() : ''
  const source: SearchSource =
    payload.source && SOURCES.has(payload.source) ? payload.source : 'text'

  if (!query) {
    return Response.json({ skipped: true })
  }

  let localLog: Awaited<ReturnType<typeof appendSearchEventLog>> | null = null

  try {
    localLog = await appendSearchEventLog({
      source,
      query,
      normalizedQuery: payload.normalizedQuery,
      resultCount: payload.resultCount,
      topResults: payload.topResults,
      filters: payload.filters,
      metadata: payload.metadata,
      user: payload.user,
    })
  } catch (error) {
    console.error('[search-events] local log failed', error)
  }

  try {
    const result = await captureSearchTrace({
      source,
      query,
      normalizedQuery: payload.normalizedQuery,
      resultCount: payload.resultCount,
      topResults: payload.topResults,
      filters: payload.filters,
      metadata: payload.metadata,
      user: payload.user,
    })

    return Response.json({ ok: true, localLog: Boolean(localLog), ...result })
  } catch (error) {
    console.error('[langfuse] search trace failed', error)
    return Response.json({ ok: false, localLog: Boolean(localLog) }, { status: 202 })
  }
}
