import { GM_getValue, GM_setValue } from '$'
import type { Credential } from './bili-api'
import { asRecord } from './transport'

const credentialKey = 'biliReveal.credential'
const deviceKey = 'biliReveal.deviceId'

export function loadCredential(): Credential | undefined {
  const saved = asRecord(GM_getValue<unknown>(credentialKey))
  const accessToken = typeof saved?.accessToken === 'string' ? saved.accessToken.trim() : ''
  if (accessToken) {
    const refreshToken =
      typeof saved?.refreshToken === 'string' ? saved.refreshToken.trim() : undefined
    return {
      accessToken,
      refreshToken: refreshToken || undefined,
      expiresAt:
        typeof saved?.expiresAt === 'number' && Number.isFinite(saved.expiresAt)
          ? saved.expiresAt
          : undefined,
    }
  }

  const legacy = GM_getValue<unknown>('aceess_key')
  if (typeof legacy === 'string' && legacy.trim()) return { accessToken: legacy.trim() }
}

export function saveCredential(credential: Credential) {
  GM_setValue(credentialKey, {
    accessToken: credential.accessToken,
    refreshToken: credential.refreshToken ?? null,
    expiresAt: credential.expiresAt ?? null,
  })
}

export function getDeviceId() {
  const stored = GM_getValue<unknown>(deviceKey)
  if (typeof stored === 'string' && /^XX[0-9A-F]{35}$/.test(stored)) return stored

  const hex = crypto.randomUUID().replaceAll('-', '').toUpperCase()
  const device = `XX${hex[2]}${hex[12]}${hex[22]}${hex}`
  GM_setValue(deviceKey, device)
  return device
}
