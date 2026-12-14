import { usePlotlyStore } from '@/store/plotly'
import { GraphSeries } from '@/types'
import Plotly from 'plotly.js-dist'
import type {
  Config,
  Data,
  Layout,
  LayoutAxis,
  PlotData,
  PlotlyHTMLElement,
} from 'plotly.js-dist'
import { storeToRefs } from 'pinia'
import { useDataVisStore } from '@/store/dataVisualization'
import { QUALIFIER_TOOL_ENABLED, useQualifierStore } from '@/store/qualifiers'
import { useUIStore } from '@/store/userInterface'
import { findFirstGreaterOrEqual, findLastLessOrEqual } from '@uwrl/qc-utils'
import { DENSITY_HIDE_MARKERS, Y_AXIS_KEY_RE } from './internal'
import { formatDateTime } from '@/utils/time'
import { fromPlot, plotCoordToDate, plotX, toPlotDate, toPlotX } from './plotTime'
import { undoZoom, redoZoom } from './zoom'
import { fitXaxisToVisible, fitYaxisToVisible } from './operations'

/**
 * Return type of `createPlotlyOption`. Plan 03-03 will reuse this shape
 * via the store's `plotlyOptions` ref so the QC app's chart options carry
 * Plotly types end-to-end.
 */
export interface PlotlyChartOptions {
  traces: Data[]
  layout: Partial<Layout>
  config: Partial<Config>
}

/**
 * Application-level trace shape: `Plotly.PlotData` plus a few QC-app-specific
 * fields (`id`, `showLegend`, custom `selected`) that the seam attaches before
 * handing the trace to Plotly.
 */
export type AppPlotlyTrace = Partial<PlotData> & {
  id?: string
  showLegend?: boolean
  selected?: { marker: { color: string; opacity?: number } }
  unselected?: { marker: { opacity?: number } }
  /**
   * Index into the full `ObservationRecord` arrays where the windowed
   * trace slice starts.
   */
  _windowStartIdx?: number
  /**
   * Marks a lines-only companion trace that exists to break the rendered
   * line at gaps wider than the source datastream's intended cadence.
   * The main trace it shadows stays selectable and keeps stable indices;
   * the overlay carries no `id` so the selection lookup ignores it.
   */
  _isGapOverlay?: boolean
  /**
   * Datastream id of the series a companion trace belongs to: a gap
   * overlay, or the points of the source's piece after the session window.
   * Lets visibility toggles and replot-state carries route to every trace
   * of the series even though only the main trace exposes the public `id`.
   */
  _partOf?: string
}

/**
 * Re-export of `Plotly.PlotlyHTMLElement` so callers can type their
 * `plotlyRef` without importing `plotly.js-dist` directly.
 */
export type AppPlotlyHTMLElement = PlotlyHTMLElement

/**
 * One right-side y-axis's data for the chip overlay in `Plot.vue`.
 */
export type AxisChip = {
  id: string
  lineX: number
  graphWidth: number
  title: string
  color: string
  /** Which side of the plot the axis sits on. Plot.vue uses this to
   *  stack same-side chips vertically without left- and right-side
   *  chips offsetting each other (they don't overlap horizontally). */
  side: 'left' | 'right'
  /** Visual stacking index within the chip's side, used as
   *  `--chip-idx` in Plot.vue's CSS. */
  chipIdx: number
}

// Slot 0 is reserved for the QC datastream (dark grey so it stands out
// from the lighter non-QC companions). Slots 1..8 are the light half
// of d3's category20 with red and pink removed.
export const COLORS = [
  '#3f3f3f', // QC: medium grey
  '#aec7e8', // light blue
  '#ffbb78', // light orange
  '#98df8a', // light green
  '#c5b0d5', // light purple
  '#c49c94', // light brown
  '#c7c7c7', // light gray
  '#dbdb8d', // light olive
  '#9edae5', // light cyan
]

let emphasizePrimary = false

/** Draw the primary series in its label color when nothing is being edited (the embedded viewer). */
export function setEmphasizePrimary(on: boolean): void {
  emphasizePrimary = on
}

// Darkened companion palette used for tick labels and axis titles.
export const LABEL_COLORS = [
  '#3f3f3f', // QC: dark grey (unchanged)
  '#1f77b4', // blue
  '#c06a00', // orange
  '#208020', // green
  '#7a4da3', // purple
  '#8c564b', // brown
  '#707070', // grey
  '#8a8c14', // olive
  '#117a85', // cyan
]

