/**
 * Unit tests for PlottedDatastreams.vue, focused on the per-row load
 * status (subtitle text + empty-window indicator). Mocks the two
 * stores the component reads so the rendered text reflects whatever
 * we drop into `graphSeriesArray` for each case.
 */

import { mount, flushPromises } from '@vue/test-utils'
import { computed, reactive, ref } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'

const datastreamA = { id: 'ds-a', name: 'Alpha Stream', valueCount: 9999 }
const datastreamB = { id: 'ds-b', name: 'Beta Stream', valueCount: 9999 }

const plottedDatastreams = ref<any[]>([])
const qcDatastream = ref<any>(null)
const sourceContextDatastream = ref<any>(null)
// Mirrors the store: edit target, its source, then the rest of plotted, with
// the edit target, when also plotted, as a committed copy.
const seriesDatastreams = computed(() => {
  const edit = qcDatastream.value
  if (!edit) return plottedDatastreams.value
  const pinned = [edit, sourceContextDatastream.value].filter(Boolean)
  const pinnedIds = new Set(pinned.map((d) => d.id))
  return [
    ...pinned,
    ...plottedDatastreams.value
      .filter((d) => !pinnedIds.has(d.id) || d.id === edit.id)
      .map((d) => (d.id === edit.id ? { ...d, id: `ctx:${d.id}` } : d)),
  ]
})
const listedDatastreams = computed(() =>
  seriesDatastreams.value.filter(
    (d) => d.id !== sourceContextDatastream.value?.id
  )
)
const loadingStates = ref(new Map<string, boolean>())
const graphSeriesArray = ref<any[]>([])
const plotlyRef = ref<any>(null)
const plotlyOptions = ref<any>({ traces: [] })
const hiddenAxisIds = ref<Set<string>>(new Set())
const hiddenTraceIds = ref<Set<string>>(new Set())
const lockedAxisIds = ref<Set<string>>(new Set())
const lockable = new Set<string>()
const toggleAxisLock = vi.fn()

const toggleDatastream = vi.fn().mockResolvedValue(undefined)
const clearPlottedDatastreams = vi.fn().mockResolvedValue(undefined)
const updateOptions = vi.fn()
const colorForDatastream = vi.fn(() => '#000')
const labelColorForDatastream = vi.fn(() => '#000')

// Reactive so `storeToRefs` unwraps the computed as it does for a real store.
vi.mock('@/store/dataVisualization', () => ({
  useDataVisStore: () =>
    reactive({
    plottedDatastreams,
    qcDatastream,
    sourceContextDatastream,
    seriesDatastreams,
    listedDatastreams,
    loadingStates,
    toggleDatastream,
    clearPlottedDatastreams,
    }),
}))

vi.mock('@/store/plotly', () => ({
  usePlotlyStore: () => ({
    plotlyRef,
    graphSeriesArray,
    plotlyOptions,
    hiddenAxisIds,
    hiddenTraceIds,
    lockedAxisIds,
    updateOptions,
    colorForDatastream,
    labelColorForDatastream,
  }),
}))

vi.mock('@/utils/plotting/plotly', () => ({
  handleNewPlot: vi.fn().mockResolvedValue(undefined),
  toggleAxisVisibility: vi.fn(),
  toggleTraceVisibility: vi.fn().mockResolvedValue(undefined),
  canLockAxis: (id: string) => lockable.has(id),
  toggleAxisLock: (id: string) => toggleAxisLock(id),
}))

const closeEditor = vi.fn().mockResolvedValue(true)
vi.mock('@/composables/useEditEntry', () => ({
  useEditEntry: () => ({ closeEditor }),
}))

import PlottedDatastreams from '@/components/VisualizeData/PlottedDatastreams.vue'
import { handleNewPlot } from '@/utils/plotting/plotly'

function mountIt(props: { clearable?: boolean } = {}) {
  return mount(PlottedDatastreams, {
    props,
    global: {
      plugins: [createTestPinia(), createTestVuetify()],
    },
  })
}

