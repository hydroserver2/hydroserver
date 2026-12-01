import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import vuetify from '@hydroserver/design-system/vue/vuetify'

const { fetchPage } = vi.hoisted(() => ({ fetchPage: vi.fn() }))
vi.mock('@/utils/observationsUtils', async (original) => ({
  ...(await original<typeof import('@/utils/observationsUtils')>()),
  fetchRecentObservationsPage: fetchPage,
}))
vi.mock('@/store/observations', () => ({
  useObservationStore: () => ({ fetchObservationsInRange: vi.fn() }),
}))

import Sparkline from '../Sparkline.vue'

const minute = (n: number) =>
  new Date(Date.UTC(2026, 0, 1, 0, n)).toISOString()

async function areas(values: number[], props = {}) {
  fetchPage.mockResolvedValue(values.map((value, n) => [minute(n), value]))
  const wrapper = mount(Sparkline, {
    props: {
      datastream: {
        id: 'ds',
        noDataValue: -9999,
        phenomenonEndTime: minute(values.length - 1),
      } as any,
      ...props,
    },
    global: { plugins: [vuetify] },
  })
  await flushPromises()
  return wrapper
    .findAll('path')
    .filter((path) => path.attributes('stroke') === 'none')
    .map((path) => path.attributes('d'))
}

describe('Sparkline', () => {
  it.each([
    ['all positive', [2, 8, 4]],
    ['crossing zero', [-5, 5, -3]],
    ['all negative', [-8, -2, -6]],
  ])('shades below the line for values %s', async (_label, values) => {
    for (const props of [{ compact: true }, { hero: true }]) {
      const [area] = await areas(values, props)
      expect(area).toMatch(/ L300 100 L0 100 Z$/)
    }
  })

  it('shades each stretch separately across missing data', async () => {
    const shaded = await areas([-4, 3, -9999, -2, 5], { compact: true })
    expect(shaded).toHaveLength(2)
    for (const area of shaded) expect(area).toMatch(/ 100 L[\d.]+ 100 Z$/)
  })
})
