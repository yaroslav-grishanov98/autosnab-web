export type RrfSource = {
  name: string
  items: string[]
  weight?: number
}

export type RrfScore = {
  id: string
  score: number
  sources: string[]
}

const DEFAULT_RRF_K = 60

export function reciprocalRankFusion(sources: RrfSource[], k = DEFAULT_RRF_K): RrfScore[] {
  const scores = new Map<string, RrfScore>()

  for (const source of sources) {
    source.items.forEach((id, index) => {
      const rank = index + 1
      const existing = scores.get(id) ?? { id, score: 0, sources: [] }
      const weight = source.weight ?? 1

      existing.score += weight / (k + rank)

      if (!existing.sources.includes(source.name)) {
        existing.sources.push(source.name)
      }

      scores.set(id, existing)
    })
  }

  return Array.from(scores.values()).sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
