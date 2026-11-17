import { describe, expect, it } from 'vitest'
import buttonSource from '../vue/HsNavRailButton.vue?raw'
import layoutSource from '../vue/HsMasterDetailLayout.vue?raw'
import railSource from '../vue/HsNavRail.vue?raw'
import { HS_NAV_RAIL_NARROW_MAX_WIDTH } from '../vue/index'

const sources = {
  HsNavRail: railSource,
  HsNavRailButton: buttonSource,
  HsMasterDetailLayout: layoutSource,
}

describe('nav rail narrow breakpoint', () => {
  it.each(Object.entries(sources))('%s media query matches the exported width', (_name, source) => {
    const widths = [...source.matchAll(/@media \(max-width: (\d+)px\)/g)].map((m) => Number(m[1]))
    expect(widths).toEqual([HS_NAV_RAIL_NARROW_MAX_WIDTH])
  })
})
