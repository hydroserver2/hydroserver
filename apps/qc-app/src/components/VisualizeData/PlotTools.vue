<template>
  <div class="plot-tools d-flex align-center" role="group" aria-label="Plot tools">
    <template v-for="(group, i) in toolGroups" :key="group.id">
      <v-divider v-if="i > 0" vertical class="plot-tools__divider" />
      <div
        class="plot-tools__group d-flex align-center"
        :data-testid="`plot-tools-${group.id}`"
      >
        <v-btn-icon
          v-for="t in group.tools"
          :key="t.id"
          size="small"
          density="comfortable"
          :data-testid="`plot-tool-${t.id}`"
          :icon="t.icon"
          :title="t.title"
          :aria-label="t.title"
          :aria-pressed="t.mode ? dragmode === t.mode : undefined"
          :color="t.mode && dragmode === t.mode ? 'primary' : undefined"
          :variant="t.mode && dragmode === t.mode ? 'tonal' : undefined"
          @click="t.run"
        />
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import {
  mdiArrowExpandHorizontal,
  mdiArrowExpandVertical,
  mdiCursorMove,
  mdiHomeOutline,
  mdiLasso,
  mdiMagnify,
  mdiMagnifyMinusOutline,
  mdiMagnifyPlusOutline,
  mdiRedoVariant,
  mdiSelection,
  mdiUndoVariant,
} from '@mdi/js'
import { onBeforeUnmount, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { usePlotlyStore } from '@/store/plotly'
import {
  fitXaxisToVisible,
  fitYaxisToVisible,
  redoZoom,
  resetAxes,
  setDragMode,
  undoZoom,
  zoomAxesBy,
} from '@/utils/plotting/plotly'

type DragMode = 'pan' | 'zoom' | 'select' | 'lasso'

// The typings only surface `removeAllListeners`; the emitter has the node-style call.
type Unsubscribable = {
  removeListener?: (event: string, handler: (e: unknown) => void) => void
}
const off = (plot: unknown) =>
  (plot as Unsubscribable | null | undefined)?.removeListener?.(
    'plotly_relayout',
    onRelayout
  )

const { plotlyRef, mainPlotEpoch } = storeToRefs(usePlotlyStore())
const dragmode = ref<string>('pan')

type Tool = {
  id: string
  title: string
  icon: string
  mode?: DragMode
  run: () => void
}

// Same grouping as the Plotly modebar this toolbar replaced.
const toolGroups: Array<{ id: string; tools: Tool[] }> = [
  {
    id: 'history',
    tools: [
      { id: 'undo-zoom', title: 'Undo zoom', icon: mdiUndoVariant, run: () => void undoZoom() },
      { id: 'redo-zoom', title: 'Redo zoom', icon: mdiRedoVariant, run: () => void redoZoom() },
    ],
  },
  {
    id: 'zoom',
    tools: [
      { id: 'zoom', title: 'Zoom', icon: mdiMagnify, mode: 'zoom', run: () => void setDragMode('zoom') },
      { id: 'zoom-in', title: 'Zoom in', icon: mdiMagnifyPlusOutline, run: () => void zoomAxesBy(0.5) },
      { id: 'zoom-out', title: 'Zoom out', icon: mdiMagnifyMinusOutline, run: () => void zoomAxesBy(2) },
    ],
  },
  {
    id: 'drag',
    tools: [
      { id: 'pan', title: 'Pan', icon: mdiCursorMove, mode: 'pan', run: () => void setDragMode('pan') },
      { id: 'box-select', title: 'Box Select', icon: mdiSelection, mode: 'select', run: () => void setDragMode('select') },
      { id: 'lasso-select', title: 'Lasso Select', icon: mdiLasso, mode: 'lasso', run: () => void setDragMode('lasso') },
    ],
  },
  {
    id: 'reset',
    tools: [{ id: 'reset-axes', title: 'Reset axes', icon: mdiHomeOutline, run: resetAxes }],
  },
  {
    id: 'fit',
    tools: [
      { id: 'fit-x', title: 'Fit X to visible', icon: mdiArrowExpandHorizontal, run: () => void fitXaxisToVisible() },
      { id: 'fit-y', title: 'Fit Y to visible', icon: mdiArrowExpandVertical, run: () => void fitYaxisToVisible() },
    ],
  },
]

// Other code switches the mode too (opening a staged operation re-enters pan).
const onRelayout = (event: unknown) => {
  const mode = (event as { dragmode?: unknown } | null)?.dragmode
  if (typeof mode === 'string') dragmode.value = mode
}

// A redraw reuses the element but purges its listeners, so follow the epoch too.
watch(
  [plotlyRef, mainPlotEpoch],
  ([plot], [previous]) => {
    off(previous)
    if (!plot) return
    dragmode.value =
      (plot.layout as { dragmode?: string } | undefined)?.dragmode ?? 'pan'
    plot.on('plotly_relayout', onRelayout)
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  off(plotlyRef.value)
})
</script>

<style scoped>
.plot-tools {
  gap: var(--hs-space-8);
}

.plot-tools__group {
  gap: var(--hs-space-2);
}

.plot-tools__divider {
  align-self: center;
  height: var(--hs-space-20);
  margin: 0;
}
</style>