// Read-only raw-source context drawn around the edit target while editing.
export const SOURCE_CONTEXT_COLOR = '#cfcfcf'
export const SOURCE_CONTEXT_LABEL_COLOR = '#616161'

export type EditWindow = { begin: number; end: number }

export const toEditWindow = (
  w: { begin: Date; end: Date } | null | undefined
): EditWindow | null =>
  w ? { begin: w.begin.getTime(), end: w.end.getTime() } : null

export type Line = { x: ArrayLike<number>; y: ArrayLike<number> }

const view = (a: ArrayLike<number>, start: number, stop: number) =>
  ArrayBuffer.isView(a)
    ? (a as Float64Array).subarray(start, stop)
    : Array.prototype.slice.call(a, start, stop)

/**
 * The parts of a sorted line before and after the window, as views of the
 * same buffers, leaving a gap where the window is. With no window `before`
 * is the whole line and `after` is empty.
 */
export const splitAroundWindow = (
  line: Line,
  w: EditWindow | null
): { before: Line; after: Line } => {
  const n = line.x.length
  const xs = line.x as number[]
  const start = w ? findFirstGreaterOrEqual(xs, w.begin) : n
  const stop = w ? findLastLessOrEqual(xs, w.end) + 1 : n
  const slice = (from: number, to: number): Line => ({
    x: view(line.x, from, to),
    y: view(line.y, from, to),
  })
  return { before: slice(0, start), after: slice(Math.max(stop, start), n) }
}

/**
 * The segments joining the source's context to the edit target across the
 * window edges: before's last point to the target's first, and the target's
 * last to after's first. A step wider than `maxGapMs` is a real gap and
 * stays open, as it does inside the lines. NaN-y breaks keep the two
 * segments apart.
 */
export const bridgeAcrossWindow = (
  before: Line,
  after: Line,
  target: Line,
  maxGapMs: number
): { x: number[]; y: number[] } => {
  const x: number[] = []
  const y: number[] = []
  const n = target.x.length
  const join = (x0: number, y0: number, x1: number, y1: number) => {
    if (x1 - x0 > maxGapMs) return
    if (x.length) {
      x.push((x[x.length - 1]! + x0) / 2)
      y.push(NaN)
    }
    x.push(x0, x1)
    y.push(y0, y1)
  }
  const b = before.x.length - 1
  if (b >= 0 && n) {
    join(
      before.x[b] as number,
      before.y[b] as number,
      target.x[0] as number,
      target.y[0] as number
    )
  }
  if (after.x.length && n) {
    join(
      target.x[n - 1] as number,
      target.y[n - 1] as number,
      after.x[0] as number,
      after.y[0] as number
    )
  }
  return { x, y }
}

/** Companion text colour for a `COLORS[i]` line; falls back to QC grey. */
export const labelColorFor = (lineColor: string): string => {
  const idx = COLORS.indexOf(lineColor)
  // Both array indices land on entries defined above; the non-null
  // assertions keep noUncheckedIndexedAccess quiet without inventing
  // a runtime fallback for a guaranteed-defined position.
  return idx >= 0 ? LABEL_COLORS[idx]! : LABEL_COLORS[0]!
}

/** Left-side primary-axis chrome shared by the edit target and the first
 *  Select-view series. Title is omitted on purpose: the horizontal chip
 *  rendered above the plot (Plot.vue) replaces Plotly's vertical title. */
const primaryAxis = (
  tickColor: string,
  lineColor: string
): Partial<LayoutAxis> => ({
  title: undefined,
  tickfont: { color: tickColor },
  side: 'left',
  showline: true,
  linecolor: lineColor,
  automargin: true,
  tickformat: '~s',
})

/**
 * Indices `i` (i >= 1) where `x[i] - x[i-1] > thresholdMs`: every spot
 * where a synthetic break should be inserted to disconnect the rendered
 * line. Callers pass `intendedSpacingMs`; a strict `>` matches "wider
 * than the intended cadence" without flagging cadence-tight points.
 */
export const findGapIndices = (
  x: ArrayLike<number>,
  thresholdMs: number
): number[] => {
  const gaps: number[] = []
  for (let i = 1; i < x.length; i++) {
    if ((x[i] as number) - (x[i - 1] as number) > thresholdMs) gaps.push(i)
  }
  return gaps
}

