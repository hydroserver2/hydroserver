<template>
  <div class="ts-viewer-root">
    <PrepareProgress
      v-if="phase === 'preparing'"
      :progress="progress"
      :error="error"
      @retry="start(true)"
    />
    <template v-else>
      <div class="ts-viewer-main">
      <div class="ts-viewer-plot">
        <Plot class="fill-height">
          <template #body-overlay>
            <PrepareProgress
              v-if="phase === 'loading'"
              class="ts-viewer-loading"
              :progress="progress"
              :loading="initialLoad"
            />
            <div v-else-if="loadingCount" class="ts-viewer-loading d-flex flex-column align-center justify-center">
              <v-progress-circular color="primary" indeterminate class="mb-3" />
              <div class="text-body-medium">{{ loadingMessage }}</div>
            </div>
          </template>
        </Plot>
      </div>
      <aside class="ts-viewer-plotted">
        <div class="ts-viewer-plotted__header d-flex align-center ga-2 px-3 py-2">
          <v-icon :icon="mdiChartLine" color="primary" size="16" />
          <span class="font-weight-medium">Plotted series</span>
          <span class="text-medium-emphasis">{{ plottedIds.length }}/{{ cap }}</span>
        </div>
        <PlottedDatastreams clearable />
        <SeriesPicker :series="series" :plotted-ids="plottedIds" :cap="cap" @toggle="toggleSeries" />
      </aside>
      </div>
      <div class="ts-viewer-footer d-flex align-center ga-2 px-3">
        <div class="text-body-small text-medium-emphasis">
          {{ visibleLabel }}
        </div>
        <v-spacer />
        <v-btn size="small" variant="text" :prepend-icon="mdiImageOutline" :disabled="!plottedIds.length" @click="onPng">
          PNG
        </v-btn>
        <v-btn size="small" variant="text" :prepend-icon="mdiFileDelimitedOutline" :disabled="!plottedIds.length" @click="onCsv">
          CSV
        </v-btn>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { mdiChartLine, mdiFileDelimitedOutline, mdiImageOutline } from '@mdi/js'
import Plot from '@/components/VisualizeData/Plot.vue'
import PlottedDatastreams from '@/components/VisualizeData/PlottedDatastreams.vue'
import { useDataVisStore } from '@/store/dataVisualization'
import { usePlotlyStore } from '@/store/plotly'
import { useUIStore } from '@/store/userInterface'
import { setObservationFetcher } from '@/utils/observationFetcher'
import { plotCap } from '@/utils/plotCap'
import { fromPlot } from '@/utils/plotting/plotTime'
import { formatDateTime } from '@/utils/time'
import PrepareProgress from './PrepareProgress.vue'
import SeriesPicker from './SeriesPicker.vue'
import { toDatastream } from './toDatastream'
import { downloadText, exportPng, toCsv } from './exports'
import type { PrepareProgress as Progress, SeriesMeta, TimeseriesDataSource } from './types'

const LAST_YEAR_PRESET_ID = 4

const props = defineProps<{ source: TimeseriesDataSource; title?: string }>()

const phase = ref<'preparing' | 'loading' | 'ready'>('preparing')
const progress = ref<Progress | null>(null)
const error = ref<string | null>(null)
const initialLoad = ref<{ label: string; index: number; total: number } | null>(null)
const series = shallowRef<SeriesMeta[]>([])
const visible = ref<{ begin: number; end: number } | null>(null)
let controller: AbortController | null = null

useUIStore().overviewInPreview = true
const dataVis = useDataVisStore()
const { plottedDatastreams, loadingStates, beginDate, endDate, activePresetId } = storeToRefs(dataVis)
const plotly = usePlotlyStore()
const { graphSeriesArray, plotlyRef } = storeToRefs(plotly)

const cap = plotCap()
const byId = computed(() => new Map(series.value.map((s) => [s.id, s])))
const plottedIds = computed(() => plottedDatastreams.value.map((d) => d.id))
const loadingCount = computed(() => Array.from(loadingStates.value.values()).filter(Boolean).length)
const loadingMessage = computed(
  () => `Loading ${loadingCount.value} series…`
)


const range = computed(() => visible.value ?? { begin: +beginDate.value, end: +endDate.value })

const visibleLabel = computed(
  () => `Showing ${formatDateTime(range.value.begin)} to ${formatDateTime(range.value.end)}`
)


