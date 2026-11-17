import { afterEach, describe, expect, it } from 'vitest'
import { themeRgba } from '../themeColor'

describe('themeRgba', () => {
  afterEach(() => {
    document.documentElement.style.removeProperty('--v-theme-primary')
  })

  it('builds an rgba string from the Vuetify theme channels', () => {
    document.documentElement.style.setProperty('--v-theme-primary', '50,100,156')
    expect(themeRgba('primary', 0.14)).toBe('rgba(50,100,156, 0.14)')
  })

  it('defaults to full opacity', () => {
    document.documentElement.style.setProperty('--v-theme-primary', '50,100,156')
    expect(themeRgba('primary')).toBe('rgba(50,100,156, 1)')
  })
})