// `loaded` is the windowed point count surfaced to the plot trace; `cached`
// is the series' full accumulated cache (defaults to `loaded`). The row
// must report `loaded`, not `cached`.
function seedSeries(
  entries: {
    id: string
    loaded: number
    loading?: boolean
    cached?: number
  }[]
) {
  graphSeriesArray.value = entries.map((e) => ({
    id: e.id,
    data: {
      isLoading: e.loading ?? false,
      dataX: new Array(e.cached ?? e.loaded),
    },
  }))
  plotlyOptions.value = {
    traces: entries.map((e) => ({ id: e.id, x: new Array(e.loaded) })),
  }
}

describe('PlottedDatastreams.vue: load status', () => {
  beforeEach(() => {
    plottedDatastreams.value = [datastreamA]
    qcDatastream.value = null
    graphSeriesArray.value = []
    plotlyOptions.value = { traces: [] }
    hiddenAxisIds.value = new Set()
  })

  it('shows the loaded-points count in the row subtitle', () => {
    seedSeries([{ id: datastreamA.id, loaded: 73 }])
    const wrapper = mountIt()
    const subtitle = wrapper.find('.plotted-item__subtitle')
    expect(subtitle.text()).toBe('73 pts loaded')
  })

  it('uses the singular noun when exactly one point is loaded', () => {
    seedSeries([{ id: datastreamA.id, loaded: 1 }])
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__subtitle').text()).toBe('1 pt loaded')
  })

  it('does NOT fall back to the datastream-level valueCount', () => {
    // The datastream's nominal `valueCount` is 9999; the row must
    // surface only the windowed count from graphSeriesArray.
    seedSeries([{ id: datastreamA.id, loaded: 42 }])
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__subtitle').text()).not.toContain(
      '9,999'
    )
    expect(wrapper.find('.plotted-item__subtitle').text()).not.toContain(
      '9999'
    )
  })

  it('shows "loading…" while the series fetch is still in flight', () => {
    seedSeries([{ id: datastreamA.id, loaded: 0, loading: true }])
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__subtitle').text()).toBe('loading…')
  })

  it('treats a missing graphSeries entry as still loading', () => {
    // No series in graphSeriesArray yet (initial mount before the
    // fetch resolves). Falls back to the loading state instead of
    // claiming "0 pts loaded".
    graphSeriesArray.value = []
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__subtitle').text()).toBe('loading…')
  })

  it('renders the empty-window indicator when the loaded count is zero', () => {
    seedSeries([{ id: datastreamA.id, loaded: 0 }])
    const wrapper = mountIt()
    const flag = wrapper.find('.plotted-item__empty-flag')
    expect(flag.exists()).toBe(true)
    expect(wrapper.find('.plotted-item__subtitle').text()).toBe('0 pts loaded')
  })

  it('hides the empty-window indicator while still loading', () => {
    seedSeries([{ id: datastreamA.id, loaded: 0, loading: true }])
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__empty-flag').exists()).toBe(false)
  })

  it('hides the empty-window indicator when points are loaded', () => {
    seedSeries([{ id: datastreamA.id, loaded: 5 }])
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__empty-flag').exists()).toBe(false)
  })

  it('reports the per-row state independently for multiple datastreams', () => {
    plottedDatastreams.value = [datastreamA, datastreamB]
    seedSeries([
      { id: datastreamA.id, loaded: 12 },
      { id: datastreamB.id, loaded: 0 },
    ])
    const wrapper = mountIt()
    const rows = wrapper.findAll('.plotted-item')
    expect(rows).toHaveLength(2)
    expect(rows[0].find('.plotted-item__subtitle').text()).toBe(
      '12 pts loaded'
    )
    expect(rows[0].find('.plotted-item__empty-flag').exists()).toBe(false)
    expect(rows[1].find('.plotted-item__subtitle').text()).toBe('0 pts loaded')
    expect(rows[1].find('.plotted-item__empty-flag').exists()).toBe(true)
  })

  it('formats large loaded counts with thousands separators', () => {
    seedSeries([{ id: datastreamA.id, loaded: 12345 }])
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__subtitle').text()).toContain('12,345')
  })

  // Regression: the series cache keeps every point ever fetched, so after
  // an "All" load then a narrower window the subtitle must report the
  // windowed plot trace, not the full cached history.
  it('counts the windowed plot trace, not the full accumulated cache', () => {
    seedSeries([{ id: datastreamA.id, loaded: 4, cached: 10 }])
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__subtitle').text()).toBe('4 pts loaded')
  })

  it('flags an empty window even when the cache still holds points', () => {
    seedSeries([{ id: datastreamA.id, loaded: 0, cached: 10 }])
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__subtitle').text()).toBe('0 pts loaded')
    expect(wrapper.find('.plotted-item__empty-flag').exists()).toBe(true)
  })

  it('ignores the id-less gap-overlay trace when counting', () => {
    graphSeriesArray.value = [
      { id: datastreamA.id, data: { isLoading: false, dataX: new Array(20) } },
    ]
    plotlyOptions.value = {
      traces: [
        { id: datastreamA.id, x: new Array(6) },
        { _isGapOverlay: true, _partOf: datastreamA.id, x: new Array(50) },
      ],
    }
    const wrapper = mountIt()
    expect(wrapper.find('.plotted-item__subtitle').text()).toBe('6 pts loaded')
  })
})

