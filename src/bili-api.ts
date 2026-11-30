import { md5 } from '@noble/hashes/legacy.js'
import { record } from './diagnostics'
import { asRecord, request, RequestFailure } from './transport'

type APIClient = { key: string; secret: string }

const spaceClient: APIClient = {
  key: '1d8b6e7d45233436',
  secret: '560c52ccd288fed045859ed18bffd973',
}
const loginClient: APIClient = {
  key: '783bbb7264451d82',
  secret: '2653583c8873dea268ab9386918b1d65',
}
const spaceBuild = '6720300'
const qrBuild = '9210300'
const mobiApp = 'android'
const textEncoder = new TextEncoder()

export const qrLifetimeMs = 180_000
export const qrPollIntervalMs = 2_000

export type Credential = { accessToken: string; refreshToken?: string; expiresAt?: number }
export type Verification = 'valid' | 'invalid'
export type QRSession = { authCode: string; url: string }
export type PollResult =
  | { state: 'waiting' | 'scanned' | 'expired' }
  | { state: 'authorized'; credential: Credential }

function signParameters(parameters: Record<string, string>, client: APIClient): string {
  const timestamp = Math.floor(Date.now() / 1000)
  const query = new URLSearchParams({ ...parameters, appkey: client.key, ts: String(timestamp) })
  query.sort()
  const encoded = query.toString()
  const digest = md5(textEncoder.encode(encoded + client.secret))
  const signature =
    digest.toHex?.() ?? Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${encoded}&sign=${signature}`
}

function nonEmptyText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

function uid(value: unknown) {
  if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return String(value)
  if (typeof value === 'string' && /^[1-9]\d*$/.test(value)) return value
}

function describeTags(value: unknown) {
  if (Array.isArray(value)) return `array(${value.length})`
  return value === null ? 'null' : typeof value
}

function parseSpace(data: unknown, vmid: string): string | undefined {
  const card = asRecord(asRecord(data)?.card)
  if (!card) {
    record('space.response', { card: false })
    throw new RequestFailure('response')
  }
  const returnedUID = uid(card.mid)
  const groups = [card.space_tag, card.space_tag_bottom]
  record('space.response', {
    card: true,
    uidMatches: returnedUID === undefined ? null : returnedUID === vmid,
    spaceTag: describeTags(groups[0]),
    spaceTagBottom: describeTags(groups[1]),
  })
  if (card.mid != null && returnedUID !== vmid) throw new RequestFailure('response')
  for (const group of groups) {
    if (!Array.isArray(group)) continue
    for (const item of group) {
      const tag = asRecord(item)
      const title = nonEmptyText(tag?.title)
      if (tag?.type === 'location' && title) return title
    }
  }
  if (groups.some((group) => group != null && !Array.isArray(group))) {
    throw new RequestFailure('response')
  }
}

function readCredential(data: unknown): Credential {
  const response = asRecord(data)
  const nested = asRecord(response?.token_info)
  const token = nested ?? response
  const accessToken = nonEmptyText(token?.access_token)
  if (!accessToken) throw new RequestFailure('response')
  const expiresIn = token?.expires_in
  const expiresAt =
    typeof expiresIn === 'number' && Number.isSafeInteger(expiresIn) && expiresIn > 0
      ? Date.now() + expiresIn * 1000
      : undefined
  return { accessToken, refreshToken: nonEmptyText(token?.refresh_token), expiresAt }
}

function qrURL(value: unknown): string {
  if (typeof value === 'string') {
    try {
      const url = new URL(value)
      if (url.origin === 'https://passport.bilibili.com' && !url.username && !url.password)
        return url.href
    } catch {
      // Treat a malformed URL like any other invalid passport response.
    }
  }
  throw new RequestFailure('response')
}

export function createBiliAPI(deviceID: string) {
  const headers = {
    'user-agent': `Mozilla/5.0 BiliDroid/6.72.0 os/android model/XQ-CT72 mobi_app/android build/${spaceBuild} channel/bilih5 innerVer/6720310 osVer/12 network/2`,
    buvid: deviceID,
  }
  const qrHeaders = {
    'user-agent': `Mozilla/5.0 BiliDroid/9.21.0 os/android model/XQ-CT72 mobi_app/android build/${qrBuild} channel/bilih5 innerVer/9210310 osVer/12 network/2`,
    buvid: deviceID,
  }
  const qrParameters = {
    build: qrBuild,
    c_locale: 'zh-Hans_CN',
    channel: 'website',
    local_id: deviceID,
    mobi_app: mobiApp,
    platform: 'android',
    s_locale: 'zh-Hans_CN',
  }

  return {
    async getLocation(vmid: string, accessToken: string, signal?: AbortSignal) {
      const query = signParameters(
        { access_key: accessToken, build: spaceBuild, mobi_app: mobiApp, vmid },
        spaceClient,
      )
      const { code, data } = await request('space', { query, headers, signal })
      if (code !== 0) throw new RequestFailure('api', code)
      return parseSpace(data, vmid)
    },

    async verifyCredential(accessToken: string): Promise<Verification> {
      const query = signParameters({ access_key: accessToken, actionKey: 'appkey' }, loginClient)
      const { code, data } = await request('tokenInfo', { query, headers })
      if (code === -101) return 'invalid'
      if (code !== 0) throw new RequestFailure('api', code)
      if (!uid(asRecord(data)?.mid)) throw new RequestFailure('response')
      return 'valid'
    },

    async createQR(signal: AbortSignal): Promise<QRSession> {
      const body = signParameters(qrParameters, loginClient)
      const { code, data } = await request('qrStart', { body, headers: qrHeaders, signal })
      if (code !== 0) throw new RequestFailure('api', code)
      const payload = asRecord(data)
      const authCode = nonEmptyText(payload?.auth_code)
      if (!authCode) throw new RequestFailure('response')
      return { authCode, url: qrURL(payload?.url) }
    },

    async pollQR(authCode: string, signal: AbortSignal): Promise<PollResult> {
      const body = signParameters({ ...qrParameters, auth_code: authCode }, loginClient)
      const { code, data } = await request('qrPoll', { body, headers: qrHeaders, signal })
      switch (code) {
        case 0:
          return { state: 'authorized', credential: readCredential(data) }
        case 86038:
          return { state: 'expired' }
        case 86039:
          return { state: 'waiting' }
        case 86090:
          return { state: 'scanned' }
        default:
          throw new RequestFailure('api', code)
      }
    },
  }
}

export type BiliAPI = ReturnType<typeof createBiliAPI>
