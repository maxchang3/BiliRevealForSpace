import type { GmAbortHandle, GmResponseEvent, GmXmlhttpRequestOption } from '$'
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vite-plus/test'
import { createBiliAPI } from './bili-api'
import { loadCredential, saveCredential } from './credentials'

const gm = vi.hoisted(() => ({
  storage: new Map<string, unknown>(),
  request: vi.fn<(details: GmXmlhttpRequestOption<'json'>) => GmAbortHandle>(),
  requestAvailable: true,
}))

vi.mock('$', () => ({
  GM_getValue: (key: string) => gm.storage.get(key),
  GM_setValue: (key: string, value: unknown) => gm.storage.set(key, value),
  get GM_xmlhttpRequest() {
    return gm.requestAvailable ? gm.request : undefined
  },
}))

const api = createBiliAPI('test-device')
const locationTag = { type: 'location', title: 'IP属地：测试' }

function gmResponse(payload: unknown): GmResponseEvent<'json'> {
  return {
    status: 200,
    response: payload,
    responseText: '',
    responseHeaders: '',
    readyState: 4,
    responseXML: null,
    statusText: 'OK',
    finalUrl: '',
    context: undefined,
  }
}

function reply(payload: unknown) {
  return gm.request.mockImplementation((details) => {
    const response = gmResponse(payload)
    details.onload?.call(response, response)
    return { abort() {} }
  })
}

