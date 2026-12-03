import { GM_registerMenuCommand, GM_setClipboard } from '$'
import { createAuthorization } from './authorization'
import { createBiliAPI, type Credential, type Verification } from './bili-api'
import { getDeviceID, loadCredential, saveCredential } from './credentials'
import { diagnosticReport, record } from './diagnostics'
import { createSpaceView, currentVmid } from './space-view'
import { failureMessage, RequestFailure } from './transport'
import './ui.css'

type LookupSource = 'automatic' | 'retry' | 'manual' | 'authorization' | 'credentialChanged'
type ProfileResult = { message: string; location?: string; retry?: boolean }
type Page = {
  vmid: string
  credential: Credential
  controller: AbortController
  result?: ProfileResult
  pending?: Promise<ProfileResult>
  retryTimer?: ReturnType<typeof setTimeout>
  mounted: boolean
}

const api = createBiliAPI(getDeviceID())
const view = createSpaceView()
const profileRetryDelayMs = 1_500
let credential = loadCredential()
let page: Page | undefined
let waitingVmid: string | undefined
let verifying: { key: string; pending: Promise<Verification> } | undefined
let scheduledUpdate: ReturnType<typeof setTimeout> | undefined

record('script.started', {
  hasCredential: Boolean(credential),
  hasVmid: Boolean(currentVmid()),
  readyState: document.readyState,
  visibility: document.visibilityState,
  ...view.snapshot(),
})

function verify(accessToken: string): Promise<Verification> {
  if (verifying?.key === accessToken) return verifying.pending
  const pending = api.verifyCredential(accessToken)
  const query = { key: accessToken, pending }
  verifying = query
  void pending.then(
    (state) => {
      if (verifying === query) verifying = undefined
      record('credential.checked', { state })
    },
    () => {
      if (verifying === query) verifying = undefined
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
      return { message: '授权有效，本次主页查询未返回属地。', retry: true }
    } catch {
      return { message: '本次主页查询未返回属地，暂时无法确认授权状态。', retry: true }
    }
  } catch (error) {
    if (error instanceof RequestFailure) {
      if (error.kind === 'api' && error.code === -101) {
        return { message: '主页接口要求登录，请从脚本菜单重新扫码。' }
      }
      if (
        error.kind === 'network' ||
        error.kind === 'timeout' ||
        (error.kind === 'http' && (error.code ?? 0) >= 500)
      ) {
        return { message: failureMessage(error), retry: true }
      }
    }
    return { message: failureMessage(error) }
  }
}

function renderPage(state: Page) {
  if (page !== state || currentVmid() !== state.vmid || !state.result?.location) return
  const layout = view.show(state.result.location)
  if (!state.mounted && layout) record('page.mounted', { layout })
  if (state.mounted && !layout) record('page.unmounted', view.snapshot())
  state.mounted = Boolean(layout)
}

function clearPage() {
  if (page?.retryTimer !== undefined) clearTimeout(page.retryTimer)
  page?.controller.abort()
  page = undefined
  view.clear()
}

function updatePage(source: LookupSource = 'automatic'): Promise<ProfileResult> {
  const vmid = currentVmid()
  if (page && vmid === page.vmid && credential === page.credential) {
    if (page.pending) return page.pending
    if (source === 'automatic' && page.result) {
      renderPage(page)
      return Promise.resolve(page.result)
    }
  }

  clearPage()
  if (!vmid || !credential) {
    waitingVmid = undefined
    return Promise.resolve({
      message: vmid ? '请从脚本菜单发起扫码授权。' : '当前页面不是个人主页。',
    })
  }
  if (source === 'automatic' && !view.findTarget()) {
    if (waitingVmid !== vmid) record('page.waitingForHeader', view.snapshot())
    waitingVmid = vmid
    return Promise.resolve({ message: '正在等待主页用户信息。' })
  }

  waitingVmid = undefined
  const state: Page = { vmid, credential, controller: new AbortController(), mounted: false }
  page = state
  state.pending = queryProfile(state).then((result) => {
    state.pending = undefined
    if (page !== state || currentVmid() !== vmid) return { message: '主页已切换。' }

    state.result = result
    record('space.result', {
      source,
      hasLocation: Boolean(result.location),
      message: result.message,
    })
    renderPage(state)
    if (result.location && !state.mounted) {
      setTimeout(() => {
        if (page === state && currentVmid() === vmid && !state.mounted) {
          record('page.mountTimeout', view.snapshot())
        }
      }, 8_000)
    }
    if (source === 'automatic' && result.retry) {
      record('space.retryScheduled', { delayMs: profileRetryDelayMs })
      state.retryTimer = setTimeout(() => {
        state.retryTimer = undefined
        if (page === state && currentVmid() === vmid) void updatePage('retry')
      }, profileRetryDelayMs)
    }
    return result
  })
  return state.pending
}

const authorize = createAuthorization(api, async (replacement) => {
  saveCredential(replacement)
  credential = replacement
  verifying = undefined
  record('credential.saved', { hasExpiry: credential.expiresAt !== undefined })
  const result = await updatePage('authorization')
  return result.message
})

function schedulePageUpdate() {
  if (scheduledUpdate !== undefined) return
  scheduledUpdate = setTimeout(() => {
    scheduledUpdate = undefined
    void updatePage()
  }, 0)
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
  const lookup = updatePage('manual')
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

const observerRoot = document.documentElement ?? document.body
if (observerRoot) {
  new MutationObserver(schedulePageUpdate).observe(observerRoot, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'id'],
  })
}
window.addEventListener('popstate', schedulePageUpdate)
try {
  if (typeof window.navigation?.addEventListener === 'function') {
    window.navigation.addEventListener('currententrychange', schedulePageUpdate)
  }
} catch {
  // Navigation API is optional; fall back to popstate and MutationObserver.
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return
  const latest = loadCredential()
  if (
    latest?.accessToken !== credential?.accessToken ||
    latest?.expiresAt !== credential?.expiresAt
  ) {
    credential = latest
    verifying = undefined
    void updatePage('credentialChanged')
    return
  }
  schedulePageUpdate()
})
void updatePage()