async function plotIds(ids: string[]) {
  visible.value = null
  await dataVis.setPlottedDatastreams(
    ids.map((id) => byId.value.get(id)).filter((m): m is SeriesMeta => !!m).map(toDatastream)
  )
}

async function toggleSeries(id: string) {
  const ids = plottedIds.value.includes(id)
    ? plottedIds.value.filter((i) => i !== id)
    : [...plottedIds.value, id].slice(0, cap)
  await plotIds(ids)
}


function installFetcher(signal: AbortSignal) {
  let done = 0
  setObservationFetcher(async (ds, start, end) => {
    if (phase.value === 'loading') {
      const meta = byId.value.get(ds.id)
      initialLoad.value = {
        label: meta ? `${meta.siteName || meta.siteCode} · ${meta.variableName}` : ds.name,
        index: Math.min(done + 1, plottedIds.value.length || 1),
        total: plottedIds.value.length || 1,
      }
    }
    const { datetimes, values } = await props.source.fetchRange(
      ds.id,
      start ? +start : 0,
      end ? +end : Date.now(),
      signal
    )
    done++
    return { datetimes, dataValues: values }
  })
}

async function start(retry = false) {
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  error.value = null
  progress.value = null
  initialLoad.value = null
  phase.value = 'preparing'
  try {
    await props.source.prepare((p) => (progress.value = p), signal, retry)
    series.value = await props.source.listSeries(signal)
    installFetcher(signal)
    phase.value = 'loading'
    const first = series.value.slice(0, cap)
    activePresetId.value = LAST_YEAR_PRESET_ID
    await nextTick()
    await plotIds(first.map((m) => m.id))
    initialLoad.value = null
    phase.value = 'ready'
  } catch (e) {
    if ((e as DOMException)?.name === 'AbortError') return
    error.value = (e as Error).message || 'Something went wrong.'
    phase.value = 'preparing'
  }
}

function onRelayout() {
  const range = (plotlyRef.value as unknown as { layout?: { xaxis?: { range?: (string | number)[] } } })
    ?.layout?.xaxis?.range
  if (range?.length === 2) visible.value = { begin: fromPlot(range[0]!), end: fromPlot(range[1]!) }
}

watch(plotlyRef, (el, old) => {
  ;(old as unknown as { removeListener?: Function })?.removeListener?.('plotly_relayout', onRelayout)
  ;(el as unknown as { on?: Function })?.on?.('plotly_relayout', onRelayout)
})

const fileStem = computed(() => (props.title || 'timeseries').replace(/\.[^.]+$/, '').replace(/[^\w.-]+/g, '_'))

function onCsv() {
  const { begin, end } = range.value
  const rows = graphSeriesArray.value
    .filter((g) => g.data?.dataX && g.data?.dataY)
    .map((g) => ({ label: byId.value.get(g.id)?.label ?? g.name, t: g.data.dataX!, v: g.data.dataY! }))
  downloadText(toCsv(rows, begin, end), `${fileStem.value}.csv`)
}

function onPng() {
  if (plotlyRef.value) exportPng(plotlyRef.value as unknown as HTMLElement, fileStem.value)
}

onMounted(() => start())
onBeforeUnmount(() => {
  controller?.abort()
  setObservationFetcher(null)
})
</script>

<style scoped>
.ts-viewer-root {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 420px;
}
.ts-viewer-footer {
  flex: 0 0 auto;
  min-height: 40px;
  border-top: 1px solid #ddd;
}
.ts-viewer-main {
  display: flex;
  flex: 1 1 auto;
  min-height: 0;
}
.ts-viewer-plot :deep(.plot-body) {
  min-height: 0;
}
.ts-viewer-plot {
  flex: 1 1 auto;
  min-width: 0;
  min-height: 0;
  position: relative;
}
.ts-viewer-plotted {
  flex: 0 0 340px;
  border-left: 1px solid #ddd;
  overflow-y: auto;
}
.ts-viewer-plotted__header {
  border-bottom: 1px solid #ddd;
}
.ts-viewer-loading {
  position: absolute;
  inset: 0;
  background: rgba(255, 255, 255, 0.7);
  z-index: 5;
}
</style>
<style>
.ts-viewer-add-list {
  max-width: 440px;
}
</style>
