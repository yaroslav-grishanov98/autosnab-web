import { getDemoVisionQuery } from '@/lib/demo-vision-search'

export const runtime = 'nodejs'

const MAX_IMAGE_SIZE = 8 * 1024 * 1024

function extractOutputText(data: unknown) {
  if (
    typeof data === 'object' &&
    data !== null &&
    'output_text' in data &&
    typeof data.output_text === 'string'
  ) {
    return data.output_text
  }

  const output = (data as { output?: Array<{ content?: Array<{ text?: string }> }> }).output
  const text = output
    ?.flatMap((item) => item.content ?? [])
    .map((content) => content.text)
    .filter(Boolean)
    .join('\n')

  return text ?? ''
}

function cleanQuery(value: string) {
  return value
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}\s,-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function demoResponse(image: File, buffer: Buffer, fallbackReason?: string) {
  const demo = getDemoVisionQuery(image.name)

  if (!demo.query) {
    return Response.json(
      {
        error:
          'Demo photo search can only use filename hints. Set OPENAI_API_KEY for real image recognition.',
        suggestions: [],
        rawText: '',
        mode: demo.mode,
        fallbackReason,
      },
      { status: 422 }
    )
  }

  return Response.json({
    query: demo.query,
    suggestions: demo.suggestions,
    rawText: demo.query,
    mode: demo.mode,
    fallbackReason,
  })
}

export async function POST(request: Request) {
  const formData = await request.formData()
  const image = formData.get('image')

  if (!(image instanceof File)) {
    return Response.json({ error: 'Загрузите изображение товара или блюда.' }, { status: 400 })
  }

  if (!image.type.startsWith('image/')) {
    return Response.json({ error: 'Файл должен быть изображением.' }, { status: 400 })
  }

  if (image.size > MAX_IMAGE_SIZE) {
    return Response.json({ error: 'Изображение слишком большое. Максимум 8 МБ.' }, { status: 400 })
  }

  const buffer = Buffer.from(await image.arrayBuffer())
  const apiKey = process.env.OPENAI_API_KEY ?? process.env.Open_AI_API_KEY
  const demoEnabled = process.env.DEMO_VISION_SEARCH !== '0'

  if (!apiKey && demoEnabled) {
    return demoResponse(image, buffer)
  }

  if (!apiKey) {
    return Response.json(
      { error: 'Фото-поиск еще не подключен на сервере: не задан OPENAI_API_KEY.' },
      { status: 503 }
    )
  }

  const base64Image = buffer.toString('base64')
  const imageUrl = `data:${image.type};base64,${base64Image}`
  const model = process.env.OPENAI_VISION_MODEL ?? 'gpt-4o-mini'

  const response = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      input: [
        {
          role: 'user',
          content: [
            {
              type: 'input_text',
              text:
                'Определи, что на фото: товар, упаковка или блюдо. Верни только короткий поисковый запрос на русском для каталога поставок общепита. Если это блюдо, перечисли 3-7 основных ингредиентов через запятую. Без пояснений.',
            },
            {
              type: 'input_image',
              image_url: imageUrl,
            },
          ],
        },
      ],
    }),
  })

  if (!response.ok) {
    const message = await response.text()

    if (demoEnabled) {
      return demoResponse(image, buffer, message)
    }

    return Response.json(
      { error: 'Не удалось распознать фото.', details: message },
      { status: response.status }
    )
  }

  const data = await response.json()
  const rawText = extractOutputText(data)
  const query = cleanQuery(rawText)

  if (!query) {
    if (demoEnabled) {
      return demoResponse(image, buffer, 'empty vision response')
    }

    return Response.json(
      { error: 'Не удалось получить поисковый запрос по фото.' },
      { status: 422 }
    )
  }

  return Response.json({ query, rawText, mode: 'vision-api' })
}
