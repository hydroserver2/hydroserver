import { usePlotlyStore } from '@/store/plotly'
import Plotly from 'plotly.js-dist'
import type {
  Layout,
  LayoutAxis,
  PlotData,
  PlotlyHTMLElement,
  PlotMouseEvent,
} from 'plotly.js-dist'
import { storeToRefs } from 'pinia'
import { useDataVisStore } from '@/store/dataVisualization'
import { debounce } from 'lodash-es'
import { handleSelected } from './selected'
import { captureCurrentZoomState, installZoomTracking } from './zoom'
import { handleRelayout } from './relayout'
import { installAxisLock } from './axisLock'
import {
  handleMouseMove,
  handleMouseOut,
  handleWheel,
  widenYAxisDragRects,
  suppressHiddenAxisDragRects,
  updateAxisChips,
} from './interaction'
import type { AppPlotlyTrace } from './options'
import { withLiveShapes } from './shapes'
import { toPlotDate } from './plotTime'
import { queuePlotDraw } from './draw'

const disposedPlots = new WeakSet<HTMLElement>()

/** A pending draw must never put an unmounted graph back into the store. */
export function disposePlot(target: HTMLElement): Promise<void> {
  disposedPlots.add(target)
  const store = usePlotlyStore()
  if (store.plotlyRef === target) store.plotlyRef = null
  // Purging during newPlot would tear down the resources it is still using.
  return queuePlotDraw(target, async () => { Plotly.purge(target) })
}

const handleClick = async (eventData: PlotMouseEvent) => {
  const { plotlyRef } = storeToRefs(usePlotlyStore())
  const point = eventData.points[0]
  if (point) {
    // `PlotDatum.data` is `Partial<PlotData>`; `selectedpoints` is not in
    // the published type but Plotly attaches it at runtime.
    const pointData = point.data as Partial<PlotData> & {
      selectedpoints?: number | number[]
    }
    let alreadySelected: number[] = []
    if (pointData.selectedpoints != null) {
      alreadySelected = Array.isArray(pointData.selectedpoints)
        ? [...(pointData.selectedpoints as number[])]
        : [pointData.selectedpoints as number]
    }

    const index = alreadySelected.indexOf(point.pointIndex)
    index >= 0
      ? alreadySelected.splice(index, 1)
      : alreadySelected.push(point.pointIndex)
    alreadySelected.sort((a, b) => a - b)

    // `selections` is a Plotly layout-level option that the published
    // type omits from `Partial<Layout>`. Cast through `unknown` to
    // bypass the gap.
    await Plotly.update(
      plotlyRef.value as Plotly.Root,
      {},
      { selections: [] } as unknown as Partial<Layout>,
      [0]
    )
    await Plotly.restyle(plotlyRef.value as Plotly.Root, {
      selectedpoints: [[...alreadySelected]],
    })
    handleSelected(eventData)
  }
}

/**
 * Draw `plotlyOptions` onto the plot. With `preserveZoom`, the live x range
 * and each series' y range carry over, except on an axis whose content is
 * new: one that gains a series with points, or holds a series listed in
 * `refitSeriesIds` (its data was replaced). Such an axis was fitted to other
 * data, so it autoranges instead of clipping what arrived.
 */
export const handleNewPlot = (
  element?: HTMLElement,
  opts?: { preserveZoom?: boolean; refitSeriesIds?: string[] }
): Promise<void> => {
  const target = element ?? usePlotlyStore().plotlyRef
  if (!target) return Promise.resolve()
  return queuePlotDraw(target, () => drawPlot(target, !!element, opts))
}

