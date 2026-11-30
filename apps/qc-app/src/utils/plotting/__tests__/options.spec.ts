import { describe, it, expect, vi, beforeEach } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ref } from 'vue'
import { hsDataVizColors } from '@hydroserver/design-system/vue'

// --- Mocks --------------------------------------------------------------

// Avoid real @uwrl/qc-utils (worker-heavy). Re-export just what options.ts touches.
vi.mock('@uwrl/qc-utils', async (importOriginal) => {
  // The real time zone math, which the app's date helpers use.
  const { offsetMs, toWall, fromWall, toWallArray } =
    await importOriginal<typeof import('@uwrl/qc-utils')>()
  return {
    offsetMs,
    toWall,
    fromWall,
    toWallArray,
    findFirstGreaterOrEqual: (arr: number[], target: number) => {
      let lo = 0
      let hi = arr.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (arr[mid] < target) lo = mid + 1
        else hi = mid
      }
      return lo
    },
    findLastLessOrEqual: (arr: number[], target: number) => {
      let lo = 0
      let hi = arr.length
      while (lo < hi) {
        const mid = (lo + hi) >>> 1
        if (arr[mid] > target) hi = mid
        else lo = mid + 1
      }
      return lo - 1
    },
    EnumFilterOperations: { SELECTION: 'SELECTION' },
  }
})

const qcDatastream = ref<{ id: string; phenomenonBeginTime?: string } | null>(null)
const sourceContextDatastream = ref<{ id: string } | null>(null)
const beginDate = ref<Date | null>(null)
const endDate = ref<Date | null>(null)
const selectedData = ref<number[] | null>(null)
const editSessionWindow = ref<{ begin: Date; end: Date } | null>(null)

// `vi.fn()`-wrapped so individual tests can override the return value for
// one call (`mockReturnValueOnce`) to simulate `createPlotlyOption` being
// invoked while the data-vis store is still under construction, when
// `storeToRefs` yields an object with no properties at all.
vi.mock('@/store/dataVisualization', () => ({
  useDataVisStore: vi.fn(() => ({
    qcDatastream,
    sourceContextDatastream,
    beginDate,
    endDate,
    selectedData,
    editSessionWindow,
  })),
}))

const isPlotPreview = ref(false)
const hiddenAxisIds = ref<Set<string>>(new Set())
const plotlyRef = ref<unknown>(null)
const editHistory = ref<unknown[]>([])

vi.mock('@/store/plotly', () => ({
  usePlotlyStore: () => ({
    hiddenAxisIds,
    plotlyRef,
    editHistory,
  }),
}))

vi.mock('@/store/userInterface', () => ({
  useUIStore: () => ({ isPlotPreview }),
}))

const applications: Array<{ qualifierId: string; index: number; appliedAt: string; appliedBy: string }> = []
const qualifierById: Record<string, { name: string; description: string }> = {}

vi.mock('@/store/qualifiers', () => ({
  QUALIFIER_TOOL_ENABLED: false,
  useQualifierStore: () => ({
    getApplicationsForDatastream: (_id: string) => applications,
    qualifierById,
  }),
}))

// operations.ts does not exist in wave 1. Stub it so options.ts can
// import fitXaxisToVisible/fitYaxisToVisible at test time.
vi.mock('@/utils/plotting/operations', () => ({
  fitXaxisToVisible: vi.fn(),
  fitYaxisToVisible: vi.fn(),
}))
vi.mock('../operations', () => ({
  fitXaxisToVisible: vi.fn(),
  fitYaxisToVisible: vi.fn(),
}))

// --- Tests --------------------------------------------------------------

import {
  COLORS,
  LABEL_COLORS,
  QUALIFIER_COLORS,
  SOURCE_CONTEXT_COLOR,
  labelColorFor,
  buildQualifierBand,
  createPlotlyOption,
  findGapIndices,
  insertGapBreaks,
  splitAroundWindow,
  bridgeAcrossWindow,
} from '../options'
import { useDataVisStore } from '@/store/dataVisualization'

const makeSeries = (overrides: Partial<Record<string, unknown>> = {}) => {
  const x = new Float64Array([1, 2, 3, 4, 5])
  const y = new Float64Array([10, 20, 30, 40, 50])
  return {
    id: 'series-1',
    name: 'Series 1',
    color: COLORS[1],
    yAxisLabel: 'y',
    data: {
      dataX: x,
      dataY: y,
      history: [],
    },
    ...overrides,
  } as any
}