describe('PlottedDatastreams snapshot rows', () => {
  const snapMeta = {
    sessionId: 'sess-1',
    sessionLabel: 'March backfill',
    opIndex: 2,
    opCount: 7,
    opName: 'Fill Gaps',
    performedBy: 'Alice',
    createdAt: '2026-03-14T00:00:00',
  }

  beforeEach(() => {
    plottedDatastreams.value = [
      datastreamA,
      { id: 'snap:sess-1:2', name: 'March backfill' },
    ]
    graphSeriesArray.value = [
      { id: datastreamA.id, data: { isLoading: false } },
      {
        id: 'snap:sess-1:2',
        name: 'March backfill',
        data: { isLoading: false },
        snapshot: snapMeta,
      },
    ]
    plotlyOptions.value = { traces: [] }
    qcDatastream.value = datastreamA
    hiddenAxisIds.value = new Set()
    hiddenTraceIds.value = new Set()
  })

  it('renders the provenance line and a snapshot chip', () => {
    const text = mountIt().text()

    expect(text).toContain('March backfill')
    expect(text).toContain('snapshot')
    expect(text).toContain('step 3 of 7: Fill Gaps')
    expect(text).toContain('by Alice')
    expect(text).toContain('Mar 14, 2026')
  })

  it('labels a baseline snapshot as the session start', () => {
    graphSeriesArray.value[1].snapshot = {
      ...snapMeta,
      opIndex: -1,
      opName: '',
    }

    const text = mountIt().text()

    expect(text).toContain('session start')
    expect(text).not.toContain('step 0 of 7')
  })

  // Snapshots are outside the loaded window by design, so the empty-window
  // warning would fire on every one of them.
  it('does not flag a snapshot as an empty window', () => {
    const wrapper = mountIt()
    const rows = wrapper.findAll('.plotted-item')

    expect(rows[1]!.find('.plotted-item__empty-flag').exists()).toBe(false)
  })

  it('keeps the axis toggle so the snapshot can be shifted', () => {
    const wrapper = mountIt()
    const rows = wrapper.findAll('.plotted-item')

    expect(rows[1]!.find('.plotted-item__axis-toggle').exists()).toBe(true)
  })
})