/**
 * Return a copy of `x`/`y` with a synthetic NaN-y break point inserted
 * at the midpoint of each gap in `gaps`. Numeric `x` is preserved so
 * `findFirstGreaterOrEqual` keeps working on the overlay; NaN `y`
 * is what Plotly uses to disconnect the line. Returns the originals
 * unchanged when `gaps` is empty so the caller can keep the existing
 * typed-array views.
 */
export const insertGapBreaks = (
  x: ArrayLike<number>,
  y: ArrayLike<number>,
  gaps: number[]
): { x: ArrayLike<number>; y: ArrayLike<number> } => {
  if (!gaps.length) return { x, y }
  const newLen = x.length + gaps.length
  const newX = new Float64Array(newLen)
  const newY = new Float64Array(newLen)
  let g = 0
  let dst = 0
  for (let i = 0; i < x.length; i++) {
    if (g < gaps.length && gaps[g] === i) {
      newX[dst] = ((x[i - 1] as number) + (x[i] as number)) / 2
      newY[dst] = NaN
      dst++
      g++
    }
    newX[dst] = x[i] as number
    newY[dst] = y[i] as number
    dst++
  }
  return { x: newX, y: newY }
}

// Colour palette for qualifier-flag markers along the bottom of the plot.
// Reds and pinks are deliberately excluded; red is reserved for point
// selection.
export const QUALIFIER_COLORS = [
  '#ff7f0e', // orange
  '#2ca02c', // green
  '#9467bd', // purple
  '#17becf', // teal
  '#bcbd22', // olive
  '#8c564b', // brown
  '#1f77b4', // blue
  '#7f7f7f', // grey
]

const iconRescaleY = {
  width: 500,
  height: 600,
  path: 'M182.6 9.4c-12.5-12.5-32.8-12.5-45.3 0l-96 96c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0L128 109.3l0 293.5L86.6 361.4c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3l96 96c12.5 12.5 32.8 12.5 45.3 0l96-96c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0L192 402.7l0-293.5 41.4 41.4c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3l-96-96z',
}
// Horizontal double-arrow (FontAwesome `arrows-alt-h`).
const iconRescaleX = {
  width: 512,
  height: 512,
  path: 'M502.6 278.6c12.5-12.5 12.5-32.8 0-45.3l-96-96c-12.5-12.5-32.8-12.5-45.3 0s-12.5 32.8 0 45.3L402.7 224 109.3 224l41.4-41.4c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0l-96 96c-12.5 12.5-12.5 32.8 0 45.3l96 96c12.5 12.5 32.8 12.5 45.3 0s12.5-32.8 0-45.3L109.3 288l293.5 0-41.4 41.4c-12.5 12.5-12.5 32.8 0 45.3s32.8 12.5 45.3 0l96-96z',
}

const iconUndoZoom = {
  width: 512,
  height: 512,
  path: 'M125.7 160l50.3 0c17.7 0 32 14.3 32 32s-14.3 32-32 32L48 224c-17.7 0-32-14.3-32-32L16 64c0-17.7 14.3-32 32-32s32 14.3 32 32l0 51.2L97.6 97.6c87.5-87.5 229.3-87.5 316.8 0s87.5 229.3 0 316.8s-229.3 87.5-316.8 0c-12.5-12.5-12.5-32.8 0-45.3s32.8-12.5 45.3 0c62.5 62.5 163.8 62.5 226.3 0s62.5-163.8 0-226.3s-163.8-62.5-226.3 0L125.7 160z',
}
const iconRedoZoom = {
  width: 512,
  height: 512,
  path: 'M386.3 160L336 160c-17.7 0-32 14.3-32 32s14.3 32 32 32l128 0c17.7 0 32-14.3 32-32l0-128c0-17.7-14.3-32-32-32s-32 14.3-32 32l0 51.2L414.4 97.6c-87.5-87.5-229.3-87.5-316.8 0s-87.5 229.3 0 316.8s229.3 87.5 316.8 0c12.5-12.5 12.5-32.8 0-45.3s-32.8-12.5-45.3 0c-62.5 62.5-163.8 62.5-226.3 0s-62.5-163.8 0-226.3s163.8-62.5 226.3 0L386.3 160z',
}

/**
 * Modebar handler for the custom Reset Axes button. Computes the X
 * data extent directly from the live traces and pins the X axis to
 * it; for Y axes (which fit per-axis to the traces actually attached
 * to them, no global pooling) it falls back to Plotly's autorange.
 *
 * Why not just `xaxis.autorange: true`? Plotly's date-axis autorange
 * was observed to occasionally resolve to a ~1-year default window
 * instead of the data extent (symptom: ticks vanish; the next pan
 * snaps the axis into year 2000). Reading `trace.x` ourselves makes
 * the result deterministic.
 */