beforeEach(() => {
  gm.storage.clear()
  gm.request.mockReset()
  gm.requestAvailable = true
  vi.spyOn(console, 'info').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('B 站个人主页接口', () => {
  it.each([
    ['top tags only', { space_tag: [locationTag] }],
    ['bottom tags only', { space_tag_bottom: [locationTag] }],
    [
      'an empty title before a valid tag',
      {
        space_tag: null,
        space_tag_bottom: [{ type: 'location', title: '' }, locationTag],
      },
    ],
    [
      'a malformed second group',
      { space_tag: [locationTag], space_tag_bottom: { unexpected: true } },
    ],
  ])('displays the location with %s', async (_scenario, card) => {
    reply({ code: 0, data: { card } })
    await expect(api.getLocation('2', 'test-key')).resolves.toBe(locationTag.title)
  })

  it('accepts an empty tag list as a response without a location', async () => {
    reply({ code: 0, data: { card: { mid: 2, space_tag: [] } } })
    await expect(api.getLocation('2', 'test-key')).resolves.toBeUndefined()
  })

  it.each([null, { mid: '3', space_tag: [locationTag] }])(
    'rejects a missing or mismatched profile card (%j)',
    async (card) => {
      reply({ code: 0, data: { card } })
      await expect(api.getLocation('2', 'test-key')).rejects.toMatchObject({ kind: 'response' })
    },
  )

  it('sends the same signed space request as the published script', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(42_000)
    const send = reply({ code: 0, data: { card: { mid: 2 } } })
    await api.getLocation('2', 'test-old-key')

    expect(send.mock.calls[0]?.[0].url).toBe(
      'https://app.bilibili.com/x/v2/space?access_key=test-old-key&appkey=1d8b6e7d45233436&build=6720300&mobi_app=android&ts=42&vmid=2&sign=37bf1d877c98f92d1503c58ec300b72a',
    )
  })

  it('trims surrounding whitespace from a stored credential', () => {
    gm.storage.set('biliReveal.credential', {
      accessToken: '  test-new-key \n',
      refreshToken: '  ',
      expiresAt: 123,
    })
    expect(loadCredential()).toEqual({ accessToken: 'test-new-key', expiresAt: 123 })
  })

  it('can query with a key saved under the released spelling and after replacing it', async () => {
    gm.storage.set('aceess_key', 'test-old-key')
    const send = reply({ code: 0, data: { card: { mid: 2, space_tag_bottom: [locationTag] } } })

    const legacy = loadCredential()
    assert(legacy)
    await api.getLocation('2', legacy.accessToken)
    saveCredential({
      accessToken: 'test-new-key',
      expiresAt: 123,
    })
    const replacement = loadCredential()
    assert(replacement)
    await api.getLocation('2', replacement.accessToken)
    expect(
      send.mock.calls.map(([details]) => new URL(details.url).searchParams.get('access_key')),
    ).toEqual(['test-old-key', 'test-new-key'])
  })
})

describe('TV 扫码和请求状态', () => {
  it('uses the same current Android build to request and poll a QR code', async () => {
    const url = 'https://passport.bilibili.com/x/passport-tv-login/h5/qrcode/auth?auth_code=fixture'
    const { signal } = new AbortController()
    reply({ code: 0, data: { url, auth_code: 'fixture' } })
    const qr = await api.createQR(signal)
    expect(qr).toEqual({ url, authCode: 'fixture' })

    reply({ code: 86039 })
    await expect(api.pollQR(qr.authCode, signal)).resolves.toEqual({ state: 'waiting' })

    expect(gm.request).toHaveBeenCalledTimes(2)
    for (const [details] of gm.request.mock.calls) {
      expect(details).toMatchObject({ method: 'POST', anonymous: true })
      assert(typeof details.data === 'string')
      const build = new URLSearchParams(details.data).get('build')
      expect(build).toBe('9210300')
      expect(details.headers?.['user-agent']).toContain(` build/${build} `)
    }
  })

  it.each([
    [86039, 'waiting'],
    [86090, 'scanned'],
    [86038, 'expired'],
  ])('maps passport code %i to %s', async (code, state) => {
    reply({ code, data: null })
    await expect(api.pollQR('fixture', new AbortController().signal)).resolves.toEqual({ state })
  })

  it('reads credentials from the successful TV poll and leaves cookies out', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(10_000)
    reply({
      code: 0,
      data: {
        token_info: {
          access_token: 'test-new-key',
          refresh_token: 'test-refresh-key',
          expires_in: 180,
        },
        cookie_info: { cookies: ['not needed'] },
      },
    })
    await expect(api.pollQR('fixture', new AbortController().signal)).resolves.toEqual({
      state: 'authorized',
      credential: {
        accessToken: 'test-new-key',
        expiresAt: 190_000,
      },
    })
  })

  it('terminates a request if the manager fails to invoke the timeout callback', async () => {
    vi.useFakeTimers()
    const abort = vi.fn()
    gm.request.mockReturnValue({ abort })
    const promise = expect(api.getLocation('2', 'test-key')).rejects.toMatchObject({
      kind: 'timeout',
    })
    await vi.advanceTimersByTimeAsync(10_000)
    await promise
    expect(abort).toHaveBeenCalledOnce()
  })

  it('cancels an in-flight poll when the caller aborts', async () => {
    const abort = vi.fn()
    gm.request.mockReturnValue({ abort })
    const controller = new AbortController()
    const promise = expect(api.pollQR('fixture', controller.signal)).rejects.toMatchObject({
      kind: 'aborted',
    })
    controller.abort()
    await promise
    expect(abort).toHaveBeenCalledOnce()
  })

  it('never sends a poll that was already cancelled', async () => {
    await expect(api.pollQR('fixture', AbortSignal.abort())).rejects.toMatchObject({
      kind: 'aborted',
    })
    expect(gm.request).not.toHaveBeenCalled()
  })

  it('reports unsupported when GM_xmlhttpRequest is unavailable', async () => {
    gm.requestAvailable = false
    await expect(api.verifyCredential('test-key')).rejects.toMatchObject({ kind: 'unsupported' })
  })

  it('reports rate-limited responses without blocking a subsequent retry', async () => {
    gm.request
      .mockImplementationOnce((details) => {
        const response = { ...gmResponse(null), status: 429 }
        details.onload?.call(response, response)
        return { abort() {} }
      })
      .mockImplementationOnce((details) => {
        const response = gmResponse({
          code: 0,
          data: { card: { mid: 2, space_tag: [locationTag] } },
        })
        details.onload?.call(response, response)
        return { abort() {} }
      })

    await expect(api.getLocation('2', 'test-key')).rejects.toMatchObject({
      kind: 'rateLimited',
      code: 429,
    })
    await expect(api.getLocation('2', 'test-key')).resolves.toBe(locationTag.title)
  })
})
