import { mount } from '@vue/test-utils'
import { reactive, ref } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'
import { accessibleName } from '@/utils/test/accessibleName'

const plotly = {
  areTooltipsEnabled: ref(true),
  visiblePoints: ref(2380),
  tooltipsMaxDataPoints: ref(10000),
  tooltipsMode: ref<'auto' | 'manual'>('auto'),
  tooltipsManualEnabled: ref(true),
  activeTab: ref('plot'),
}
vi.mock('@/store/plotly', () => ({
  usePlotlyStore: () => reactive(plotly),
}))

const isPlotPreview = ref(true)
vi.mock('@/store/userInterface', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/store/userInterface')>()),
  useUIStore: () => reactive({ isPlotPreview }),
}))

const handleRelayout = vi.hoisted(() => vi.fn())
vi.mock('@/utils/plotting/plotly', () => ({ handleRelayout }))

import PointsMenu from '@/components/VisualizeData/PointsMenu.vue'

const mountIt = () =>
  mount(PointsMenu, {
    global: { plugins: [createTestPinia(), createTestVuetify()] },
  })

describe('PointsMenu.vue', () => {
  beforeEach(() => {
    handleRelayout.mockClear()
    plotly.areTooltipsEnabled.value = true
    plotly.visiblePoints.value = 2380
    plotly.tooltipsMaxDataPoints.value = 10000
    plotly.tooltipsMode.value = 'auto'
    plotly.tooltipsManualEnabled.value = true
    plotly.activeTab.value = 'plot'
    isPlotPreview.value = true
  })

  it('shows visible points against the threshold in automatic mode', () => {
    const counter = mountIt().find('[data-testid="tooltips-counter"]')
    expect(counter.text().replace(/\s/g, '')).toBe('2,380/10,000')
  })

  it('marks the count when the threshold is exceeded', () => {
    plotly.visiblePoints.value = 20000
    expect(mountIt().find('.points-menu__count--over').exists()).toBe(true)
  })

  it('offers a manual toggle that keeps the mode manual', async () => {
    plotly.tooltipsMode.value = 'manual'
    const wrapper = mountIt()
    await wrapper.find('[data-testid="tooltips-toggle-btn"]').trigger('click')
    expect(plotly.tooltipsMode.value).toBe('manual')
    expect(handleRelayout).toHaveBeenCalledWith(null)
  })

  it('hides on the Table tab outside the preview', () => {
    isPlotPreview.value = false
    plotly.activeTab.value = 'table'
    expect(mountIt().find('[data-testid="tooltips-counter"]').exists()).toBe(
      false
    )
  })

  it('shows in the preview whatever the stored tab is', () => {
    plotly.activeTab.value = 'table'
    expect(mountIt().find('[data-testid="tooltips-counter"]').exists()).toBe(
      true
    )
  })

  it('names the threshold field with the prompt above it', () => {
    const w = mount(PointsMenu, {
      global: {
        plugins: [createTestPinia(), createTestVuetify()],
        stubs: {
          VMenu: { template: '<div><slot name="activator" :props="{}" /><slot /></div>' },
        },
      },
    })
    const input = w.find('[data-testid="threshold-input"] input')
    expect(accessibleName(input.element)).toMatch(
      /^Points stop rendering above this count/
    )
  })
})
