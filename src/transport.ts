import { GM, GM_xmlhttpRequest, type GmResponseEvent, type GmXmlhttpRequestOption } from '$'
import { record } from './diagnostics'

const sites = {
  space: 'https://app.bilibili.com/x/v2/space',
  tokenInfo: 'https://passport.bilibili.com/x/passport-login/oauth2/info',
  qrStart: 'https://passport.bilibili.com/x/passport-tv-login/qrcode/auth_code',
  qrPoll: 'https://passport.bilibili.com/x/passport-tv-login/qrcode/poll',
} as const

type Endpoint = keyof typeof sites
type RequestOptions = {
  query?: string
  body?: string
  headers?: Record<string, string>
  signal?: AbortSignal
}
type RequestResult = { code: number; data: unknown }
type Failure =
  | 'aborted'
  | 'timeout'
  | 'network'
  | 'http'
  | 'api'
  | 'response'
  | 'rateLimited'
  | 'unsupported'
type HttpResponse = Pick<
  GmResponseEvent<'json'>,
  'status' | 'response' | 'responseText' | 'responseHeaders'
>

const timeoutMs = 10_000
const cooldowns = new Map<string, number>()
const rateLimitCodes = new Set([-352, -412, -799])

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
    return value as Record<string, unknown>
  }
}

export class RequestFailure extends Error {
  constructor(
    readonly kind: Failure,
    readonly code?: number,
  ) {
    super(kind)
  }
}

export function failureMessage(error: unknown): string {
  if (!(error instanceof RequestFailure)) return '脚本执行出错，请查看诊断信息'
  switch (error.kind) {
    case 'timeout':
      return '请求超时，请稍后重试'
    case 'network':
      return '请求失败，请检查网络和脚本管理器的跨域权限'
    case 'http':
      return `请求失败（HTTP ${error.code}）`
    case 'api':
      return `B 站接口返回错误（${error.code}）`
    case 'response':
      return 'B 站接口返回了无法识别的数据'
    case 'rateLimited':
      return '请求暂受 B 站限制，请稍后重试'
    case 'unsupported':
      return '当前脚本管理器缺少跨域请求接口'
    case 'aborted':
      return '操作已取消'
    default: {
      const _exhaustive: never = error.kind
      return _exhaustive
    }
  }
}

function send(
  options: GmXmlhttpRequestOption<'json'>,
  signal?: AbortSignal,
): Promise<HttpResponse> {
  if (signal?.aborted) throw new RequestFailure('aborted')
  const { promise, resolve, reject } = Promise.withResolvers<HttpResponse>()
  let handle: { abort(): void } | undefined

  const cleanup = () => {
    clearTimeout(timer)
    signal?.removeEventListener('abort', cancel)
  }
  const fail = (kind: Failure) => {
    cleanup()
    reject(new RequestFailure(kind))
  }
  const stop = (kind: 'aborted' | 'timeout') => {
    fail(kind)
    handle?.abort()
  }
  const cancel = () => stop('aborted')
  const timer = setTimeout(() => stop('timeout'), timeoutMs)
  signal?.addEventListener('abort', cancel, { once: true })

  const callbacks = {
    onload: (response: HttpResponse) => {
      cleanup()
      resolve(response)
    },
    onerror: () => fail('network'),
    ontimeout: () => fail('timeout'),
    onabort: () => fail('aborted'),
  }
  const request = { ...options, ...callbacks, anonymous: true, timeout: timeoutMs }
  try {
    if (typeof GM_xmlhttpRequest === 'function') {
      handle = GM_xmlhttpRequest(request)
    } else if (typeof GM?.xmlHttpRequest === 'function') {
      const pending = GM.xmlHttpRequest(request)
      handle = pending
      void pending.then(callbacks.onload, callbacks.onerror)
    } else {
      fail('unsupported')
    }
  } catch {
    fail('network')
  }
  return promise
}

function cooldownFor(headers: string): number {
  const retryAfter = /^retry-after:\s*([^\r\n]+)/im.exec(headers)?.[1]?.trim()
  if (!retryAfter) return 60_000
  const delay = /^\d+$/.test(retryAfter)
    ? Number(retryAfter) * 1000
    : Date.parse(retryAfter) - Date.now()
  return Number.isFinite(delay) && delay > 0 ? delay : 60_000
}

function parseJsonRecord(text: string): Record<string, unknown> {
  try {
    const parsed: unknown = JSON.parse(text)
    const record = asRecord(parsed)
    if (record) return record
  } catch {
    // Fall through to the response failure below.
  }
  throw new RequestFailure('response')
}

export async function request(
  endpoint: Endpoint,
  options: RequestOptions = {},
): Promise<RequestResult> {
  const base = new URL(sites[endpoint])
  const started = Date.now()
  let status: number | null = null
  let code: number | null = null
  let outcome: Failure | 'ok' | 'error' = 'ok'

  try {
    const cooldown = cooldowns.get(base.origin)
    if (cooldown && cooldown > started) throw new RequestFailure('rateLimited')
    const response = await send(
      {
        method: options.body === undefined ? 'GET' : 'POST',
        url: options.query ? `${base.href}?${options.query}` : base.href,
        data: options.body,
        headers:
          options.body === undefined
            ? options.headers
            : {
                ...options.headers,
                'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              },
        responseType: 'json',
      },
      options.signal,
    )

    status = response.status
    if (status === 412 || status === 429) {
      cooldowns.set(base.origin, Date.now() + cooldownFor(response.responseHeaders))
      throw new RequestFailure('rateLimited', status)
    }
    if (status === 0) throw new RequestFailure('network')
    if (status < 200 || status >= 300) throw new RequestFailure('http', status)

    const payload =
      asRecord(response.response) ??
      parseJsonRecord(
        typeof response.response === 'string' ? response.response : response.responseText,
      )
    if (typeof payload.code !== 'number') throw new RequestFailure('response')
    code = payload.code
    if (rateLimitCodes.has(code)) {
      cooldowns.set(base.origin, Date.now() + cooldownFor(response.responseHeaders))
      throw new RequestFailure('rateLimited', code)
    }
    return { code, data: payload.data }
  } catch (error) {
    outcome = error instanceof RequestFailure ? error.kind : 'error'
    throw error
  } finally {
    record('request', { endpoint, status, code, outcome, durationMs: Date.now() - started })
  }
}