const drawPlot = async (
  target: HTMLElement,
  firstMount: boolean,
  opts?: { preserveZoom?: boolean; refitSeriesIds?: string[] }
) => {
  if (disposedPlots.has(target)) return
  const { plotlyOptions, plotlyRef, mainPlotEpoch, pendingShareZoom } =
    storeToRefs(usePlotlyStore())

  if (!firstMount && plotlyRef.value?.data) {
    const visibleBySeriesId: Record<string, boolean | 'legendonly'> = {}
    for (const trace of plotlyRef.value.data) {
      const t = trace as AppPlotlyTrace
      if (!t.id) continue
      const visible = (t as { visible?: boolean | 'legendonly' }).visible
      // Plotly normalises an unset `visible` to `true`; only carry
      // explicit non-default values to keep the preserve narrow.
      if (visible === false || visible === 'legendonly') {
        visibleBySeriesId[t.id] = visible
      }
    }
    for (const trace of plotlyOptions.value.traces) {
      const t = trace as AppPlotlyTrace
      // Gap overlays expose `_partOf` instead of `id` so the
      // selection-by-id lookup keeps targeting the main trace; we still
      // want them to inherit the user's hide/show choice so the line
      // disappears with the markers it shadows.
      const lookupId = t.id ?? t._partOf
      if (!lookupId) continue
      const carried = visibleBySeriesId[lookupId]
      if (carried !== undefined) {
        ; (t as { visible?: boolean | 'legendonly' }).visible = carried
      }
    }
  }

  if (
    opts?.preserveZoom &&
    !firstMount &&
    plotlyRef.value?.layout &&
    plotlyRef.value?.data
  ) {
    const oldLayout = plotlyRef.value.layout as unknown as Record<string, unknown>
    const newLayout = plotlyOptions.value.layout as unknown as Record<string, unknown>

    const oldXRange = (oldLayout.xaxis as Partial<LayoutAxis> | undefined)
      ?.range as Array<string | number> | undefined
    const newXAxis = newLayout.xaxis as Partial<LayoutAxis> | undefined
    if (oldXRange && newXAxis) {
      newXAxis.range = [...oldXRange]
      newXAxis.autorange = false
    }

    const yAxisKey = (yref: string | undefined) =>
      `yaxis${(yref ?? 'y').slice(1)}`

    const hasPoints = (t: AppPlotlyTrace) =>
      !!(t.x as ArrayLike<unknown> | undefined)?.length

    const yRangesBySeriesId: Record<string, Array<string | number>> = {}
    for (const trace of plotlyRef.value.data) {
      const t = trace as AppPlotlyTrace
      // An empty trace's axis sits on Plotly's default range, not a view the
      // user chose; carrying it would push the new data off the plot.
      if (!t.id || !hasPoints(t)) continue
      const key = yAxisKey(t.yaxis as string | undefined)
      const range = (oldLayout[key] as Partial<LayoutAxis> | undefined)
        ?.range as Array<string | number> | undefined
      if (range) yRangesBySeriesId[t.id] = range
    }

    const refit = new Set(opts.refitSeriesIds ?? [])
    const refitAxes = new Set<string>()
    for (const trace of plotlyOptions.value.traces) {
      const t = trace as AppPlotlyTrace
      if (!t.id || !hasPoints(t)) continue
      if (refit.has(t.id) || !yRangesBySeriesId[t.id]) {
        refitAxes.add(yAxisKey(t.yaxis as string | undefined))
      }
    }

    for (const trace of plotlyOptions.value.traces) {
      const t = trace as AppPlotlyTrace
      if (!t.id) continue
      const oldRange = yRangesBySeriesId[t.id]
      if (!oldRange) continue
      const key = yAxisKey(t.yaxis as string | undefined)
      if (refitAxes.has(key)) continue
      const nextAxis = newLayout[key] as Partial<LayoutAxis> | undefined
      if (nextAxis) {
        nextAxis.range = [...oldRange]
        nextAxis.autorange = false
      }
    }
  }

  // A re-plot keeps the live staged range band, which `createPlotlyOption`
  // doesn't build. A first mount has no live plot to read it from.
  const layout = firstMount
    ? plotlyOptions.value.layout
    : withLiveShapes(plotlyOptions.value.layout, plotlyRef.value?.layout)

  // `Plotly.newPlot` returns `Promise<PlotlyHTMLElement>`. The store's
  // `plotlyRef` is now typed as `PlotlyHTMLElement | null`
  const traces = plotlyOptions.value.traces
  const newElement = await Plotly.newPlot(
    target,
    traces,
    layout,
    plotlyOptions.value.config
  )
  if (disposedPlots.has(target)) return
  plotlyRef.value = newElement as unknown as typeof plotlyRef.value

  // Share-URL zoom: one-shot directive set by the URL hydrator. Apply
  // it via `Plotly.relayout` after `Plotly.newPlot` and clear the
  // ref. The first `handleNewPlot` after mount usually has empty
  // traces (the rebuild is queued behind the catalog fetch), so we
  // gate on the traces passed to THIS draw. Options may have changed while
  // it was rendering; consuming the zoom on an empty draw would let the
  // subsequent data draw replace it with the default viewport.
  //
  // Note: this does NOT need to preserve Plotly's `_rangeInitial0/1`
  // for Reset Axes: the custom Reset button in `options.ts`
  // computes the data extent directly from `trace.x` rather than
  // relying on Plotly's internal anchors.
  //
  // Series load one at a time, so an axis in the zoom may not exist yet;
  // relayout on a missing axis throws. Its range waits for a later draw.
  if (pendingShareZoom.value && traces.some((t) => (t as AppPlotlyTrace).x?.length)) {
    const snap = pendingShareZoom.value
    const plotLayout = (newElement as unknown as { layout?: Record<string, unknown> })
      .layout ?? {}
    const update: Record<string, [number, number] | [string, string] | boolean> = {}
    const deferred: Record<string, [number, number]> = {}
    if (snap.xRange) {
      update['xaxis.range'] = [toPlotDate(snap.xRange[0]), toPlotDate(snap.xRange[1])]
      update['xaxis.autorange'] = false
    }
    for (const [axisName, range] of Object.entries(snap.yRanges ?? {})) {
      const layoutKey =
        axisName === 'y' ? 'yaxis' : `yaxis${axisName.slice(1)}`
      if (!plotLayout[layoutKey]) {
        deferred[axisName] = range
        continue
      }
      update[`${layoutKey}.range`] = [...range]
      update[`${layoutKey}.autorange`] = false
    }
    if (Object.keys(update).length) {
      await Plotly.relayout(
        newElement as unknown as Plotly.Root,
        update as unknown as Partial<Plotly.Layout>
      )
      // The zoom recorder isn't attached yet, so record the shared zoom
      // here; the share URL reads it from the history.
      const applied = captureCurrentZoomState('user')
      if (applied) usePlotlyStore().pushZoomState(applied)
    }
    pendingShareZoom.value = Object.keys(deferred).length
      ? { ...snap, xRange: null, yRanges: deferred }
      : null
  }
  // Plotly.newPlot reuses the same DOM node, so `plotlyRef.value`'s
  // identity is unchanged and Vue's ref watchers don't refire. It does
  // wipe externally-attached listeners (the ContextPlot's brush sync,
  // etc.), so an epoch bump tells those subscribers to re-attach.
  mainPlotEpoch.value++

  // Debounce long enough that a rapid scroll-wheel burst collapses
  // into a single post-gesture sweep. 250 ms used to cut it off
  // mid-burst, producing a visible "jump" when the downstream
  // opacity restyle + tickvals relayout landed between wheel ticks.
  const debounceDelay = 450

  handleRelayout(null)

  // Only listen to `plotly_relayout`. We used to also wire
  // `plotly_redraw`, which fires on every Plotly re-paint, so each
  // scroll tick routed through BOTH debouncers (one per event
  // type) and handleRelayout ran twice per gesture, each heavy pass
  // competing with the user's in-progress zoom. The relayout event
  // covers every case we care about (range changes, autorange
  // resets, modebar actions) without the duplicate work.
  plotlyRef.value?.on(
    'plotly_relayout',
    debounce(handleRelayout, debounceDelay)
  )
  // Zoom-history recorder: runs on its own 350 ms debouncer so a single
  // drag/scroll gesture collapses to one entry. Kept independent of the
  // relayout handler above, which does tooltip/visible-point work.
  installZoomTracking(plotlyRef.value)
  if (plotlyRef.value) installAxisLock(plotlyRef.value)
  // Seed the initial auto-fit state so the user can always undo back to
  // the plot's starting viewport. Runs after `handleRelayout(null)`
  // above so the layout ranges are populated.
  {
    const store = usePlotlyStore()
    if (!store.zoomUndoStack.length) {
      const initial = captureCurrentZoomState('init')
      if (initial) store.pushZoomState(initial)
    }
  }
  plotlyRef.value?.on('plotly_selected', () => {
    storeToRefs(useDataVisStore()).hasSelectionShape.value = true
  })
  plotlyRef.value?.on('plotly_deselect', () => {
    storeToRefs(useDataVisStore()).hasSelectionShape.value = false
  })

  plotlyRef.value?.on('plotly_click', handleClick)

  plotlyRef.value?.removeEventListener('mousemove', handleMouseMove);
  plotlyRef.value?.addEventListener('mousemove', handleMouseMove);
  plotlyRef.value?.addEventListener('mouseout', handleMouseOut);

  // Custom wheel handler replaces `scrollZoom` (disabled in config).
  // Non-passive because we preventDefault when the cursor is over the
  // plot area.
  plotlyRef.value?.removeEventListener('wheel', handleWheel as EventListener)
  plotlyRef.value?.addEventListener('wheel', handleWheel as EventListener, {
    passive: false,
  })

  // Widen each y-axis's drag column (primary QC on the left + every
  // right-side overlay) to span its full wheel-zoom zone, and
  // populate the horizontal axis-title chips. Both depend on
  // post-render layout state, so they run now and again after every
  // replot (Plotly rebuilds drag rects back to DRAGGERSIZE on
  // relayout; chip positions track axis lines that may have shifted).
  const gdEl = plotlyRef.value as unknown as HTMLElement
  widenYAxisDragRects(gdEl)
  suppressHiddenAxisDragRects(gdEl)
  updateAxisChips(plotlyRef.value as unknown as PlotlyHTMLElement)
  plotlyRef.value?.on('plotly_afterplot', () => {
    widenYAxisDragRects(gdEl)
    suppressHiddenAxisDragRects(gdEl)
    updateAxisChips(plotlyRef.value as unknown as PlotlyHTMLElement)
  })
}
