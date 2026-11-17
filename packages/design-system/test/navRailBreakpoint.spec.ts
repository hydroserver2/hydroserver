import { describe, expect, it } from 'vitest'
import source from '../vue/HsNavRail.vue?raw'
import { HS_NAV_RAIL_NARROW_HEIGHT, HS_NAV_RAIL_NARROW_MAX_WIDTH } from '../vue/index'

const narrowBlock = source.match(/@media \(max-width: (\d+)px\) \{([\s\S]*?)\n\}/)

describe('HsNavRail narrow layout constants', () => {
  it('matches the max-width media query', () => {
    expect(narrowBlock).not.toBeNull()
    expect(Number(narrowBlock![1])).toBe(HS_NAV_RAIL_NARROW_MAX_WIDTH)
  })

  it('matches the narrow row height', () => {
    const height = narrowBlock![2].match(/\.hs-nav-rail \{[^}]*?\bheight: (\d+)px/)
    expect(height).not.toBeNull()
    expect(Number(height![1])).toBe(HS_NAV_RAIL_NARROW_HEIGHT)
  })
})