describe('labelColorFor', () => {
  beforeEach(() => setActivePinia(createPinia()))

  it('returns the paired LABEL_COLOR for a known color', () => {
    expect(labelColorFor(COLORS[1])).toBe(LABEL_COLORS[1])
    expect(labelColorFor(COLORS[3])).toBe(LABEL_COLORS[3])
  })

  it('falls back to LABEL_COLORS[0] for an unknown color', () => {
    expect(labelColorFor('#not-a-color')).toBe(LABEL_COLORS[0])
  })
})

describe('color constants', () => {
  it('reads the design system data viz colors', () => {
    expect(COLORS[0]).toBe(hsDataVizColors.series[0])
    expect(COLORS).toEqual(hsDataVizColors.series)
    expect(LABEL_COLORS).toEqual(hsDataVizColors.label)
    expect(QUALIFIER_COLORS).toEqual(hsDataVizColors.qualifier)
    expect(SOURCE_CONTEXT_COLOR).toBe(hsDataVizColors.context)
  })

  it('COLORS has 9 entries and no duplicates', () => {
    expect(COLORS.length).toBe(9)
    expect(new Set(COLORS).size).toBe(COLORS.length)
  })

  it('LABEL_COLORS has 9 entries and no duplicates', () => {
    expect(LABEL_COLORS.length).toBe(9)
    expect(new Set(LABEL_COLORS).size).toBe(LABEL_COLORS.length)
  })

  it('QUALIFIER_COLORS has 8 entries and no duplicates', () => {
    expect(QUALIFIER_COLORS.length).toBe(8)
    expect(new Set(QUALIFIER_COLORS).size).toBe(QUALIFIER_COLORS.length)
  })
})

describe('buildQualifierBand', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    applications.length = 0
    for (const k of Object.keys(qualifierById)) delete qualifierById[k]
  })

  it('returns null when no qcDatastreamId', () => {
    const result = buildQualifierBand([makeSeries()], undefined, 0, '')
    expect(result).toBeNull()
  })

  it('returns null when the QC series is missing from seriesArray', () => {
    const result = buildQualifierBand([], 'missing', 0, '')
    expect(result).toBeNull()
  })

  it('returns null when there are no qualifier applications', () => {
    const result = buildQualifierBand([makeSeries({ id: 'qc' })], 'qc', 0, '')
    expect(result).toBeNull()
  })

  it('returns N traces for N distinct qualifier names and uses yaxis{N} axisKey', () => {
    qualifierById['q1'] = { name: 'A', description: 'alpha' }
    qualifierById['q2'] = { name: 'B', description: 'beta' }
    applications.push(
      { qualifierId: 'q1', index: 0, appliedAt: new Date().toISOString(), appliedBy: 'user' },
      { qualifierId: 'q2', index: 1, appliedAt: new Date().toISOString(), appliedBy: 'user' }
    )
    const result = buildQualifierBand([makeSeries({ id: 'qc' })], 'qc', 0, '')
    expect(result).not.toBeNull()
    expect(result!.traces.length).toBe(2)
    expect(result!.mainAxisBottom).toBe(0.14)
    expect(result!.axisKey).toMatch(/^yaxis\d+$/)
  })
})

