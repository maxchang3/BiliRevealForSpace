import { encode } from 'uqr'
import { qrLifetimeMs, qrPollIntervalMs, type BiliApi, type Credential } from './bili-api'
import { record } from './diagnostics'
import { failureMessage, RequestFailure } from './transport'

function drawQR(text: string): HTMLCanvasElement {
  const { data, size } = encode(text, { ecc: 'M', border: 4 })
  const canvas = document.createElement('canvas')
  const scale = Math.max(2, Math.floor(280 / size))
  canvas.width = canvas.height = size * scale
  canvas.setAttribute('role', 'img')
  canvas.setAttribute('aria-label', '授权二维码')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.fillStyle = '#000'
  data.forEach((row, y) => {
    row.forEach((dark, x) => {
      if (dark) context.fillRect(x * scale, y * scale, scale, scale)
    })
  })
  return canvas
}

function waitToPoll(signal: AbortSignal): Promise<void> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const cancel = () => {
      clearTimeout(timer)
      reject(signal.reason)
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel)
      resolve()
    }, qrPollIntervalMs)
    signal.addEventListener('abort', cancel, { once: true })
  })
}

type AuthorizationState =
  | 'loading'
  | 'waiting'
  | 'scanned'
  | 'saving'
  | 'success'
  | 'expired'
  | 'error'

export function createAuthorization(
  api: BiliApi,
  onAuthorized: (credential: Credential) => Promise<string>,
) {
  let activeDialog: HTMLDialogElement | undefined

  return async () => {
    if (activeDialog?.open) return

    const dialog = document.createElement('dialog')
    dialog.className = 'bilireveal-auth'
    dialog.setAttribute('aria-labelledby', 'bilireveal-auth-title')

    const header = document.createElement('header')
    header.className = 'bilireveal-auth__header'
    const heading = document.createElement('h2')
    heading.className = 'bilireveal-auth__title'
    heading.id = 'bilireveal-auth-title'
    heading.textContent = '扫码授权'
    const close = document.createElement('button')
    close.className = 'bilireveal-auth__close'
    close.type = 'button'
    close.autofocus = true
    close.textContent = '×'
    close.setAttribute('aria-label', '关闭')
    header.append(heading, close)

    const qrPanel = document.createElement('div')
    qrPanel.className = 'bilireveal-auth__qr'
    const status = document.createElement('p')
    status.className = 'bilireveal-auth__status'
    status.setAttribute('role', 'status')
    const action = document.createElement('button')
    action.className = 'bilireveal-auth__action'
    action.type = 'button'
    dialog.append(header, qrPanel, status, action)
    document.body.append(dialog)
    activeDialog = dialog

    let controller: AbortController | undefined
    let state: AuthorizationState | undefined

    function show(next: AuthorizationState, message: string, canRetry = false) {
      state = next
      dialog.dataset.state = next
      status.textContent = message
      action.hidden = next !== 'success' && !canRetry
      action.textContent = next === 'success' ? '完成' : '重新获取二维码'
      qrPanel.hidden = next === 'success' || next === 'expired' || next === 'error'
      if (qrPanel.hidden || next === 'saving') qrPanel.replaceChildren()
    }

    async function requestQR() {
      if (controller || !dialog.open) return
      const attempt = new AbortController()
      controller = attempt
      const { signal } = attempt
      const expired = new DOMException('QR code expired', 'TimeoutError')
      const expiry = setTimeout(() => attempt.abort(expired), qrLifetimeMs)

      try {
        show('loading', '正在生成二维码…')
        record('auth.started')
        const QR = await api.createQR(signal)
        signal.throwIfAborted()
        qrPanel.replaceChildren(drawQR(QR.url))
        show('waiting', '请使用哔哩哔哩 App 扫码')

        for (;;) {
          await waitToPoll(signal)
          const result = await api.pollQR(QR.authCode, signal)
          signal.throwIfAborted()
          if (result.state === 'expired') {
            attempt.abort(expired)
            return
          }
          if (result.state === 'authorized') {
            clearTimeout(expiry)
            show('saving', '正在保存授权并查询当前主页…')
            const message = await onAuthorized(result.credential)
            signal.throwIfAborted()
            heading.textContent = '授权成功'
            show('success', message)
            return
          }
          if (result.state === 'scanned' && state !== 'scanned') {
            show('scanned', '已扫码，请在 B 站 App 确认')
          }
        }
      } catch (error) {
        if (!signal.aborted) {
          const reason = error instanceof RequestFailure ? error.kind : 'error'
          record('auth.failed', { reason })
          show('error', failureMessage(error), reason !== 'rateLimited')
        }
      } finally {
        clearTimeout(expiry)
        controller = undefined
        if (signal.reason === expired && dialog.open) {
          record('auth.expired')
          show('expired', '二维码已过期，请重新获取。', true)
        }
      }
    }

    close.addEventListener('click', () => {
      controller?.abort()
      dialog.close()
    })
    action.addEventListener('click', () => {
      if (state === 'success') dialog.close()
      else void requestQR()
    })
    dialog.addEventListener('cancel', () => controller?.abort())
    dialog.addEventListener(
      'close',
      () => {
        controller?.abort()
        dialog.remove()
        if (activeDialog === dialog) activeDialog = undefined
      },
      { once: true },
    )

    try {
      dialog.showModal()
    } catch (error) {
      dialog.remove()
      if (activeDialog === dialog) activeDialog = undefined
      throw error
    }
    await requestQR()
  }
}
