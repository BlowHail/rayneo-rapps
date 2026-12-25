import { http, type HttpTransferTask } from 'rapp'

export const DEFAULT_IDENTIFY_ENDPOINT = 'https://bird.blowhail.com/api/identify'

export interface BirdDetection {
  species: string
  scientific_name: string
  confidence: number
  start_s: number
  end_s: number
}

export interface BarkStatus {
  pushed: boolean
  status?: number
  attempt?: number
}

export interface IdentifySuccessResponse {
  success: true
  file?: string
  bytes?: number
  count: number
  summary: string
  detections: BirdDetection[]
  bark?: BarkStatus
}

export interface IdentifyErrorResponse {
  success: false
  error: string
}

export interface UploadBirdAudioOptions {
  token: string
  push: boolean
  onProgress?: (percent: number) => void
  onTaskCreated?: (task: HttpTransferTask) => void
}

/**
 * 构建带查询参数的识别接口 URL。
 * 后端 api.py 的 token 和 push 为 URL query 参数，而非表单字段。
 */
export function buildIdentifyUrl(token: string, push: boolean): string {
  const trimmedToken = token.trim()
  const pushFlag = push ? '1' : '0'
  const query = `token=${encodeURIComponent(trimmedToken)}&push=${pushFlag}`
  return `${DEFAULT_IDENTIFY_ENDPOINT}?${query}`
}

function parseJsonSafe(raw: string | undefined): Record<string, unknown> | null {
  if (!raw) return null
  try {
    const parsed: unknown = JSON.parse(raw)
    if (parsed && typeof parsed === 'object') {
      return parsed as Record<string, unknown>
    }
    return null
  } catch {
    return null
  }
}

function formatHttpError(statusCode: number, serverError?: string): string {
  const suffix = serverError ? `（${serverError}）` : ''
  if (statusCode === 401) {
    return `Token 鉴权失败，请在手机端检查 API Token${suffix}`
  }
  if (statusCode === 400) {
    return `音频无效或为空，请重新录制${suffix}`
  }
  if (statusCode === 413) {
    return `音频超过 64MB 上限${suffix}`
  }
  if (statusCode >= 500) {
    return `识别服务异常 (HTTP ${statusCode})${suffix}`
  }
  return `请求失败 (HTTP ${statusCode})${suffix}`
}

export async function uploadBirdAudio(
  sandboxFilePath: string,
  options: UploadBirdAudioOptions,
): Promise<IdentifySuccessResponse> {
  const url = buildIdentifyUrl(options.token, options.push)
  const task = http.uploadFile({
    url,
    path: sandboxFilePath,
    name: 'file',
  })

  options.onTaskCreated?.(task)

  const offProgress = task.onProgress((progress) => {
    if (!options.onProgress) return
    const total = progress.total ?? 0
    const sent = progress.sent ?? 0
    if (total > 0) {
      const pct = Math.max(0, Math.min(100, Math.round((sent / total) * 100)))
      options.onProgress(pct)
    }
  })

  try {
    const result = await task.done
    const parsed = parseJsonSafe(result.body)

    if (result.statusCode < 200 || result.statusCode >= 300) {
      const serverErr = typeof parsed?.error === 'string' ? parsed.error : undefined
      throw new Error(formatHttpError(result.statusCode, serverErr))
    }

    if (!parsed) {
      throw new Error('服务端返回了非 JSON 响应')
    }

    if (parsed.success === false) {
      const serverErr = typeof parsed.error === 'string' ? parsed.error : '未知错误'
      throw new Error(`识别失败：${serverErr}`)
    }

    const rawDetections = Array.isArray(parsed.detections) ? parsed.detections : []
    const detections: BirdDetection[] = rawDetections
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        species: typeof item.species === 'string' ? item.species : '未知物种',
        scientific_name: typeof item.scientific_name === 'string' ? item.scientific_name : '',
        confidence: typeof item.confidence === 'number' ? item.confidence : 0,
        start_s: typeof item.start_s === 'number' ? item.start_s : 0,
        end_s: typeof item.end_s === 'number' ? item.end_s : 0,
      }))

    const rawBark = parsed.bark && typeof parsed.bark === 'object'
      ? (parsed.bark as Record<string, unknown>)
      : undefined

    const bark: BarkStatus | undefined = rawBark
      ? {
          pushed: Boolean(rawBark.pushed),
          status: typeof rawBark.status === 'number' ? rawBark.status : undefined,
          attempt: typeof rawBark.attempt === 'number' ? rawBark.attempt : undefined,
        }
      : undefined

    return {
      success: true,
      file: typeof parsed.file === 'string' ? parsed.file : undefined,
      bytes: typeof parsed.bytes === 'number' ? parsed.bytes : undefined,
      count: typeof parsed.count === 'number' ? parsed.count : detections.length,
      summary: typeof parsed.summary === 'string' ? parsed.summary : '',
      detections,
      bark,
    }
  } finally {
    offProgress()
  }
}