describe('createPlotlyOption', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    qcDatastream.value = null
    sourceContextDatastream.value = null
    editSessionWindow.value = null
    beginDate.value = null
    endDate.value = null
    isPlotPreview.value = false
    hiddenAxisIds.value = new Set()
    plotlyRef.value = null
    applications.length = 0
    for (const k of Object.keys(qualifierById)) delete qualifierById[k]
  })

  it('returns a valid PlotlyChartOptions shape for an empty series array', () => {
    const opts = createPlotlyOption([])
    expect(Array.isArray(opts.traces)).toBe(true)
    expect(opts.traces.length).toBe(0)
    expect(opts.layout).toBeDefined()
    expect(opts.config).toBeDefined()
  })

  // An unlimited spike distance makes every hover that misses a point scan
  // every point of every trace.
  it('turns off the hover spike search', () => {
    const layout = createPlotlyOption([]).layout as Record<string, unknown>
    expect(layout.spikedistance).toBe(0)
  })

  it('draws no qualifier band while the qualifier tool is disabled', () => {
    qcDatastream.value = { id: 'qc' }
    qualifierById['q1'] = { name: 'A', description: 'alpha' }
    applications.push({ qualifierId: 'q1', index: 0, appliedAt: 't', appliedBy: 'u' })
    const opts = createPlotlyOption([makeSeries({ id: 'qc' })])
    expect(opts.traces.some((t: any) => t.name === 'A')).toBe(false)
  })

  it('assigns QC series to primary y (yaxis) and non-QC to yaxis2+', () => {
    qcDatastream.value = { id: 'qc' }
    const qc = makeSeries({ id: 'qc' })
    const other = makeSeries({ id: 'other', color: COLORS[2] })
    const opts = createPlotlyOption([qc, other])
    // Traces are reversed on output; find by id.
    const qcTrace = opts.traces.find((t: any) => t.id === 'qc') as any
    const otherTrace = opts.traces.find((t: any) => t.id === 'other') as any
    expect(qcTrace.yaxis).toBe('y')
    expect(otherTrace.yaxis).toBe('y2')
  })

  it('reverses trace order (last in seriesArray becomes first in traces)', () => {
    const a = makeSeries({ id: 'a' })
    const b = makeSeries({ id: 'b', color: COLORS[2] })
    const opts = createPlotlyOption([a, b])
    expect((opts.traces[0] as any).id).toBe('b')
    expect((opts.traces[1] as any).id).toBe('a')
  })

  it('omits select/lasso modebar buttons in the Select preview', () => {
    isPlotPreview.value = true
    const opts = createPlotlyOption([])
    const cfg = opts.config as any
    expect(cfg.displayModeBar).toBe(true)
    const flat = cfg.modeBarButtons.flat()
    expect(flat).not.toContain('select2d')
    expect(flat).not.toContain('lasso2d')
  })

  it('hides the modebar when the plot toolbar carries the tools', () => {
    isPlotPreview.value = false
    const cfg = createPlotlyOption([]).config as any
    expect(cfg.displayModeBar).toBe(false)
    expect(cfg.modeBarButtons).toBeUndefined()
  })

  it('hides non-QC axis when its id is in hiddenAxisIds', () => {
    qcDatastream.value = { id: 'qc' }
    hiddenAxisIds.value = new Set(['other'])
    const qc = makeSeries({ id: 'qc' })
    const other = makeSeries({ id: 'other', color: COLORS[2] })
    const opts = createPlotlyOption([qc, other])
    const layout = opts.layout as Record<string, any>
    expect(layout.yaxis2.visible).toBe(false)
  })

  it('emits a lines-only gap overlay when intendedSpacingMs is set', () => {
    // Spacing 1.5 → the [1,2,3,4,5] x grid (Δ=1) never exceeds, so the
    // overlay's x/y match the main trace verbatim, but the trace
    // pair is still emitted so the line-drawing path is exercised
    // regardless of whether real gaps are present.
    const qc = makeSeries({ id: 'qc', intendedSpacingMs: 1.5 })
    const opts = createPlotlyOption([qc])
    const main = opts.traces.find((t: any) => t.id === 'qc') as any
    const overlay = opts.traces.find(
      (t: any) => t._partOf === 'qc'
    ) as any
    expect(main.mode).toBe('markers')
    expect(overlay).toBeDefined()
    expect(overlay.mode).toBe('lines')
    expect(overlay.id).toBeUndefined()
    expect(overlay._isGapOverlay).toBe(true)
    expect(overlay.yaxis).toBe(main.yaxis)
    // No gap > 1.5 in the grid, so the overlay arrays match the main
    // arrays element-for-element.
    expect(Array.from(overlay.x as Float64Array)).toEqual([1, 2, 3, 4, 5])
  })

  it('inserts NaN-y break points in the overlay where gaps exceed the spacing', () => {
    const x = new Float64Array([0, 10, 20, 200, 210])
    const y = new Float64Array([1, 2, 3, 4, 5])
    const qc = makeSeries({
      id: 'qc',
      intendedSpacingMs: 15,
      data: { dataX: x, dataY: y, history: [] },
    })
    const opts = createPlotlyOption([qc])
    const overlay = opts.traces.find(
      (t: any) => t._partOf === 'qc'
    ) as any
    const oy = Array.from(overlay.y as Float64Array)
    // Exactly one gap (20 → 200), so exactly one NaN injected.
    expect(oy.filter((v) => Number.isNaN(v)).length).toBe(1)
    // Original samples preserved.
    expect(oy.filter((v) => !Number.isNaN(v))).toEqual([1, 2, 3, 4, 5])
  })

  it('omits the gap overlay when intendedSpacingMs is null/zero', () => {
    const a = makeSeries({ id: 'a', intendedSpacingMs: null })
    const b = makeSeries({ id: 'b', color: COLORS[2], intendedSpacingMs: 0 })
    const opts = createPlotlyOption([a, b])
    const overlays = opts.traces.filter((t: any) => t._isGapOverlay)
    expect(overlays.length).toBe(0)
    // Default mode for the series-without-cadence path is markers-only.
    const aTrace = opts.traces.find((t: any) => t.id === 'a') as any
    expect(aTrace.mode).toBe('markers')
  })

  it('keeps marker.opacity at 1 for scatter-only series even when density exceeds the fade threshold', () => {
    // Cadence-bearing series fade their markers past DENSITY_HIDE_MARKERS
    // because their gap-overlay line is still there to read. A scatter-
    // only series (`intendedSpacingMs == null`) has no line to fall back
    // to, so the initial paint must keep its markers fully opaque.
    const count = 3000 // > DENSITY_HIDE_MARKERS (2000)
    const x = new Float64Array(count)
    const y = new Float64Array(count)
    for (let i = 0; i < count; i++) {
      x[i] = i
      y[i] = i
    }
    beginDate.value = new Date(0)
    endDate.value = new Date(count)
    const scatter = makeSeries({
      id: 'scatter',
      intendedSpacingMs: null,
      data: { dataX: x, dataY: y, history: [] },
    })
    const opts = createPlotlyOption([scatter])
    const trace = opts.traces.find((t: any) => t.id === 'scatter') as any
    expect(trace.marker.opacity).toBe(1)
  })

  it('still fades line-backed series markers past the density threshold', () => {
    // Regression guard for the scatter-only exemption: cadence-bearing
    // series must keep the existing behaviour.
    qcDatastream.value = { id: 'qc' }
    const count = 3000
    const x = new Float64Array(count)
    const y = new Float64Array(count)
    for (let i = 0; i < count; i++) {
      x[i] = i
      y[i] = i
    }
    beginDate.value = new Date(0)
    endDate.value = new Date(count)
    const qc = makeSeries({
      id: 'qc',
      intendedSpacingMs: 1.5,
      data: { dataX: x, dataY: y, history: [] },
    })
    const opts = createPlotlyOption([qc])
    const main = opts.traces.find((t: any) => t.id === 'qc') as any
    expect(main.marker.opacity).toBe(0)
  })

  it('colors the QC selection with the data-viz selection role', () => {
    qcDatastream.value = { id: 'qc' }
    const opts = createPlotlyOption([makeSeries({ id: 'qc' })])
    const qc = opts.traces.find((t: any) => t.id === 'qc') as any
    expect(qc.selected.marker.color).toBe(hsDataVizColors.selection)
  })

  it('puts the first series on the primary axis when nothing is being edited', () => {
    const a = makeSeries({ id: 'a' })
    const b = makeSeries({ id: 'b', color: COLORS[2] })
    const opts = createPlotlyOption([a, b])
    expect((opts.traces.find((t: any) => t.id === 'a') as any).yaxis).toBe('y')
    expect((opts.traces.find((t: any) => t.id === 'b') as any).yaxis).toBe('y2')
  })

  it('shows a selection only on the QC trace', () => {
    qcDatastream.value = { id: 'qc' }
    const opts = createPlotlyOption([
      makeSeries({ id: 'qc' }),
      makeSeries({ id: 'other', color: COLORS[1] }),
    ])
    const qc = opts.traces.find((t: any) => t.id === 'qc') as any
    const other = opts.traces.find((t: any) => t.id === 'other') as any
    expect(qc.selected.marker).toEqual({ color: expect.any(String), opacity: 1 })
    expect(other.selected).toEqual({ marker: { opacity: 0 } })
    expect(other.unselected).toEqual({ marker: { opacity: other.marker.opacity } })
  })

  it('draws the source on the edit axis in grey, without its own axis', () => {
    qcDatastream.value = { id: 'qc' }
    sourceContextDatastream.value = { id: 'src' }
    const opts = createPlotlyOption([
      makeSeries({ id: 'qc' }),
      makeSeries({ id: 'src', color: COLORS[3] }),
      makeSeries({ id: 'other', color: COLORS[2] }),
    ])
    const src = opts.traces.find((t: any) => t.id === 'src') as any
    expect(src.yaxis).toBe('y')
    expect(src.marker.color).toBe(SOURCE_CONTEXT_COLOR)
    expect(src.selected).toEqual({ marker: { opacity: 0 } })
    expect((opts.traces.find((t: any) => t.id === 'other') as any).yaxis).toBe('y2')
    expect((opts.layout as any).yaxis3).toBeUndefined()
  })

  it('paints the source under the edit trace', () => {
    qcDatastream.value = { id: 'qc' }
    sourceContextDatastream.value = { id: 'src' }
    const opts = createPlotlyOption([makeSeries({ id: 'qc' }), makeSeries({ id: 'src' })])
    const ids = opts.traces.map((t: any) => t.id).filter(Boolean)
    expect(ids.indexOf('src')).toBeLessThan(ids.indexOf('qc'))
  })

  it('draws the edit target as one piece in the QC colour', () => {
    qcDatastream.value = { id: 'qc' }
    editSessionWindow.value = { begin: new Date(2), end: new Date(4) }
    const opts = createPlotlyOption([makeSeries({ id: 'qc', intendedSpacingMs: 1.5 })])
    const main = opts.traces.find((t: any) => t.id === 'qc') as any
    const overlays = opts.traces.filter((t: any) => t._partOf === 'qc') as any[]
    expect(main.marker.color).toBe(COLORS[0])
    expect(Array.from(main.x)).toEqual([1, 2, 3, 4, 5])
    expect(overlays.map((t) => t.line.color)).toEqual([COLORS[0]])
  })

  it('draws the source around the session window, leaving a gap', () => {
    qcDatastream.value = { id: 'qc' }
    sourceContextDatastream.value = { id: 'src' }
    editSessionWindow.value = { begin: new Date(2), end: new Date(4) }
    const src = makeSeries({ id: 'src', intendedSpacingMs: 1.5 })
    const opts = createPlotlyOption([makeSeries({ id: 'qc' }), src])
    const main = opts.traces.find((t: any) => t.id === 'src') as any
    const parts = opts.traces.filter((t: any) => t._partOf === 'src') as any[]
    const points = parts.filter((t) => !t._isGapOverlay)
    const lines = parts.filter((t) => t._isGapOverlay)

    expect(Array.from(main.x)).toEqual([1])
    expect(points.map((t) => Array.from(t.x))).toEqual([[5]])
    expect(points[0].id).toBeUndefined()
    expect(points[0].marker.color).toBe(SOURCE_CONTEXT_COLOR)
    // Reversed: the bridge to the edit target (whose points 1..5 sit a
    // step from each piece), then the after and before pieces.
    expect(lines.map((t) => Array.from(t.x))).toEqual([[1, 1, 3, 5, 5], [5], [1]])
    expect(lines.every((t) => t.line.color === SOURCE_CONTEXT_COLOR)).toBe(true)
    // Views of the record, not copies.
    expect(main.x.buffer).toBe(src.data.dataX.buffer)
    expect(points[0].y.buffer).toBe(src.data.dataY.buffer)
  })

  it('keeps the source trace count when there is no window yet', () => {
    qcDatastream.value = { id: 'qc' }
    sourceContextDatastream.value = { id: 'src' }
    const opts = createPlotlyOption([
      makeSeries({ id: 'qc' }),
      makeSeries({ id: 'src', intendedSpacingMs: 1.5 }),
    ])
    const main = opts.traces.find((t: any) => t.id === 'src') as any
    const parts = opts.traces.filter((t: any) => t._partOf === 'src') as any[]
    expect(Array.from(main.x)).toEqual([1, 2, 3, 4, 5])
    // Bridge, after line, before line, after points.
    expect(parts.map((t) => t.x.length)).toEqual([2, 0, 5, 0])
  })

  it('draws no shapes', () => {
    qcDatastream.value = { id: 'qc' }
    editSessionWindow.value = { begin: new Date(2), end: new Date(4) }
    const opts = createPlotlyOption([makeSeries({ id: 'qc' })])
    expect((opts.layout as any).shapes).toBeUndefined()
  })

  it('does not throw when called during store setup, before the data-vis refs exist', () => {
    // Regression: `usePlotlyStore` seeds `plotlyOptions` with
    // `createPlotlyOption([])` while its own store setup runs, at which
    // point `useDataVisStore()` can still be under construction.
    // `storeToRefs` on that in-progress store yields an object with no
    // properties, so every destructured ref is `undefined` rather than a
    // ref holding `null`.
    vi.mocked(useDataVisStore).mockReturnValueOnce({} as any)

    let opts: ReturnType<typeof createPlotlyOption> | undefined
    expect(() => {
      opts = createPlotlyOption([])
    }).not.toThrow()

    expect(opts!.traces).toEqual([])
    expect(opts!.layout).toBeDefined()
    expect(opts!.config).toBeDefined()
  })
})