describe('PlottedDatastreams row kinds', () => {
  const edit = { id: 'mgd', name: 'Edit Stream' }
  const source = { id: 'src', name: 'Raw Stream' }
  const ctx = { id: 'ctx', name: 'Context Stream' }
  const ctx2 = { id: 'ctx2', name: 'Other Stream' }

  beforeEach(() => {
    vi.clearAllMocks()
    qcDatastream.value = null
    sourceContextDatastream.value = null
    plottedDatastreams.value = [ctx, ctx2]
    graphSeriesArray.value = []
    plotlyOptions.value = { traces: [] }
    hiddenAxisIds.value = new Set()
    hiddenTraceIds.value = new Set()
  })

  function startEditing() {
    qcDatastream.value = edit
    sourceContextDatastream.value = source
  }

  const row = (wrapper: ReturnType<typeof mountIt>, id: string) =>
    wrapper.find(`[data-testid="plotted-item-${id}"]`)
  const plottedIds = () => plottedDatastreams.value.map((d) => d.id)

  it('lists the edit target, then the plotted context, leaving the source context out', () => {
    startEditing()
    const wrapper = mountIt()
    const ids = wrapper
      .findAll('.plotted-item')
      .map((r) => r.attributes('data-testid'))

    // The source context is switched from the Context menu, not listed.
    expect(ids).toEqual([
      'plotted-item-mgd',
      'plotted-item-ctx',
      'plotted-item-ctx2',
    ])
  })

  it('lists the edit target, also plotted, as a committed copy row', async () => {
    startEditing()
    plottedDatastreams.value = [ctx, edit]
    const wrapper = mountIt()
    const r = row(wrapper, 'ctx:mgd')

    expect(r.exists()).toBe(true)
    expect(wrapper.find('[data-testid="plotted-committed-ctx:mgd"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="plotted-committed-mgd"]').exists()).toBe(false)
    await r.find('[aria-label="Remove from plot"]').trigger('click')
    expect(toggleDatastream).toHaveBeenCalledWith(expect.objectContaining({ id: 'ctx:mgd' }))
  })

  it('lists a source the user plotted as an ordinary row', () => {
    qcDatastream.value = edit
    // Plotted by the user, so the store draws it whole, not as context.
    sourceContextDatastream.value = null
    plottedDatastreams.value = [source, ctx]
    const r = row(mountIt(), 'src')

    expect(r.exists()).toBe(true)
    expect(r.find('.plotted-item__close').exists()).toBe(true)
    expect(r.attributes('draggable')).toBe('true')
  })

  it('gives the edit row no remove and no axis toggle', () => {
    startEditing()
    const r = row(mountIt(), 'mgd')

    expect(r.classes()).toContain('plotted-item--qc')
    expect(r.find('.plotted-item__close').exists()).toBe(false)
    expect(r.find('.plotted-item__axis-toggle').exists()).toBe(false)
  })

  it('keeps remove and axis toggle on context rows while editing', () => {
    startEditing()
    const r = row(mountIt(), 'ctx')

    expect(r.find('.plotted-item__close').exists()).toBe(true)
    expect(r.find('.plotted-item__axis-toggle').exists()).toBe(true)
  })

  it('hides the axis toggle on the first row in Select only', () => {
    const wrapper = mountIt()

    expect(row(wrapper, 'ctx').find('.plotted-item__axis-toggle').exists()).toBe(
      false
    )
    expect(row(wrapper, 'ctx').find('.plotted-item__close').exists()).toBe(true)
    expect(
      row(wrapper, 'ctx2').find('.plotted-item__axis-toggle').exists()
    ).toBe(true)
  })

  it('offers a lock on rows whose axis can lock, and shows it locked', async () => {
    lockable.add('ctx2')
    lockedAxisIds.value = new Set(['ctx2'])
    let wrapper = mountIt()

    expect(row(wrapper, 'ctx').find('[data-testid="axis-lock-ctx"]').exists()).toBe(false)
    let lock = row(wrapper, 'ctx2').find('[data-testid="axis-lock-ctx2"]')
    expect(lock.attributes('aria-pressed')).toBe('true')
    await lock.trigger('click')
    expect(toggleAxisLock).toHaveBeenCalledWith('ctx2')

    lockedAxisIds.value = new Set()
    wrapper = mountIt()
    lock = row(wrapper, 'ctx2').find('[data-testid="axis-lock-ctx2"]')
    expect(lock.attributes('aria-pressed')).toBe('false')
    expect(lock.attributes('title')).toBe('Lock Y axis to move with the primary axis')
    lockable.clear()
    lockedAxisIds.value = new Set()
  })

  it('shows Clear plot only where asked, editing or not', () => {
    expect(mountIt().find('[data-testid="clear-plot-btn"]').exists()).toBe(false)
    expect(mountIt({ clearable: true }).find('[data-testid="clear-plot-btn"]').exists()).toBe(true)
    startEditing()
    expect(mountIt({ clearable: true }).find('[data-testid="clear-plot-btn"]').exists()).toBe(true)
  })

  it('closes the edited datastream before clearing the plot', async () => {
    startEditing()
    const wrapper = mountIt({ clearable: true })
    await wrapper.find('[data-testid="clear-plot-btn"]').trigger('click')
    await flushPromises()
    expect(closeEditor).toHaveBeenCalledTimes(1)
    expect(clearPlottedDatastreams).toHaveBeenCalledTimes(1)
  })

  it('keeps the plot when the user stays in the session', async () => {
    startEditing()
    closeEditor.mockResolvedValueOnce(false)
    const wrapper = mountIt({ clearable: true })
    await wrapper.find('[data-testid="clear-plot-btn"]').trigger('click')
    await flushPromises()
    expect(clearPlottedDatastreams).not.toHaveBeenCalled()
  })

  it('makes only context rows draggable', () => {
    startEditing()
    const wrapper = mountIt()

    expect(row(wrapper, 'mgd').attributes('draggable')).toBe('false')
    expect(row(wrapper, 'ctx').attributes('draggable')).toBe('true')
  })

  it('reorders plotted datastreams when a context row is dropped while editing', async () => {
    startEditing()
    const wrapper = mountIt()
    await row(wrapper, 'ctx2').trigger('dragstart')
    await row(wrapper, 'ctx').trigger('dragover')
    await row(wrapper, 'ctx').trigger('drop')
    await flushPromises()

    expect(plottedIds()).toEqual(['ctx2', 'ctx'])
    expect(updateOptions).toHaveBeenCalled()
  })

  it('ignores a drop onto a pinned row', async () => {
    startEditing()
    const wrapper = mountIt()
    await row(wrapper, 'ctx2').trigger('dragstart')
    await row(wrapper, 'mgd').trigger('dragover')
    await row(wrapper, 'mgd').trigger('drop')
    await flushPromises()

    expect(plottedIds()).toEqual(['ctx', 'ctx2'])
    expect(updateOptions).not.toHaveBeenCalled()
  })

  it('redraws a reorder only once a plot exists', async () => {
    vi.mocked(handleNewPlot).mockClear()
    plotlyRef.value = null
    const wrapper = mountIt()
    await row(wrapper, 'ctx2').trigger('dragstart')
    await row(wrapper, 'ctx').trigger('drop')
    await flushPromises()
    expect(plottedIds()).toEqual(['ctx2', 'ctx'])
    expect(handleNewPlot).not.toHaveBeenCalled()

    plotlyRef.value = {}
    await row(wrapper, 'ctx').trigger('dragstart')
    await row(wrapper, 'ctx2').trigger('drop')
    await flushPromises()
    expect(handleNewPlot).toHaveBeenCalledTimes(1)
    plotlyRef.value = null
  })

  it('reorders plotted datastreams in Select', async () => {
    const wrapper = mountIt()
    await row(wrapper, 'ctx2').trigger('dragstart')
    await row(wrapper, 'ctx').trigger('dragover')
    await row(wrapper, 'ctx').trigger('drop')
    await flushPromises()

    expect(plottedIds()).toEqual(['ctx2', 'ctx'])
  })
})
