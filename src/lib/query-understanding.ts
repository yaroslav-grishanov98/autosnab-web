export type QueryUnderstanding = {
  query: string
  intent?: string
  categoryHint?: string
  usedModel: boolean
  model?: string
}

type GroqChatResponse = {
  choices?: Array<{
    message?: {
      content?: string
    }
  }>
}

const cleanQuery = (value: string) =>
  value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}\s,-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()

const extractJson = (value: string) => {
  const start = value.indexOf('{')
  const end = value.lastIndexOf('}')

  if (start === -1 || end === -1 || end <= start) return null

  try {
    return JSON.parse(value.slice(start, end + 1)) as {
      query?: unknown
      intent?: unknown
      categoryHint?: unknown
    }
  } catch {
    return null
  }
}

export async function understandSearchQuery(rawQuery: string): Promise<QueryUnderstanding> {
  const fallbackQuery = cleanQuery(rawQuery)
  const apiKey = process.env.GROQ_API_KEY
  const model = process.env.GROQ_QUERY_MODEL ?? 'llama-3.3-70b-versatile'

  if (!apiKey || !fallbackQuery) {
    return {
      query: fallbackQuery,
      usedModel: false,
    }
  }

  try {
    const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: 'json_object' },
        messages: [
          {
            role: 'system',
            content:
              'Ты слой query understanding для поиска товаров общепита. Верни JSON без пояснений: {"query":"короткий поисковый запрос на русском","intent":"product_search|category_search|ingredient_search|unknown","categoryHint":"категория или пустая строка"}. Не добавляй товары, которых пользователь не просил.',
          },
          {
            role: 'user',
            content: rawQuery,
          },
        ],
      }),
    })

    if (!response.ok) {
      return {
        query: fallbackQuery,
        usedModel: false,
        model,
      }
    }

    const data = (await response.json()) as GroqChatResponse
    const content = data.choices?.[0]?.message?.content ?? ''
    const parsed = extractJson(content)
    const query = typeof parsed?.query === 'string' ? cleanQuery(parsed.query) : fallbackQuery

    return {
      query: query || fallbackQuery,
      intent: typeof parsed?.intent === 'string' ? parsed.intent : undefined,
      categoryHint: typeof parsed?.categoryHint === 'string' ? cleanQuery(parsed.categoryHint) : undefined,
      usedModel: true,
      model,
    }
  } catch {
    return {
      query: fallbackQuery,
      usedModel: false,
      model,
    }
  }
}
