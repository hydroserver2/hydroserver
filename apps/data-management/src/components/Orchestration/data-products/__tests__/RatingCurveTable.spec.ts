import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VSelect } from 'vuetify/components'
import vuetify from '@hydroserver/design-system/vue/vuetify'
import hs, { RatingCurve } from '@hydroserver/client'
import RatingCurveTable from '../RatingCurveTable.vue'

vi.mock('@hydroserver/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hydroserver/client')>()),
  default: {
    ratingCurves: { listItemsForMonitoringSite: vi.fn(), update: vi.fn() },
  },
}))
vi.mock('@/utils/notifications', () => ({ Snackbar: { error: vi.fn() } }))

enableAutoUnmount(afterEach)
afterEach(() => {
  vi.resetAllMocks()
  vi.unstubAllGlobals()
})

describe('RatingCurveTable', () => {
  it('enables Save and updates the curve when only the fitting method changes', async () => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    const curve = new RatingCurve({
      id: 'curve-1',
      monitoringSiteId: 'site-1',
      name: 'Discharge curve',
      description: 'Stage to discharge',
      fittingMethod: 'linear',
      points: [
        [1, 2],
        [2, 4],
      ],
    })
    vi.mocked(hs.ratingCurves.listItemsForMonitoringSite).mockResolvedValue([
      curve,
    ])
    const update = vi.mocked(hs.ratingCurves.update).mockResolvedValue({
      ok: true,
      status: 200,
      data: new RatingCurve({ ...curve, fittingMethod: 'power_law' }),
    })

    const wrapper = mount(RatingCurveTable, {
      props: { monitoringSiteId: curve.monitoringSiteId, canEdit: true },
      global: { plugins: [vuetify], stubs: { RouterLink: true } },
    })
    await flushPromises()
    await wrapper.get('[aria-label="Edit Discharge curve"]').trigger('click')

    const form = wrapper.get('[aria-label="Edit Discharge curve"]')
    const fittingMethod = form.getComponent(VSelect)
    const save = form
      .findAll('button')
      .find((button) => button.text() === 'Save')!

    expect(fittingMethod.props('modelValue')).toBe('linear')
    expect(save.attributes('disabled')).toBeDefined()

    await fittingMethod.setValue('power_law')
    expect(save.attributes('disabled')).toBeUndefined()

    await fittingMethod.setValue('linear')
    expect(save.attributes('disabled')).toBeDefined()

    await fittingMethod.setValue('power_law')
    await save.trigger('click')
    await flushPromises()
    expect(update).toHaveBeenCalledExactlyOnceWith({
      id: curve.id,
      fittingMethod: 'power_law',
    })
  })
})