const resetAxesClick = (gd: unknown): void => {
  const root = gd as
    | {
        _fullLayout?: Record<string, unknown>
        data?: Array<{ x?: ArrayLike<number | string> }>
      }
    | null
  const fl = root?._fullLayout
  if (!root || !fl) return


  // Series are time-sorted, so first + last give the per-trace
  // extent in O(1). Min/max across all visible traces.
  let xMin = Infinity
  let xMax = -Infinity
  for (const t of root.data ?? []) {
    if (!t?.x?.length) continue
    // Only the ends: the series is time-sorted.
    const ends = plotX([
      (t.x as ArrayLike<number>)[0]!,
      (t.x as ArrayLike<number>)[t.x.length - 1]!,
    ])
    const first = ends[0]!
    const last = ends[1]!
    if (Number.isFinite(first) && first < xMin) xMin = first
    if (Number.isFinite(last) && last > xMax) xMax = last
  }

  const update: Record<string, boolean | [string, string]> = {}
  if (Number.isFinite(xMin) && Number.isFinite(xMax) && xMin < xMax) {
    update['xaxis.range'] = [plotCoordToDate(xMin), plotCoordToDate(xMax)]
    update['xaxis.autorange'] = false
  } else {
    update['xaxis.autorange'] = true
  }
  for (const key of Object.keys(fl)) {
    if (Y_AXIS_KEY_RE.test(key)) update[`${key}.autorange`] = true
  }
  void Plotly.relayout(gd as Plotly.Root, update as unknown as Partial<Layout>)
}

// House icon for the custom Reset Axes button. FontAwesome `home`.
const iconReset = {
  width: 576,
  height: 512,
  path: 'M575.8 255.5c0 18-15 32.1-32 32.1l-32 0 .7 160.2c0 2.7-.2 5.4-.5 8.1l0 16.2c0 22.1-17.9 40-40 40l-16 0c-1.1 0-2.2 0-3.3-.1c-1.4 .1-2.8 .1-4.2 .1L416 512l-24 0c-22.1 0-40-17.9-40-40l0-24 0-64c0-17.7-14.3-32-32-32l-64 0c-17.7 0-32 14.3-32 32l0 64 0 24c0 22.1-17.9 40-40 40l-24 0-31.9 0c-1.5 0-3-.1-4.5-.2c-1.2 .1-2.4 .2-3.6 .2l-16 0c-22.1 0-40-17.9-40-40l0-112c0-.9 0-1.9 .1-2.8l0-69.7-32 0c-18 0-32-14-32-32.1c0-9 3-17 10-24L266.4 8c7-7 15-8 22-8s15 2 21 7L564.8 231.5c8 7 12 15 11 24z',
}

/**
 * Collects qualifier applications for the QC datastream and emits a dedicated
 * band of scatter traces (one per unique qualifier name) at the bottom of the
 * plot. Returns null when there is nothing to render.
 */
