import { afterEach, describe, expect, it, vi } from 'vite-plus/test'
import { createSpaceView, currentVmid } from './space-view'

class FakeElement {
  readonly dataset: Record<string, string> = {}
  parentElement: FakeElement | null = null
  children: FakeElement[] = []
  textContent: string | null = ''

  constructor(readonly tagName: string) {}

  append(child: FakeElement) {
    child.remove()
    child.parentElement = this
    this.children.push(child)
  }

  remove() {
    if (!this.parentElement) return
    this.parentElement.children = this.parentElement.children.filter((node) => node !== this)
    this.parentElement = null
  }
}

function setupSpaceDOM({
  pathname = '/208259',
  mainHeaderTag,
  hasCurrent = false,
  hasLegacy = false,
}: {
  pathname?: string
  mainHeaderTag?: string
  hasCurrent?: boolean
  hasLegacy?: boolean
}) {
  const currentTarget = hasCurrent ? new FakeElement('DIV') : null
  const legacyTarget = hasLegacy ? new FakeElement('DIV') : null
  const mainHeader = mainHeaderTag ? new FakeElement(mainHeaderTag) : null
  const app = {
    querySelector(selector: string) {
      if (selector === '.upinfo__main .upinfo-detail__top') return currentTarget
      if (selector === '.h-inner .h-basic div') return legacyTarget
      return null
    },
  }

  vi.stubGlobal('window', { location: { pathname } })
  vi.stubGlobal('document', {
    getElementById(id: string) {
      if (id === 'app') return app
      if (id === 'biliMainHeader') return mainHeader
      return null
    },
    createElement(tag: string) {
      return new FakeElement(tag.toUpperCase())
    },
  })

  return { currentTarget, legacyTarget }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('space-view', () => {
  it.each([
    ['/208259', '208259'],
    ['/208259/dynamic', '208259'],
    ['/', undefined],
    ['/not-a-uid', undefined],
  ])('extracts vmid from %s', (pathname, expected) => {
    vi.stubGlobal('window', { location: { pathname } })
    expect(currentVmid()).toBe(expected)
  })

  it('prefers the current header when biliMainHeader is HEADER', () => {
    const { currentTarget, legacyTarget } = setupSpaceDOM({
      mainHeaderTag: 'HEADER',
      hasCurrent: true,
      hasLegacy: true,
    })
    const view = createSpaceView()

    expect(view.show('IP属地：上海')).toBe('current')
    expect(currentTarget?.children).toHaveLength(1)
    expect(currentTarget?.children[0]?.textContent).toBe('IP属地：上海')
    expect(legacyTarget?.children).toHaveLength(0)
  })

  it('prefers the legacy header when biliMainHeader is not HEADER', () => {
    const { currentTarget, legacyTarget } = setupSpaceDOM({
      mainHeaderTag: 'DIV',
      hasCurrent: true,
      hasLegacy: true,
    })
    const view = createSpaceView()

    expect(view.show('IP属地：上海')).toBe('legacy')
    expect(legacyTarget?.children).toHaveLength(1)
    expect(legacyTarget?.children[0]?.textContent).toBe('IP属地：上海')
    expect(currentTarget?.children).toHaveLength(0)
  })

  it('re-mounts the badge after removal and updates text in place when still mounted', () => {
    const { currentTarget } = setupSpaceDOM({ mainHeaderTag: 'HEADER', hasCurrent: true })
    const view = createSpaceView()

    expect(view.show('IP属地：上海')).toBe('current')
    const firstBadge = currentTarget?.children[0]
    expect(view.show('IP属地：北京')).toBe('current')
    expect(currentTarget?.children[0]).toBe(firstBadge)
    expect(firstBadge?.textContent).toBe('IP属地：北京')

    firstBadge?.remove()
    expect(currentTarget?.children).toHaveLength(0)

    expect(view.show('IP属地：北京')).toBe('current')
    expect(currentTarget?.children).toHaveLength(1)
    expect(currentTarget?.children[0]).not.toBe(firstBadge)
  })
})