describe('snapshot series axes', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    qcDatastream.value = { id: 'ds-a' }
    beginDate.value = new Date(0)
    endDate.value = new Date(10)
    hiddenAxisIds.value = new Set()
  })

  const snapshot = {
    sessionId: 'sess-1',
    sessionLabel: 'March backfill',
    opIndex: 0,
    opCount: 1,
    opName: 'Fill Gaps',
    createdAt: '2026-01-01T00:00:00Z',
  }

  // Its own axis is what lets the user shift a snapshot to line it up
  // against the QC target.
  it('gives a snapshot its own axis, like any other non-QC series', () => {
    const qc = makeSeries({ id: 'ds-a' })
    const snap = makeSeries({ id: 'snap:sess-1:0', snapshot })

    const opts = createPlotlyOption([qc, snap])

    const trace = opts.traces.find((t: any) => t.id === 'snap:sess-1:0') as any
    expect(trace.yaxis).toBe('y2')
    expect((opts.layout as any).yaxis2).toBeDefined()
  })

  it('keeps the snapshot line colour rather than the QC black', () => {
    const qc = makeSeries({ id: 'ds-a' })
    const snap = makeSeries({ id: 'snap:sess-1:0', color: COLORS[2], snapshot })

    const opts = createPlotlyOption([qc, snap])

    const trace = opts.traces.find((t: any) => t.id === 'snap:sess-1:0') as any
    expect(trace.marker.color).toBe(COLORS[2])
    expect(trace.selected).toEqual({ marker: { opacity: 0 } })
  })

  it('numbers each series axis in turn when a snapshot is present', () => {
    const qc = makeSeries({ id: 'ds-a' })
    const snap = makeSeries({ id: 'snap:sess-1:0', snapshot })
    const other = makeSeries({ id: 'ds-b' })

    const opts = createPlotlyOption([qc, snap, other])

    const trace = opts.traces.find((t: any) => t.id === 'ds-b') as any
    expect(trace.yaxis).toBe('y3')
    expect((opts.layout as any).yaxis3).toBeDefined()
  })

  it('honours the axis toggle on a snapshot row', () => {
    hiddenAxisIds.value = new Set(['snap:sess-1:0'])
    const qc = makeSeries({ id: 'ds-a' })
    const snap = makeSeries({ id: 'snap:sess-1:0', snapshot })

    const opts = createPlotlyOption([qc, snap])

    expect((opts.layout as any).yaxis2.visible).toBe(false)
  })
})

