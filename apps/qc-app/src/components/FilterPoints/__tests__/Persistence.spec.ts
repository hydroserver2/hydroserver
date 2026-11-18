import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { describe, it, expect, vi } from 'vitest'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'
import { accessibleName } from '@/utils/test/accessibleName'

vi.mock('@/store/plotly', () => ({
  usePlotlyStore: () => ({ isUpdating: ref(false) }),
}))

vi.mock('@/composables/useFilterDispatch', () => ({
  useFilterDispatch: () => ({
    dispatchFilter: vi.fn(),
    getActiveFilterRange: () => undefined,
  }),
}))

import Persistence from '@/components/FilterPoints/Persistence.vue'

describe('Persistence', () => {
  it('names the count field with the prompt above it', () => {
    const w = mount(Persistence, {
      global: { plugins: [createTestPinia(), createTestVuetify()] },
    })
    expect(accessibleName(w.find('input').element)).toBe(
      'Flag runs of identical values that repeat at least'
    )
  })
})
