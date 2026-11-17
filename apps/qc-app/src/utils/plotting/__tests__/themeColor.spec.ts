import { describe, expect, it } from 'vitest'
import { themeHex, themeRgba } from '../themeColor'

describe('themeColor', () => {
  it('reads a role from the shared theme', () => {
    expect(themeHex('error')).toBe('#c62828')
    expect(themeRgba('primary')).toBe('rgba(50, 100, 156, 1)')
  })

  it('applies the alpha', () => {
    expect(themeRgba('primary', 0.14)).toBe('rgba(50, 100, 156, 0.14)')
  })

  it('reads generated on-colors', () => {
    expect(themeRgba('on-primary')).toBe('rgba(255, 255, 255, 1)')
  })

  it('throws on an unknown role', () => {
    expect(() => themeHex('not-a-role')).toThrow(/not-a-role/)
    expect(() => themeRgba('not-a-role')).toThrow(/not-a-role/)
  })
})