describe('findGapIndices', () => {
  it('returns an empty array when no consecutive points exceed the threshold', () => {
    expect(findGapIndices([0, 1, 2, 3], 1.5)).toEqual([])
  })

  it('returns an empty array for arrays with fewer than 2 points', () => {
    expect(findGapIndices([], 1)).toEqual([])
    expect(findGapIndices([42], 1)).toEqual([])
  })

  it('flags the index of each point that follows an oversized gap', () => {
    // Gap 100→200 is 100 > 50, gap 250→500 is 250 > 50.
    expect(findGapIndices([100, 200, 250, 500], 50)).toEqual([1, 3])
  })

  it('uses strict greater-than (gap exactly equal to threshold is not a break)', () => {
    expect(findGapIndices([0, 10, 20], 10)).toEqual([])
  })
})

describe('insertGapBreaks', () => {
  it('returns the originals unchanged when there are no gaps', () => {
    const x = new Float64Array([1, 2, 3])
    const y = new Float64Array([10, 20, 30])
    const out = insertGapBreaks(x, y, [])
    expect(out.x).toBe(x)
    expect(out.y).toBe(y)
  })

  it('inserts (midpoint, NaN) at each gap index', () => {
    const x = [0, 10, 100, 110]
    const y = [1, 2, 3, 4]
    const out = insertGapBreaks(x, y, [2])
    expect(Array.from(out.x as Float64Array)).toEqual([0, 10, 55, 100, 110])
    const ys = Array.from(out.y as Float64Array)
    expect(ys[0]).toBe(1)
    expect(ys[1]).toBe(2)
    expect(Number.isNaN(ys[2])).toBe(true)
    expect(ys[3]).toBe(3)
    expect(ys[4]).toBe(4)
  })

  it('handles multiple gaps in order', () => {
    const x = [0, 10, 100, 200, 1000]
    const y = [1, 2, 3, 4, 5]
    const out = insertGapBreaks(x, y, [2, 4])
    const xs = Array.from(out.x as Float64Array)
    expect(xs.length).toBe(x.length + 2)
    // Two NaN-y break points, one per gap.
    const ys = Array.from(out.y as Float64Array)
    expect(ys.filter((v) => Number.isNaN(v)).length).toBe(2)
  })
})

