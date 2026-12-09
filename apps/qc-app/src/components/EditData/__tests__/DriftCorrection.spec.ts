import { mount } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import { describe, it, expect, vi } from 'vitest'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'
import { accessibleName } from '@/utils/test/accessibleName'

vi.mock('@/store/dataVisualization', () => ({
  useDataVisStore: () => reactive({ selectedData: ref(null) }),
}))

vi.mock('@/store/plotly', () => ({
  usePlotlyStore: () =>
    reactive({ selectedSeries: ref(null), isUpdating: ref(false), redraw: vi.fn() }),
}))

vi.mock('@/store/userInterface', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/store/userInterface')>()),
  useUIStore: () =>
    reactive({
      driftGapWidth: ref(1),
      selectedDriftCorrectionMethod: ref('LINEAR'),
    }),
}))

vi.mock('@/composables/useFilterDispatch', () => ({
  useFilterDispatch: () => ({ recordPostActionSelection: vi.fn() }),
}))

import DriftCorrection from '@/components/EditData/DriftCorrection.vue'

describe('DriftCorrection', () => {
  it('names the drift amount field', () => {
    const w = mount(DriftCorrection, {
      global: { plugins: [createTestPinia(), createTestVuetify()] },
    })
    const input = w.find('input[type="number"]')
    expect(accessibleName(input.element)).toBe('Drift amount')
  })
})
