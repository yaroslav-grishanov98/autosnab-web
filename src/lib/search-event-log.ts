import fs from 'node:fs/promises'
import path from 'node:path'

type SearchEventLogInput = {
  source: string
  query: string
  normalizedQuery?: string
  resultCount?: number
  topResults?: unknown[]
  filters?: Record<string, unknown>
  metadata?: Record<string, unknown>
  user?: Record<string, unknown>
}

function getLogPath() {
  const configuredPath = process.env.SEARCH_EVENTS_LOG_PATH?.trim()

  if (configuredPath) {
    return path.isAbsolute(configuredPath)
      ? configuredPath
      : path.resolve(/* turbopackIgnore: true */ process.cwd(), configuredPath)
  }

  return path.join(/* turbopackIgnore: true */ process.cwd(), 'logs', 'search-events.jsonl')
}

export async function appendSearchEventLog(input: SearchEventLogInput) {
  const logPath = getLogPath()
  const event = {
    timestamp: new Date().toISOString(),
    source: input.source,
    query: input.query,
    normalizedQuery: input.normalizedQuery,
    resultCount: input.resultCount ?? 0,
    topResults: input.topResults ?? [],
    filters: input.filters ?? {},
    metadata: input.metadata ?? {},
    user: input.user ?? {},
  }

  await fs.mkdir(path.dirname(logPath), { recursive: true })
  await fs.appendFile(
    /* turbopackIgnore: true */ logPath,
    `${JSON.stringify(event)}\n`,
    'utf8'
  )

  return { path: logPath }
}
