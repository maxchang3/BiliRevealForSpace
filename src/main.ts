import { GM, GM_registerMenuCommand, GM_setClipboard } from '$'
import { createAuthorization } from './authorization'
import { createBiliAPI, type Credential, type Verification } from './bili-api'
import { getDeviceID, loadCredential, saveCredential } from './credentials'
import { diagnosticReport, record } from './diagnostics'
import { createSpaceView, currentVmid } from './space-view'
import { failureMessage, RequestFailure } from './transport'
import './ui.css'

type ProfileResult = { message: string; location?: string }
type Page = {
  vmid: string
  credential: Credential
  controller: AbortController
  result?: ProfileResult
  pending?: Promise<ProfileResult>
  mounted: boolean
}

const api = createBiliAPI(getDeviceID())
const view = createSpaceView()
let credential = loadCredential()
let page: Page | undefined
let verification: { key: string; until: number; pending: Promise<Verification> } | undefined
let scheduledFrame: number | undefined
const verificationTTLMs = 5 * 60_000

record('script.started', { hasCredential: Boolean(credential) })

function verify(accessToken: string) {
  if (verification?.key === accessToken && verification.until > Date.now())
    return verification.pending
  const pending = api.verifyCredential(accessToken)
  const query = { key: accessToken, until: Date.now() + verificationTTLMs, pending }
  verification = query
  void pending.then(
    (state) => record('credential.checked', { state }),
    () => {
      if (verification === query) verification = undefined
      record('credential.checked', { state: 'unknown' })
    },
  )
  return pending
}

async function queryProfile(state: Page): Promise<ProfileResult> {
  const { vmid, credential, controller } = state
  if (credential.expiresAt !== undefined && credential.expiresAt <= Date.now()) {
    return { message: '授权已到期，请从脚本菜单重新扫码。' }
  }
  try {
    const location = await api.getLocation(vmid, credential.accessToken, controller.signal)
    if (controller.signal.aborted) return { message: '查询已取消。' }
    if (location) return { location, message: '当前主页已返回属地。' }
    try {
      const validity = await verify(credential.accessToken)
      if (validity === 'invalid') return { message: '授权已失效，请从脚本菜单重新扫码。' }
      return { message: '授权有效，本次主页查询未返回属地。' }
    } catch {
      return { message: '本次主页查询未返回属地，暂时无法确认授权状态。' }
    }
  } catch (error) {
    if (error instanceof RequestFailure && error.kind === 'api' && error.code === -101) {
      return { message: '主页接口要求登录，请从脚本菜单重新扫码。' }
    }
    return { message: failureMessage(error) }
  }
}

function renderPage(state: Page) {
  if (page !== state || currentVmid() !== state.vmid || !state.result?.location) return
  const layout = view.show(state.result.location)
  if (!state.mounted && layout) record('page.mounted', { layout })
  state.mounted = Boolean(layout)
}

function updatePage(force = false): Promise<ProfileResult> {
  const vmid = currentVmid()
  if (page && vmid === page.vmid && credential === page.credential) {
    if (page.pending) return page.pending
    if (!force && page.result) {
      renderPage(page)
      return Promise.resolve(page.result)
    }
  }

  page?.controller.abort()
  page = undefined
  view.clear()
  if (!vmid) return Promise.resolve({ message: '当前页面不是个人主页。' })
  if (!credential) return Promise.resolve({ message: '请从脚本菜单发起扫码授权。' })

  const state: Page = { vmid, credential, controller: new AbortController(), mounted: false }
  page = state
  state.pending = queryProfile(state).then((result) => {
    state.pending = undefined
    if (page !== state || currentVmid() !== vmid) return { message: '主页已切换。' }

    state.result = result
    record('space.result', { hasLocation: Boolean(result.location), message: result.message })
    renderPage(state)
    if (result.location && !state.mounted) {
      setTimeout(() => {
        if (page === state && currentVmid() === vmid && !state.mounted) record('page.mountTimeout')
      }, 8_000)
    }
    return result
  })
  return state.pending
}

const authorize = createAuthorization(api, async (replacement) => {
  saveCredential(replacement)
  credential = replacement
  verification = undefined
  record('credential.saved', {
    hasRefresh: Boolean(credential.refreshToken),
    hasExpiry: credential.expiresAt !== undefined,
  })
  const result = await updatePage(true)
  return result.message
})

function schedulePageUpdate() {
  if (scheduledFrame !== undefined) return
  scheduledFrame = requestAnimationFrame(() => {
    scheduledFrame = undefined
    void updatePage()
  })
}

function registerMenu(label: string, handler: () => void | Promise<void>) {
  const run = () => {
    void Promise.resolve()
      .then(handler)
      .catch(() => {
        record('menu.failed')
        alert('操作失败，请查看诊断信息。')
      })
  }
  try {
    if (typeof GM_registerMenuCommand === 'function') {
      GM_registerMenuCommand(label, run)
    } else if (typeof GM?.registerMenuCommand === 'function') {
      void Promise.resolve(GM.registerMenuCommand(label, run)).catch(() =>
        record('menu.unavailable'),
      )
    } else {
      record('menu.unavailable')
    }
  } catch {
    record('menu.unavailable')
  }
}

registerMenu('扫码授权', authorize)
registerMenu('测试当前主页', async () => {
  const testing = credential
  const lookup = updatePage(true)
  if (!testing) {
    alert((await lookup).message)
    return
  }
  const auth = verify(testing.accessToken).then(
    (state) => (state === 'valid' ? 'B 站凭据有效。' : 'B 站凭据已失效。'),
    failureMessage,
  )
  const [authResult, profileResult] = await Promise.all([auth, lookup])
  alert(`${authResult}\n${profileResult.message}`)
})
registerMenu('复制诊断信息', () => {
  GM_setClipboard(diagnosticReport(Boolean(credential)), 'text')
  alert('诊断信息已复制。')
})

const observer = new MutationObserver(schedulePageUpdate)
observer.observe(document.body, {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ['class'],
})
window.addEventListener('popstate', schedulePageUpdate)
window.navigation?.addEventListener('currententrychange', schedulePageUpdate)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return
  const latest = loadCredential()
  if (
    latest?.accessToken !== credential?.accessToken ||
    latest?.expiresAt !== credential?.expiresAt
  ) {
    credential = latest
    verification = undefined
    void updatePage(true)
  }
})
void updatePage()