function buildQualifierBand(
  seriesArray: GraphSeries[],
  qcDatastreamId: string | undefined,
  nonQcCounter: number,
  qcAxisSuffix: string | number
): {
  traces: AppPlotlyTrace[]
  axis: Partial<LayoutAxis>
  axisKey: string
  mainAxisBottom: number
} | null {
  if (!qcDatastreamId) return null

  const qcSeries = seriesArray.find((s) => s.id === qcDatastreamId)
  if (!qcSeries) return null

  const xData = qcSeries.data?.dataX as ArrayLike<number> | undefined
  if (!xData || !xData.length) return null

  const qualifierStore = useQualifierStore()
  const applications = qualifierStore.getApplicationsForDatastream(qcDatastreamId)
  if (!applications.length) return null

  // Group applications by qualifier name.
  const byName = new Map<
    string,
    Array<{ index: number; appliedAt: string; appliedBy: string; description: string }>
  >()
  for (const a of applications) {
    const q = qualifierStore.qualifierById[a.qualifierId]
    if (!q) continue
    const arr = byName.get(q.name) ?? []
    arr.push({
      index: a.index,
      appliedAt: a.appliedAt,
      appliedBy: a.appliedBy,
      description: q.description,
    })
    byName.set(q.name, arr)
  }
  if (!byName.size) return null

  const names = Array.from(byName.keys()).sort()
  const qualAxisNum =
    typeof qcAxisSuffix === 'number'
      ? qcAxisSuffix + 1
      : nonQcCounter > 0
        ? nonQcCounter + 2
        : 2
  const qualAxisName = `y${qualAxisNum}`
  const qualAxisKey = `yaxis${qualAxisNum}`

  const bandTop = 0.1
  const mainAxisBottom = 0.14

  const traces: AppPlotlyTrace[] = names.map((name, row) => {
    const entries = byName.get(name)!
    const xs: number[] = []
    const ys: number[] = []
    const texts: string[] = []
    for (const e of entries) {
      const x = xData[e.index]
      if (x == null || Number.isNaN(x)) continue
      xs.push(x as number)
      ys.push(row)
      const ms = new Date(e.appliedAt).getTime()
      const when = isNaN(ms) ? e.appliedAt : formatDateTime(ms)
      texts.push(
        `<b>${name}</b>${e.description ? ': ' + e.description : ''}` +
        `<br>Applied: ${when}` +
        `<br>By: ${e.appliedBy}`
      )
    }
    const color = QUALIFIER_COLORS[row % QUALIFIER_COLORS.length]
    return {
      x: xs,
      y: ys,
      yaxis: qualAxisName,
      type: 'scatter',
      mode: 'markers',
      name,
      showLegend: false,
      marker: {
        color,
        symbol: 'square',
        size: 10,
      },
      text: texts,
      hovertemplate: '%{text}<extra></extra>',
    } as AppPlotlyTrace
  })

  const axis: Partial<LayoutAxis> = {
    domain: [0, bandTop],
    range: [-0.5, names.length - 0.5],
    tickmode: 'array',
    tickvals: names.map((_, i) => i),
    ticktext: names,
    tickfont: { size: 10 },
    showgrid: false,
    zeroline: false,
    fixedrange: true,
    side: 'left',
    anchor: 'x',
  }

  return { traces, axis, axisKey: qualAxisKey, mainAxisBottom }
}

export { buildQualifierBand }

