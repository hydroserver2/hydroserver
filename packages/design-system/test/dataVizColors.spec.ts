import { describe, expect, it } from 'vitest'
import { hsDataVizColors } from '../vue/index'
import { vuetifyColors } from '../vue/vuetify-colors'

describe('hsDataVizColors', () => {
  it('orders series by token suffix with the QC slot first', () => {
    expect(hsDataVizColors.series).toHaveLength(9)
    expect(hsDataVizColors.series[0]).toBe('#3f3f3f')
    expect(hsDataVizColors.series[8]).toBe('#9edae5')
  })

  it('pairs each series slot with a label color', () => {
    expect(hsDataVizColors.label).toHaveLength(hsDataVizColors.series.length)
    expect(hsDataVizColors.label[1]).toBe('#1f77b4')
  })

  it('exposes the qualifier palette and context colors', () => {
    expect(hsDataVizColors.qualifier).toHaveLength(8)
    expect(hsDataVizColors.qualifier[0]).toBe('#ff7f0e')
    expect(hsDataVizColors.context).toBe('#cfcfcf')
    expect(hsDataVizColors.contextLabel).toBe('#616161')
  })

  it('exposes a selection color outside the series palette', () => {
    expect(hsDataVizColors.selection).toBe('#ff0000')
    expect(hsDataVizColors.series).not.toContain(hsDataVizColors.selection)
    expect(hsDataVizColors.qualifier).not.toContain(hsDataVizColors.selection)
  })

  it('accepts arbitrary strings in lookups', () => {
    const c: string = '#3f3f3f'
    expect(hsDataVizColors.series.indexOf(c)).toBe(0)
    expect(hsDataVizColors.qualifier.includes(c)).toBe(false)
  })

  it('keeps data-viz roles out of the Vuetify theme', () => {
    expect(Object.keys(vuetifyColors).some((k) => k.startsWith('data-'))).toBe(
      false
    )
  })
})