describe('splitAroundWindow', () => {
  const line = {
    x: new Float64Array([1, 2, 3, 4, 5]),
    y: new Float64Array([10, 20, 30, 40, 50]),
  }
  const xs = (l: { x: ArrayLike<number> }) => Array.from(l.x)

  it('drops the points inside the window, bounds included', () => {
    const { before, after } = splitAroundWindow(line, { begin: 2, end: 4 })
    expect([xs(before), xs(after)]).toEqual([[1], [5]])
  })

  it('leaves before empty when the window starts the data', () => {
    const { before, after } = splitAroundWindow(line, { begin: 0, end: 3 })
    expect([xs(before), xs(after)]).toEqual([[], [4, 5]])
  })

  it('leaves after empty when the window ends the data', () => {
    const { before, after } = splitAroundWindow(line, { begin: 3, end: 9 })
    expect([xs(before), xs(after)]).toEqual([[1, 2], []])
  })

  it('keeps every point around a window that holds none', () => {
    const { before, after } = splitAroundWindow(line, { begin: 3.2, end: 3.8 })
    expect([xs(before), xs(after)]).toEqual([[1, 2, 3], [4, 5]])
  })

  it('keeps the whole line in before without a window', () => {
    const { before, after } = splitAroundWindow(line, null)
    expect([xs(before), xs(after)]).toEqual([[1, 2, 3, 4, 5], []])
  })

  it('slices plain arrays too', () => {
    const { after } = splitAroundWindow({ x: [1, 2, 3], y: [4, 5, 6] }, { begin: 1, end: 2 })
    expect(Array.from(after.y)).toEqual([6])
  })
})

describe('bridgeAcrossWindow', () => {
  const before = { x: [1, 2], y: [10, 20] }
  const after = { x: [8, 9], y: [80, 90] }
  const target = { x: [3, 7], y: [31, 71] }

  it('joins the context to the edit target at both window edges', () => {
    const { x, y } = bridgeAcrossWindow(before, after, target, 1)
    expect(x).toEqual([2, 3, 5, 7, 8])
    expect(y.slice(0, 2)).toEqual([20, 31])
    expect(Number.isNaN(y[2])).toBe(true)
    expect(y.slice(3)).toEqual([71, 80])
  })

  it('leaves a step wider than the cadence open', () => {
    expect(bridgeAcrossWindow(before, after, { x: [5, 7], y: [0, 0] }, 1).x).toEqual([7, 8])
  })

  it('draws nothing without an edit target or context', () => {
    expect(bridgeAcrossWindow(before, after, { x: [], y: [] }, 1).x).toEqual([])
    expect(bridgeAcrossWindow({ x: [], y: [] }, { x: [], y: [] }, target, 1).x).toEqual([])
  })
})
