type Layout = 'current' | 'legacy'

export function currentVmid() {
  return /^\/(\d+)(?:\/|$)/.exec(window.location.pathname)?.[1]
}

export function createSpaceView() {
  let badge: HTMLSpanElement | undefined

  function clear() {
    badge?.remove()
    badge = undefined
  }

  function show(location: string): Layout | undefined {
    const current = document.querySelector('#app .upinfo__main .upinfo-detail__top')
    const target = current ?? document.querySelector('#app .h-inner .h-basic div')
    if (!target) {
      clear()
      return
    }

    if (!badge || badge.parentElement !== target) {
      clear()
      badge = document.createElement('span')
      badge.dataset.biliRevealSpace = ''
      badge.textContent = location
      target.append(badge)
    } else if (badge.textContent !== location) {
      badge.textContent = location
    }
    return current ? 'current' : 'legacy'
  }

  return { clear, show }
}
