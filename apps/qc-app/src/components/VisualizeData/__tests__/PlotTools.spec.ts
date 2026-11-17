import { mount } from '@vue/test-utils'
import { nextTick, reactive, ref } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'

const plotlyRef = ref<any>(null)
const mainPlotEpoch = ref(0)
vi.mock('@/store/plotly', () => ({
  usePlotlyStore: () => reactive({ plotlyRef, mainPlotEpoch }),
}))

const actions = vi.hoisted(() => ({
  undoZoom: vi.fn(),
  redoZoom: vi.fn(),
  zoomAxesBy: vi.fn(),
  setDragMode: vi.fn(),
  resetAxes: vi.fn(),
  fitXaxisToVisible: vi.fn(),
  fitYaxisToVisible: vi.fn(),
}))
vi.mock('@/utils/plotting/plotly', () => actions)

import PlotTools from '@/components/VisualizeData/PlotTools.vue'

function makePlot(dragmode = 'pan') {
  const listeners: Record<string, (e: unknown) => void> = {}
  const plot = {
    layout: { dragmode },
    on: vi.fn((name: string, fn: (e: unknown) => void) => {
      listeners[name] = fn
    }),
    removeListener: vi.fn(),
  }
  return { plot, listeners }
}

function mountIt() {
  return mount(PlotTools, {
    global: { plugins: [createTestPinia(), createTestVuetify()] },
  })
}

const tool = (w: ReturnType<typeof mountIt>, id: string) =>
  w.get(`[data-testid="plot-tool-${id}"]`)

describe('PlotTools', () => {
  beforeEach(() => {
    Object.values(actions).forEach((fn) => fn.mockReset())
    plotlyRef.value = makePlot().plot
    mainPlotEpoch.value = 0
  })

  it('puts box and lasso in their own group after the navigation tools', () => {
    const w = mountIt()
    const nav = w.get('[data-testid="plot-tools-navigation"]')
    const sel = w.get('[data-testid="plot-tools-selection"]')
    expect(
      nav.element.compareDocumentPosition(sel.element) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()
    expect(
      sel.findAll('button').map((b) => b.attributes('data-testid'))
    ).toEqual(['plot-tool-box-select', 'plot-tool-lasso-select'])
    expect(sel.find('[data-testid="plot-tool-pan"]').exists()).toBe(false)
    expect(nav.find('[data-testid="plot-tool-box-select"]').exists()).toBe(false)
    w.unmount()
  })

  it('lists the navigation tools in order', () => {
    const w = mountIt()
    const nav = w.get('[data-testid="plot-tools-navigation"]')
    expect(nav.findAll('button').map((b) => b.attributes('title'))).toEqual([
      'Undo zoom',
      'Redo zoom',
      'Zoom',
      'Zoom in',
      'Zoom out',
      'Pan',
      'Reset axes',
      'Fit X to visible',
      'Fit Y to visible',
    ])
    w.unmount()
  })

  it('runs each tool against the plot', async () => {
    const w = mountIt()
    await tool(w, 'undo-zoom').trigger('click')
    await tool(w, 'redo-zoom').trigger('click')
    await tool(w, 'zoom-in').trigger('click')
    await tool(w, 'zoom-out').trigger('click')
    await tool(w, 'reset-axes').trigger('click')
    await tool(w, 'fit-x').trigger('click')
    await tool(w, 'fit-y').trigger('click')
    expect(actions.undoZoom).toHaveBeenCalledTimes(1)
    expect(actions.redoZoom).toHaveBeenCalledTimes(1)
    expect(actions.zoomAxesBy.mock.calls).toEqual([[0.5], [2]])
    expect(actions.resetAxes).toHaveBeenCalledTimes(1)
    expect(actions.fitXaxisToVisible).toHaveBeenCalledTimes(1)
    expect(actions.fitYaxisToVisible).toHaveBeenCalledTimes(1)
    w.unmount()
  })

  it('switches the drag mode', async () => {
    const w = mountIt()
    await tool(w, 'zoom').trigger('click')
    await tool(w, 'pan').trigger('click')
    await tool(w, 'box-select').trigger('click')
    await tool(w, 'lasso-select').trigger('click')
    expect(actions.setDragMode.mock.calls).toEqual([
      ['zoom'],
      ['pan'],
      ['select'],
      ['lasso'],
    ])
    w.unmount()
  })

  it('marks the active drag mode and follows relayouts', async () => {
    const { plot, listeners } = makePlot('pan')
    plotlyRef.value = plot
    const w = mountIt()
    expect(tool(w, 'pan').attributes('aria-pressed')).toBe('true')
    expect(tool(w, 'box-select').attributes('aria-pressed')).toBe('false')

    listeners.plotly_relayout!({ dragmode: 'select' })
    await nextTick()
    expect(tool(w, 'pan').attributes('aria-pressed')).toBe('false')
    expect(tool(w, 'box-select').attributes('aria-pressed')).toBe('true')

    listeners.plotly_relayout!({ 'xaxis.range': [0, 1] })
    await nextTick()
    expect(tool(w, 'box-select').attributes('aria-pressed')).toBe('true')
    w.unmount()
  })

  it('stops listening when unmounted', () => {
    const { plot } = makePlot()
    plotlyRef.value = plot
    const w = mountIt()
    w.unmount()
    expect(plot.removeListener).toHaveBeenCalledWith(
      'plotly_relayout',
      expect.any(Function)
    )
  })

  it('re-attaches after a redraw purges the listeners', async () => {
    const { plot, listeners } = makePlot('select')
    plotlyRef.value = plot
    const w = mountIt()
    plot.layout.dragmode = 'pan'
    plot.on.mockClear()
    mainPlotEpoch.value++
    await nextTick()
    expect(plot.on).toHaveBeenCalledWith('plotly_relayout', expect.any(Function))
    expect(listeners.plotly_relayout).toBeTypeOf('function')
    expect(tool(w, 'pan').attributes('aria-pressed')).toBe('true')
    w.unmount()
  })

  it('picks up a plot that is drawn after it mounts', async () => {
    plotlyRef.value = null
    const w = mountIt()
    const { plot, listeners } = makePlot('select')
    plotlyRef.value = plot
    await nextTick()
    expect(tool(w, 'box-select').attributes('aria-pressed')).toBe('true')
    expect(listeners.plotly_relayout).toBeTypeOf('function')
    w.unmount()
  })
})