export const createPlotlyOption = (
  seriesArray: GraphSeries[]
): PlotlyChartOptions => {
  const {
    qcDatastream,
    sourceContextDatastream,
    beginDate,
    endDate,
    editSessionWindow,
  } = storeToRefs(useDataVisStore())
  const { hiddenAxisIds, hiddenTraceIds, plotlyRef } = storeToRefs(
    usePlotlyStore()
  )
  const { isPlotPreview } = storeToRefs(useUIStore())
  const isPreview = isPlotPreview?.value ?? false
  const hiddenAxes = hiddenAxisIds?.value ?? new Set<string>()
  const hiddenTraces = hiddenTraceIds?.value ?? new Set<string>()

  // Density range for pre-seeding marker opacity.
  const live = (plotlyRef?.value as unknown as { layout?: Partial<Layout> } | null)
    ?.layout?.xaxis?.range as Array<string | number> | undefined
  // `live` is `Array<string | number>` after the cast above; under
  // noUncheckedIndexedAccess the index access returns `… | undefined`,
  // so guard before parsing. Falling through to the date-pickers'
  // range is the correct seed when the live range hasn't been
  // populated yet (fresh plot).
  const liveStart = live?.[0]
  const liveEnd = live?.[1]
  const densityStart = liveStart !== undefined
    ? fromPlot(liveStart)
    : Number(beginDate?.value?.getTime?.())
  const densityEnd = liveEnd !== undefined
    ? fromPlot(liveEnd)
    : Number(endDate?.value?.getTime?.())
  const densityRangeValid =
    Number.isFinite(densityStart) && Number.isFinite(densityEnd)

  const editWindow = toEditWindow(editSessionWindow?.value)

  const traces: AppPlotlyTrace[] = []
  const yaxis: Partial<Layout> = {}

  let maxDatetime = -Infinity
  let minDatetime = Infinity

  // Axis-naming scheme:
  //   yaxis       (no suffix, primary)      : the edit target while editing
  //                                            (its raw source shares this
  //                                            axis, drawn under it), or the
  //                                            first series in Select
  //   yaxis2, yaxis3, … (overlaying, right) : every other series
  let nonQcAxisCount = 0
  let visibleNonQcCount = 0
  let primaryAssigned = false

  seriesArray.forEach((s) => {
    const color = s.color ?? COLORS[1]
    // The ObservationRecord is already sliced to [beginDate, endDate] by
    // the observations store (`applyWindow`), so the trace draws it directly.
    const xData = s.data?.dataX
    const yData = s.data?.dataY

    if (xData?.length) {
      const xDataStart = xData[0] as number
      const xDataEnd = xData[xData.length - 1] as number

      maxDatetime = Math.max(xDataEnd, maxDatetime)
      minDatetime = Math.min(xDataStart, minDatetime)
    }

    const editId = qcDatastream?.value?.id
    const isQc = !!editId && s.id === editId
    const isSource = !!editId && s.id === sourceContextDatastream?.value?.id
    // Without an edit target the first series owns the primary axis.
    const isPrimary = isQc || isSource || (!editId && !primaryAssigned)
    if (isPrimary) primaryAssigned = true
    const traceColor = emphasizePrimary && !editId && isPrimary ? labelColorFor(color) : color
    const axisSuffix: string | number = isPrimary ? '' : nonQcAxisCount + 2
    const axisKey = `yaxis${axisSuffix}`
    const axisRef = `y${axisSuffix}`

    // Series with a declared cadence get a sibling lines overlay; series
    // without one render as a pure scatter. Hoisted here so the marker-
    // opacity seed below can skip the density fade for scatter-only
    // series, since they have no line fallback to read once markers vanish.
    const spacingMs = s.intendedSpacingMs ?? null
    const hasLineFallback = !!(spacingMs && spacingMs > 0)

    // Pre-seed marker opacity from the current visible density. Scatter-
    // only series are exempt: fading their markers would leave nothing
    // on screen.
    let markerOpacity = 1
    if (hasLineFallback && densityRangeValid && xData?.length) {
      const xs = xData as unknown as number[]
      const count =
        findFirstGreaterOrEqual(xs, densityEnd) -
        findFirstGreaterOrEqual(xs, densityStart)
      if (count > DENSITY_HIDE_MARKERS) markerOpacity = 0
    }

    // Main trace is markers-only. When the source datastream declares an
    // intended cadence, a sibling overlay trace draws the connecting line
    // with NaN-y breaks at gaps; otherwise the series renders as a pure
    // scatter plot. Either way the main trace owns selection and point
    // indices, and a `line` on it would be dead config, so it has none.
    // The source is drawn only around the session window: its points
    // before and after it, as views of the record, with a gap in between.
    // Every other series is one piece.
    const whole = { x: xData ?? [], y: yData ?? [] } as Line
    const pieces: Line[] = isSource
      ? Object.values(splitAroundWindow(whole, editWindow))
      : [whole]

    const trace: AppPlotlyTrace = {
      id: s.id,
      x: (isSource ? pieces[0]!.x : xData) as PlotData['x'],
      y: (isSource ? pieces[0]!.y : yData) as PlotData['y'],
      yaxis: axisRef,
      type: 'scattergl',
      mode: 'markers',
      // https://github.com/plotly/plotly.js/issues/5927
      hoverinfo: 'skip', // Fixes performance issues, but disables tooltips
      name: s.name,
      showLegend: false,
      marker: { color: traceColor, opacity: markerOpacity },
    }

    if (isQc) {
      trace.marker = { ...(trace.marker ?? {}), color: COLORS[0] }
      trace.selected = { marker: { color: 'red', opacity: 1 } }

      // Data is pre-windowed in the record, so plot indices already align
      // with it; no offset needed.
      trace._windowStartIdx = 0

      ;(yaxis as Record<string, Partial<LayoutAxis>>)[axisKey] = primaryAxis(
        COLORS[0]!,
        COLORS[0]!
      )

    } else if (isSource) {
      // Read-only raw-source context: light grey, shares the edit target's
      // axis, never gets its own axis entry or selection styling.
      trace.marker = { ...(trace.marker ?? {}), color: SOURCE_CONTEXT_COLOR }
      trace.unselected = { marker: { opacity: markerOpacity } }

    } else if (isPrimary) {
      // First series in Select view: same primary-axis placement as the
      // QC branch, styled with the series' own colour.
      trace.unselected = { marker: { opacity: markerOpacity } }

      ;(yaxis as Record<string, Partial<LayoutAxis>>)[axisKey] = primaryAxis(
        labelColorFor(color),
        color
      )

    } else {
      // Plotly applies a global selection-fade once any trace has
      // `selectedpoints` set: every other trace's "unselected" markers
      // drop to ~0.2 opacity by default. Non-QC traces are read-only
      // context and shouldn't fade alongside the QC trace's selection,
      // so pin `unselected.marker.opacity` to the density-driven value
      // we already chose.
      trace.unselected = { marker: { opacity: markerOpacity } }

      const labelColor = labelColorFor(color)
      const isAxisVisible = !(s.id && hiddenAxes.has(s.id))
      const yAxis: Partial<LayoutAxis> = {
        title: undefined,
        tickfont: { color: labelColor },
        side: 'right',
        anchor: 'free',
        overlaying: 'y',
        zeroline: false,
        showgrid: false,
        showline: true,
        linecolor: color,
        automargin: true,
        tickformat: '~s',
        visible: isAxisVisible,
        ...(isAxisVisible
          ? {
            ...(visibleNonQcCount === 0
              ? {}
              : ({ shift: 16 } as object)),
            ...({ autoshift: true } as object),
          }
          : ({ autoshift: false } as object)),
      }
        ; (yaxis as Record<string, Partial<LayoutAxis>>)[axisKey] = yAxis
      nonQcAxisCount++
      if (isAxisVisible) visibleNonQcCount++
    }

    // Honour the eye-toggle state stashed in the store (and seeded
    // from the share URL on hydrate). Without this, a URL that
    // carries `h=<bitmask>` would correctly mark the series as
    // hidden in the sidebar but the trace would still render on the
    // plot until the user manually toggled the eye again.
    const isTraceVisible = !hiddenTraces.has(s.id)
    if (!isTraceVisible) {
      trace.visible = false
    }

    traces.push(trace)
    // The pieces after the first draw their points as companions of the
    // main trace, which keeps the series id.
    for (const piece of pieces.slice(1)) {
      const { id: _id, ...rest } = trace
      traces.push({
        ...rest,
        x: piece.x as PlotData['x'],
        y: piece.y as PlotData['y'],
        _partOf: s.id,
      })
    }

    // Gap-aware line rendering. When the source datastream declares an
    // intended cadence, a sibling overlay trace draws the connecting
    // line with NaN-y break points at every gap wider than the cadence,
    // so the rendered polyline visually disconnects across real gaps.
    // Series without a declared cadence stay as a pure scatter. The
    // main trace already renders markers-only, so simply not pushing
    // an overlay is enough. The overlay carries no `id`, so
    // selection/lookup logic that finds traces by datastream id keeps
    // targeting the main trace and its stable point indices.
    // One overlay per piece, so no line crosses the source's window gap.
    // Pieces without a gap stay views of the record.
    if (hasLineFallback && spacingMs && xData?.length && yData?.length) {
      const lineColor = isQc
        ? COLORS[0]
        : isSource
          ? SOURCE_CONTEXT_COLOR
          : traceColor
      // The source also joins the edit target at the window edges, so the
      // line runs on into it. Always present so the trace count holds.
      const edit = seriesArray.find((e) => e.id === editId)?.data
      const lines: Line[] = pieces.map((piece) =>
        insertGapBreaks(piece.x, piece.y, findGapIndices(piece.x, spacingMs))
      )
      if (isSource) {
        lines.push(
          bridgeAcrossWindow(
            pieces[0]!,
            pieces[1]!,
            { x: edit?.dataX ?? [], y: edit?.dataY ?? [] } as Line,
            spacingMs
          )
        )
      }
      for (const line of lines) {
        const overlay: AppPlotlyTrace = {
          x: line.x as unknown as PlotData['x'],
          y: line.y as unknown as PlotData['y'],
          yaxis: axisRef,
          type: 'scattergl',
          mode: 'lines',
          hoverinfo: 'skip',
          showLegend: false,
          line: { color: lineColor },
          _isGapOverlay: true,
          _partOf: s.id,
        }
        // The eye toggle hides marker + gap overlay together; mirror
        // the main trace's visibility flag on the overlay so a hidden
        // series doesn't leak its connecting line through.
        if (!isTraceVisible) overlay.visible = false
        traces.push(overlay)
      }
    }
  })

  // Reverse so seriesArray[0] paints last (on top). Order is
  // [edit, source, ...], so the source already paints under the edit trace.
  traces.reverse()

  const counter = nonQcAxisCount
  const axisSuffix: string | number = ''

  // Qualifier flag band at the bottom of the plot.
  const qualifierBand = QUALIFIER_TOOL_ENABLED && !isPreview && seriesArray.length
    ? buildQualifierBand(
      seriesArray,
      qcDatastream?.value?.id,
      counter,
      axisSuffix
    )
    : null
  if (qualifierBand) {
    const yaxisMap = yaxis as Record<string, Partial<LayoutAxis>>
    for (const key of Object.keys(yaxis)) {
      const axis = yaxisMap[key]
      if (!axis) continue
      axis.domain = [qualifierBand.mainAxisBottom, 1]
    }
    ; (yaxis as Record<string, Partial<LayoutAxis>>)[qualifierBand.axisKey] =
      qualifierBand.axis
    for (const t of qualifierBand.traces) {
      traces.push(t)
    }
  }

  const storeBegin = beginDate?.value?.getTime?.()
  const storeEnd = endDate?.value?.getTime?.()
  const hasData = Number.isFinite(minDatetime) && Number.isFinite(maxDatetime)
  const xRangeStart = hasData
    ? minDatetime
    : (typeof storeBegin === 'number' && Number.isFinite(storeBegin) ? storeBegin : 0)
  const xRangeEnd = hasData
    ? maxDatetime
    : (typeof storeEnd === 'number' && Number.isFinite(storeEnd) ? storeEnd : Date.now())

  const xaxis: Partial<LayoutAxis> = {
    type: 'date',
    title: undefined,
    rangeselector: undefined,
    range: [toPlotDate(xRangeStart), toPlotDate(xRangeEnd)],
    autorange: false,
    showline: true,
    automargin: true,
  }

  const layout: Partial<Layout> = {
    xaxis,
    ...yaxis,
    dragmode: 'pan',
    hovermode: 'closest',
    // No Plotly spikes (the crosshair is drawn by `Plot.vue`). The default
    // (-1, unlimited) makes every hover that misses a point scan every
    // point of every trace, which freezes the page on large series.
    ...({ spikedistance: 0 } as object),
    title: undefined,
    margin: isPreview
      ? { l: 24, r: 24, t: 28, b: 64, pad: 0 }
      : { l: 24, r: 24, t: 32, b: 64, pad: 0 },
    showlegend: false,
  }

  // Modebar buttons. `isPreview` drops select/lasso and the Fit buttons.
  const undoZoomButton = {
    name: 'Undo zoom',
    title: 'Undo zoom',
    icon: iconUndoZoom,
    click: () => {
      void undoZoom()
    },
  }
  const redoZoomButton = {
    name: 'Redo zoom',
    title: 'Redo zoom',
    icon: iconRedoZoom,
    click: () => {
      void redoZoom()
    },
  }
  const fitXButton = {
    name: 'Fit X to visible',
    icon: iconRescaleX,
    click: fitXaxisToVisible,
  }
  const fitYButton = {
    name: 'Fit Y to visible',
    icon: iconRescaleY,
    direction: 'up',
    click: fitYaxisToVisible,
  }

  // Custom Reset Axes button. Replaces Plotly's stock `resetScale2d`,
  // which restores from `_rangeInitial0/1`. Those markers get pinned
  // to whatever range was active when the user first interacted with
  // the plot, which on a fresh reload with a URL zoom is the URL
  // view, not the data extent. Reset then bounces back to the URL
  // view instead of the data extent, which the user perceived as
  // "Reset doesn't work."
  //
  // Our implementation reads the data extent directly off the live
  // traces, so Reset always lands on the actual data span regardless
  // of how the user got there. See `resetAxesClick` below.
  const resetAxesButton = {
    name: 'Reset axes',
    title: 'Reset axes',
    attr: 'reset-axes',
    icon: iconReset,
    click: resetAxesClick,
  }

  const modebarGroups: unknown[][] = isPreview
    ? [
      [undoZoomButton, redoZoomButton],
      ['zoom2d', 'zoomIn2d', 'zoomOut2d'],
      ['pan2d'],
      [resetAxesButton],
    ]
    : [
      [undoZoomButton, redoZoomButton],
      ['zoom2d', 'zoomIn2d', 'zoomOut2d'],
      ['pan2d', 'select2d', 'lasso2d'],
      [resetAxesButton],
      [fitXButton, fitYButton],
    ]

  const config = {
    displayModeBar: true,
    showlegend: false,
    scrollZoom: false,
    responsive: true,
    doubleClick: false,
    modeBarButtons: modebarGroups,
    edits: { shapePosition: true },
  } as unknown as Partial<Config>

  // Built in epoch ms; Plotly gets the chosen zone's wall values.
  for (const t of traces) {
    if (t.x) t.x = toPlotX(t.x as ArrayLike<number>) as unknown as PlotData['x']
  }

  return {
    traces,
    layout,
    config,
  }
}
