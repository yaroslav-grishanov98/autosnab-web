type JsonObject = Record<string, unknown>

export type SupplierUploadResult = {
  upload: JsonObject
  normalization: JsonObject
  statusUrl: string
}

function requiredEnvironmentValue(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) {
    throw new Error(`Не задана серверная переменная ${name}.`)
  }
  return value
}

function backendUrl(pathname: string): string {
  const configuredUrl =
    process.env.AUTOSNAB_UPLOAD_BACKEND_URL?.trim() ||
    process.env.AUTOSNAB_BACKEND_URL?.trim() ||
    requiredEnvironmentValue('AUTOSNAB_UPLOAD_BACKEND_URL')
  const baseUrl = configuredUrl.replace(/\/+$/, '')
  return `${baseUrl}${pathname}`
}

async function readJson(response: Response): Promise<JsonObject> {
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('application/json')) {
    const text = (await response.text()).slice(0, 500)
    throw new Error(`Backend вернул ${response.status}: ${text || 'пустой ответ'}`)
  }
  return (await response.json()) as JsonObject
}

async function postBackend(pathname: string, body: JsonObject): Promise<JsonObject> {
  const serviceToken = requiredEnvironmentValue('AUTOSNAB_SERVICE_API_TOKEN')
  const response = await fetch(backendUrl(pathname), {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${serviceToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    cache: 'no-store',
    signal: AbortSignal.timeout(30_000),
  })
  const payload = await readJson(response)
  if (!response.ok) {
    const detail =
      typeof payload.detail === 'string'
        ? payload.detail
        : typeof payload.message === 'string'
          ? payload.message
          : JSON.stringify(payload).slice(0, 500)
    throw new Error(`Backend отклонил загрузку (${response.status}): ${detail}`)
  }
  return payload
}

export async function uploadSupplierPriceText(input: {
  text: string
  sourceFileName?: string
  useAi?: boolean
}): Promise<SupplierUploadResult> {
  const supplierId = requiredEnvironmentValue('COPILOTKIT_SUPPLIER_ID')
  const text = input.text.trim()
  if (!text) {
    throw new Error('Прайс пустой.')
  }

  const upload = await postBackend('/api/v1/suppliers/uploads/text', {
    supplier_id: supplierId,
    source_channel: 'web',
    source_file_name: input.sourceFileName?.trim() || 'copilotkit-chat.txt',
    text,
  })
  const uploadId = upload.id
  if (typeof uploadId !== 'string' || !uploadId) {
    throw new Error('Backend создал загрузку, но не вернул её ID.')
  }

  const normalization = await postBackend(
    `/api/v1/suppliers/uploads/${encodeURIComponent(uploadId)}/normalize`,
    { use_ai: input.useAi ?? true, run_async: true }
  )

  return {
    upload,
    normalization,
    statusUrl: `/api/v1/suppliers/uploads/${uploadId}`,
  }
}
