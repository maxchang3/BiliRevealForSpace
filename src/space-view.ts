type Layout = 'current' | 'legacy'
type Target = { element: Element; layout: Layout }

const currentHeader = '.upinfo__main .upinfo-detail__top'
const legacyHeader = '.h-inner .h-basic div'

export function currentVmid() {
  return /^\/(\d+)(?:\/|$)/.exec(window.location.pathname)?.[1]
}

export function createSpaceView() {
  let badge: HTMLSpanElement | undefined

  function clear() {
    badge?.remove()
    badge = undefined
  }

  function findTarget(): Target | undefined {
    const app = document.getElementById('app')
    if (!app) return
    const current = app.querySelector(currentHeader)
    const legacy = app.querySelector(legacyHeader)
    const mainHeader = document.getElementById('biliMainHeader')
    if (mainHeader && mainHeader.tagName !== 'HEADER') {
      if (legacy) return { element: legacy, layout: 'legacy' }
      if (current) return { element: current, layout: 'current' }
      return
    }
    if (current) return { element: current, layout: 'current' }
    if (legacy) return { element: legacy, layout: 'legacy' }
  }

  function show(location: string): Layout | undefined {
    const target = findTarget()
    if (!target) {
      clear()
      return
    }

    if (!badge || badge.parentElement !== target.element) {
      clear()
      badge = document.createElement('span')
      badge.dataset.bilirevealSpace = ''
      badge.textContent = location
      target.element.append(badge)
    } else if (badge.textContent !== location) {
      badge.textContent = location
    }
    return target.layout
  }

  function snapshot() {
    const app = document.getElementById('app')
    return {
      hasApp: Boolean(app),
      hasCurrentHeader: Boolean(app?.querySelector(currentHeader)),
      hasLegacyHeader: Boolean(app?.querySelector(legacyHeader)),
      mainHeaderTag: document.getElementById('biliMainHeader')?.tagName ?? null,
    }
  }

  return { clear, findTarget, show, snapshot }
}
