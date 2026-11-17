<template>
  <div class="datasets-table d-flex flex-column">
    <v-toolbar flat density="compact" class="datasets-table__toolbar px-2">
      <div class="d-flex align-center ga-2" style="min-width: 0">
        <v-icon :icon="mdiDatabase" color="primary" size="18" />
        <span class="font-weight-bold">Datastreams</span>
        <v-chip
          size="x-small"
          :color="plottedSeries.length ? 'primary' : undefined"
          :variant="plottedSeries.length ? 'tonal' : 'outlined'"
          label
        >
          {{ plottedSeries.length }}/{{ PLOT_CAP }} plotted
        </v-chip>
      </div>

      <div class="datasets-table__search mx-3 flex-grow-1">
        <HsQuerySearchInput
          v-model="datastreamQuery"
          placeholder="Search datastreams…"
          aria-label="Search datastreams"
          :qualifiers="searchQualifiers"
        />
      </div>

      <v-menu location="bottom end" :close-on-content-click="false">
        <template #activator="{ props: menuProps }">
          <v-btn-icon
            size="small"
            v-bind="menuProps"
            :icon="mdiDotsVertical"
            aria-label="Table options"
            title="Table options"
          />
        </template>

        <v-card min-width="260" class="py-1">
          <v-list density="compact" nav>
            <v-list-item
              :prepend-icon="mdiCloseCircleOutline"
              :disabled="!canClearPlot"
              @click="onClearPlot"
            >
              <v-list-item-title>Clear plot</v-list-item-title>
            </v-list-item>

            <v-list-item
              :prepend-icon="mdiDownload"
              :disabled="!plottedSeries.length || downloading"
              @click="downloadSelected(plottedSeries)"
            >
              <v-list-item-title>
                {{ downloading ? 'Downloading…' : 'Download selected' }}
              </v-list-item-title>
            </v-list-item>

            <v-divider class="my-1" />

            <v-list-item
              :prepend-icon="mdiSortVariantRemove"
              @click="resetSort"
            >
              <v-list-item-title>Reset sort</v-list-item-title>
            </v-list-item>
          </v-list>

          <v-divider />

          <div class="pa-3">
            <div class="hs-text-sm text-medium-emphasis mb-1">
              Visible columns
            </div>
            <v-checkbox
              v-for="h in selectableHeaders"
              :key="h.key"
              density="compact"
              hide-details
              :label="h.title"
              :model-value="h.visible"
              @update:model-value="h.visible = !!$event"
            />
          </div>
        </v-card>
      </v-menu>
    </v-toolbar>

    <v-divider />

    <DatastreamFilterBar v-model:plotted-only="plottedOnly" />

    <v-divider />

    <div class="datasets-table__body flex-grow-1 d-flex flex-column">
      <v-data-table-virtual
        data-testid="datastreams-table"
        :headers="visibleHeaders"
        :items="tableItems"
        :sort-by="sortBy"
        :search="parsedDatastreamQuery.text"
        style="height: 0"
        class="flex-grow-1"
        fixed-header
        color="secondary"
        density="compact"
        :row-props="getRowProps"
        @click:row="onRowClick"
        hover
      >
        <template #header.plot>
          <v-icon
            :icon="mdiChartLine"
            size="18"
            title="Plot"
            aria-label="Plot"
          />
        </template>

        <template #header.edit>
          <span class="hs-text-sm">Edit</span>
        </template>

        <template v-slot:item.plot="{ item }">
          <v-tooltip
            :disabled="!isAtCap(item)"
            location="top"
            :text="`Maximum of ${PLOT_CAP} datastreams plotted, one slot is kept for the datastream you edit; remove one to add another`"
          >
            <template #activator="{ props: tooltipProps }">
              <div class="d-flex align-center" v-bind="tooltipProps">
                <button
                  type="button"
                  class="plot-check d-inline-flex align-center justify-center cursor-pointer rounded-sm"
                  :class="{
                    'plot-check--checked': isChecked(item),
                    'plot-check--disabled': isAtCap(item),
                  }"
                  :data-testid="`plot-checkbox-${item.id}`"
                  :aria-disabled="isAtCap(item)"
                  :aria-pressed="isChecked(item)"
                  :aria-label="
                    isChecked(item) ? 'Remove from plot' : 'Add to plot'
                  "
                  @click.stop="!isAtCap(item) && onPlotClick(item)"
                >
                  <v-icon
                    :icon="
                      isPartial(item)
                        ? mdiCheckboxIntermediate
                        : isChecked(item)
                          ? mdiCheckboxMarked
                          : mdiCheckboxBlankOutline
                    "
                    size="20"
                  />
                </button>
                <span
                  v-if="managedCount(item) > 0"
                  class="managed-count ml-1 d-inline-flex align-center justify-center"
                  :title="`${managedCount(item)} managed (QC) datastream${
                    managedCount(item) === 1 ? '' : 's'
                  } from this source`"
                >
                  {{ managedCount(item) }}
                </span>
              </div>
            </template>
          </v-tooltip>
        </template>

        <template #item.edit="{ item }">
          <!-- The row being edited ends its session here instead. -->
          <span v-if="isEditing(item)" @click.stop>
            <v-btn
              :prepend-icon="mdiClose"
              size="small"
              variant="tonal"
              density="comfortable"
              :data-testid="`close-datastream-${item.id}`"
              :aria-label="`Close ${qcDatastream?.name ?? item.name}`"
              @click.stop="closeEditor()"
            >
              Close
            </v-btn>
          </span>
          <v-tooltip
            v-else
            location="top"
            :text="
              canEditWorkspace
                ? 'Edit'
                : `Your role on this workspace (${workspaceRole}) is read-only`
            "
          >
            <template #activator="{ props: tooltipProps }">
              <!-- A disabled button passes clicks to this wrapper; keep them off the row. -->
              <span v-bind="tooltipProps" @click.stop>
                <v-btn
                  :prepend-icon="mdiPencil"
                  size="small"
                  variant="tonal"
                  color="primary"
                  density="comfortable"
                  :data-testid="`edit-datastream-${item.id}`"
                  :aria-label="`Edit ${item.name}`"
                  :disabled="!canEditWorkspace"
                  @click.stop="emit('edit', item)"
                >
                  Edit
                </v-btn>
              </span>
            </template>
          </v-tooltip>
        </template>

        <template #item.name="{ item }">
          <div class="d-flex align-center ga-2" style="min-width: 0">
            <v-chip
              v-if="isEditing(item)"
              data-testid="editing-chip"
              size="x-small"
              color="primary"
              variant="flat"
              label
              :prepend-icon="mdiPencil"
              class="flex-shrink-0"
              :title="`Editing ${qcDatastream?.name ?? item.name}`"
            >
              Editing
            </v-chip>
            <span class="name-cell" :title="item.name">{{ item.name || '-' }}</span>
          </div>
        </template>

        <template #item.siteCodeName="{ item }">
          <div class="site-cell d-flex flex-column">
            <div class="site-cell__code">{{ item.siteCodeName || '-' }}</div>
            <div
              v-if="item.siteName"
              class="site-cell__name"
              :title="item.siteName"
            >
              {{ item.siteName }}
            </div>
          </div>
        </template>

        <template #item.valueCount="{ item }">
          <span class="num-cell hs-font-data">{{ formatCount(item.valueCount) }}</span>
        </template>

        <template #item.phenomenonEndTime="{ item }">
          <span class="date-cell hs-font-data" :title="item.phenomenonEndTime || ''">{{
            formatTableDate(item.phenomenonEndTime)
          }}</span>
        </template>

        <template #no-data>
          <div v-if="parsedDatastreamQuery.text" class="datasets-table__empty d-flex flex-column align-center justify-center text-center">
            <v-icon :icon="mdiMagnifyClose" size="32" class="mb-2" />
            <div class="mb-1">No matches for "{{ parsedDatastreamQuery.text }}"</div>
            <div class="hs-text-sm text-medium-emphasis">
              Try a shorter search term or clear it to see all datastreams.
            </div>
          </div>
          <div v-else class="datasets-table__empty d-flex flex-column align-center justify-center text-center">
            <v-icon :icon="mdiDatabaseSearchOutline" size="32" class="mb-2" />
            <div class="mb-1">No datastreams to show</div>
            <div class="hs-text-sm text-medium-emphasis">
              Adjust the filters above or clear the search.
            </div>
          </div>
        </template>
      </v-data-table-virtual>
    </div>

    <v-dialog v-model="openInfoCard" width="50rem" v-if="selectedDatastream">
      <DatastreamInformationCard
        :datastream="selectedDatastream"
        @close="openInfoCard = false"
      />
    </v-dialog>

    <!-- Width in px, not rem/vw: Vuetify coerces these dimension props
         through `convertToUnit`, which turns "34rem" into 34px and collapses
         the dialog to a one-character column. Vuetify's own
         `max-width: calc(100% - 48px)` keeps it on screen when narrow. -->
    <v-dialog v-model="plotDialogOpen" width="560">
      <PlotSourceDialog
        v-if="plotDialogSource"
        :source="plotDialogSource"
        :options="plotDialogOptions"
        :plotted-ids="plotDialogSelected"
        :loading="plotDialogLoading"
        :slots-left="plotDialogSlots"
        :editing-id="qcDatastream?.id"
        @apply="onPlotApply"
        @cancel="plotDialogSource = null"
      />
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { mdiChartLine, mdiCheckboxBlankOutline, mdiCheckboxIntermediate, mdiCheckboxMarked, mdiClose, mdiCloseCircleOutline, mdiDatabase, mdiDatabaseSearchOutline, mdiDotsVertical, mdiDownload, mdiMagnifyClose, mdiPencil, mdiSortVariantRemove } from '@mdi/js'
import { useDataVisStore } from '@/store/dataVisualization'
import { storeToRefs } from 'pinia'
import { computed, reactive, ref } from 'vue'
import { HsQuerySearchInput } from '@hydroserver/design-system/vue'
import DatastreamFilterBar from './DatastreamFilterBar.vue'
import DatastreamInformationCard from './DatastreamInformationCard.vue'
import PlotSourceDialog from './PlotSourceDialog.vue'
import { Datastream } from '@hydroserver/client'
import type { DatastreamExtended } from '@hydroserver/client'
import { downloadDatastreamsCsvZip } from '@/utils/csvExport'
import {
  useManagedDatastreams,
  type ManagedDatastreamOption,
} from '@/composables/useManagedDatastreams'
import { Snackbar } from '@uwrl/qc-utils'
import { useWorkspacePermissions } from '@/composables/useWorkspacePermissions'
import { useEditEntry } from '@/composables/useEditEntry'
import { useClearPlot } from '@/composables/useClearPlot'
import { isSnapshotId } from '@/utils/snapshotId'
import { PLOT_CAP } from '@/utils/plotCap'
import { formatDateTime } from '@/utils/time'
import { QC_QUERY_KEYS, type QcQueryKey } from '@/utils/datastreamQuery'

const emit = defineEmits<{
  (e: 'edit', datastream: Datastream & DatastreamExtended): void
}>()

const { canEdit, roleName } = useWorkspacePermissions()
const canEditWorkspace = computed(() => canEdit())
const workspaceRole = computed(() => roleName())

const {
  filteredDatastreams,
  datastreamQuery,
  parsedDatastreamQuery,
  plottedDatastreams,
  historiesBySource,
  qcDatastream,
  editSourceDatastream,
  monitoringSites,
  observedProperties,
  processingLevels,
} = storeToRefs(useDataVisStore())
// History comparison lines are plotted too, but take no slot.
const plottedSeries = computed(() =>
  plottedDatastreams.value.filter((d) => !isSnapshotId(d.id))
)
const {
  toggleDatastream,
  sourceGroupIds,
  plotSourceSelection,
} = useDataVisStore()
const { loadForSource } = useManagedDatastreams()
const { closeEditor } = useEditEntry()

const plottedOnly = ref(false)

const uniqueSorted = (values: string[]) =>
  [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b))

const QUALIFIER_LABELS: Record<QcQueryKey, string> = {
  site: 'Sites',
  'observed-property': 'Observed properties',
  'processing-level': 'Processing levels',
}

const searchQualifiers = computed(() => {
  const values: Record<QcQueryKey, string[]> = {
    site: monitoringSites.value.map((s) => s.code),
    'observed-property': observedProperties.value.map((o) => o.name),
    'processing-level': processingLevels.value.map((p) => p.name),
  }
  return QC_QUERY_KEYS.map((key) => ({
    key,
    label: QUALIFIER_LABELS[key],
    values: uniqueSorted(values[key]),
  }))
})
const openInfoCard = ref(false)
const downloading = ref(false)
// The catalog endpoint returns enriched datastream records with the
// nested `unit` / `observedProperty` / `monitoringSite` etc. relationships, so
// the info card receives `Datastream & DatastreamExtended` at runtime
// even though `Datastream[]` is what the list APIs declare.
const selectedDatastream = ref<(Datastream & DatastreamExtended) | null>(null)

const downloadSelected = async (plottedDatastreams: Datastream[]) => {
  downloading.value = true
  try {
    await downloadDatastreamsCsvZip(plottedDatastreams)
  } catch (error) {
    console.error('Error downloading selected datastreams', error)
  }
  downloading.value = false
}

const onRowClick = (event: Event, item: any) => {
  // If the click came from a checkbox, do nothing.
  const targetElement = event.target as HTMLElement
  if (targetElement.id && targetElement.id.startsWith('checkbox-')) return

  const selectedDatastreamId = item.item.id
  const foundDatastream = filteredDatastreams.value.find(
    (d) => d.id === selectedDatastreamId
  )
  if (foundDatastream) {
    selectedDatastream.value = foundDatastream as Datastream & DatastreamExtended
    openInfoCard.value = true
  } else selectedDatastream.value = null
}

const displayDatastreams = computed(() => {
  // filteredDatastreams can be momentarily undefined during
  // workspace-switch / store-reset; .map on undefined would throw.
  const rows = filteredDatastreams.value ?? []
  if (plottedOnly.value) {
    return rows.filter((ds) =>
      plottedDatastreams.value.some((sds) => sds.id === ds.id)
    )
  }
  return rows
})

const tableItems = computed(() => {
  // Optional-chain related fields: during catalog refresh the store
  // can briefly hold rows whose related objects haven't landed.
  // Empty-string fallback keeps the row visible and sort-stable.
  return displayDatastreams.value.map((ds) => {
    return {
      ...ds,
      siteCodeName: ds.monitoringSite?.code ?? '',
      siteName: ds.monitoringSite?.name ?? '',
      observedPropertyName: ds.observedProperty?.name ?? '',
      processingLevelName: ds.processingLevel?.name ?? '',
    }
  })
})

// --- Cell formatters --------------------------------------------------------
const NUMBER_FORMATTER = new Intl.NumberFormat()
const formatCount = (n: unknown): string => {
  const v = Number(n)
  return Number.isFinite(v) ? NUMBER_FORMATTER.format(v) : '-'
}

const formatTableDate = (raw: unknown): string => {
  if (!raw) return '-'
  const ms = new Date(raw as string).getTime()
  return Number.isNaN(ms) ? '-' : formatDateTime(ms)
}

const { canClearPlot, clearPlot } = useClearPlot()
const onClearPlot = async () => {
  plottedOnly.value = false
  await clearPlot()
}

const plottedIds = computed(
  () => new Set(plottedDatastreams.value.map((d) => d.id))
)

// A source row reads as checked when the raw datastream or any managed
// datastream derived from it is plotted.
const isChecked = (item: Datastream) =>
  sourceGroupIds(item.id).some((id) => plottedIds.value.has(id))

// Only managed series from this source are plotted, not the raw one, so the
// row shouldn't claim the raw line is on the plot.
const isPartial = (item: Datastream) =>
  !plottedIds.value.has(item.id) && isChecked(item)

// How many managed (QC) datastreams exist for this source datastream.
const managedCount = (item: Datastream) =>
  historiesBySource.value.get(item.id)?.length ?? 0

// Rows are sources, so the edit target shows on the row it derives from.
const isEditing = (item: Datastream) =>
  !!qcDatastream.value &&
  (item.id === editSourceDatastream.value?.id ||
    item.id === qcDatastream.value.id)

const isAtCap = (item: Datastream) =>
  plottedSeries.value.length >= PLOT_CAP && !isChecked(item)

// --- Plot selection ---------------------------------------------------------
// Sources with managed datastreams can't be a single toggle: the click opens
// a chooser instead, both to plot the first time and to change the selection.
const plotDialogSource = ref<(Datastream & DatastreamExtended) | null>(null)
const plotDialogOptions = ref<ManagedDatastreamOption[]>([])
const plotDialogLoading = ref(false)

const plotDialogOpen = computed({
  get: () => !!plotDialogSource.value,
  set: (open: boolean) => {
    if (!open) plotDialogSource.value = null
  },
})

const plotDialogSelected = computed(() => {
  const source = plotDialogSource.value
  if (!source) return []
  return sourceGroupIds(source.id).filter((id) => plottedIds.value.has(id))
})

// Slots this source's group may occupy: the cap minus what other sources
// already hold, so the dialog can swap freely within its own group.
const plotDialogSlots = computed(() => {
  const source = plotDialogSource.value
  if (!source) return 0
  const group = new Set(sourceGroupIds(source.id))
  const others = plottedSeries.value.filter((d) => !group.has(d.id)).length
  return Math.max(PLOT_CAP - others, 0)
})

async function onPlotClick(item: Datastream & DatastreamExtended) {
  if (!managedCount(item)) {
    await toggleDatastream(item)
    return
  }
  plotDialogSource.value = item
  plotDialogOptions.value = []
  plotDialogLoading.value = true
  // The dialog may have closed, or moved to another source, meanwhile.
  const stillOpen = () => plotDialogSource.value?.id === item.id
  try {
    const options = await loadForSource(item.id)
    if (stillOpen()) plotDialogOptions.value = options
  } catch (e) {
    // The raw option stays selectable, so the click isn't a dead end.
    if (stillOpen()) {
      Snackbar.error(
        e instanceof Error ? e.message : 'Could not load QC datastreams.'
      )
    }
  } finally {
    if (stillOpen()) plotDialogLoading.value = false
  }
}

async function onPlotApply(ids: string[]) {
  const source = plotDialogSource.value
  plotDialogSource.value = null
  if (source) await plotSourceSelection(source.id, ids)
}

const getRowProps = ({ item }: { item: Datastream }) => ({
  class: {
    'datasets-table__row--at-cap': isAtCap(item),
    'datasets-table__row--plotted': isChecked(item),
    'datasets-table__row--editing': isEditing(item),
  },
})

const headers = reactive([
  { title: 'Plot', key: 'plot', visible: true, width: 96, sortable: false },
  { title: 'Edit', key: 'edit', visible: true, width: 96, sortable: false },
  {
    title: 'Name',
    key: 'name',
    visible: true,
  },
  {
    title: 'Site',
    key: 'siteCodeName',
    visible: true,
  },
  {
    title: 'Observed property',
    key: 'observedPropertyName',
    visible: true,
  },
  {
    title: 'Processing level',
    key: 'processingLevelName',
    visible: true,
  },
  {
    title: 'Observations',
    key: 'valueCount',
    align: 'end' as const,
    cellClass: 'num-cell',
    visible: true,
  },
  {
    title: 'Last updated',
    key: 'phenomenonEndTime',
    visible: true,
  },
])

const visibleHeaders = computed(() => headers.filter((h) => h.visible))

const selectableHeaders = computed(() =>
  headers.filter((h) => !['plot', 'edit'].includes(h.key))
)

// Single-sort default. Multi-sort was previously enabled but the
// priority badges Vuetify renders next to the sort caret crowded the
// header even when only one column was sorted, and the multi-column
// default (site â†’ property â†’ level) confused users on first paint.
const DEFAULT_SORT: Array<{ key: string; order?: 'asc' | 'desc' }> = [
  { key: 'siteCodeName', order: 'asc' },
]
const sortBy = ref<Array<{ key: string; order?: 'asc' | 'desc' }>>([
  ...DEFAULT_SORT,
])

const resetSort = () => {
  sortBy.value = [...DEFAULT_SORT]
}
</script>

<style scoped lang="scss">
.datasets-table {
  min-height: 0;
}

.datasets-table__toolbar {
  background-color: rgb(var(--v-theme-surface));
}

.datasets-table__search {
  min-width: 0;
}

.datasets-table__search :deep(.hs-query-search) {
  max-width: none;
}

.datasets-table__body {
  min-height: 0;
}

:deep(.v-table .v-data-table__tr:nth-child(even) td) {
  background: var(--hs-surface-muted);
}

/* Tint + primary leading bar so a plotted row reads even when the
   checkbox column is scrolled away. */
:deep(tbody tr.datasets-table__row--plotted > td) {
  background-color: rgba(var(--v-theme-primary), 0.05);
}

:deep(tbody tr.datasets-table__row--plotted > td:first-child) {
  box-shadow: inset 3px 0 0 rgba(var(--v-theme-primary), 0.45);
}

:deep(tbody tr.datasets-table__row--editing > td:first-child) {
  box-shadow: inset 4px 0 0 rgb(var(--v-theme-primary));
}

:deep(tbody tr:hover > td) {
  background-color: rgba(var(--v-theme-primary), 0.08) !important;
  cursor: pointer;
}

/* Disabled-at-cap rows: dim content and disable the row click cursor.
   Checkbox styling is amplified below. */
:deep(tbody tr.datasets-table__row--at-cap > td) {
  opacity: 0.45;
  cursor: not-allowed;
}

:deep(tbody tr.datasets-table__row--at-cap:hover > td) {
  background-color: transparent !important;
  cursor: not-allowed;
}

/* Tighten the data rows a touch. Vuetify's `density="compact"` lands
   around 40 px; trimming to ~34 px keeps headers & labels legible
   while fitting more datastreams above the fold. */
:deep(.v-table--density-compact tbody td) {
  height: 34px;
}

/* Sticky header gets a faint baseline so it stays visually distinct
   when rows scroll past. Box-shadow stacks under the existing border
   so we don't double-paint on the first paint. */
:deep(.v-table--fixed-header thead th) {
  box-shadow: 0 1px 0 rgba(var(--v-theme-on-surface), 0.08);
}

/* Two-line site cell: code on top, name below in muted tone. */
.site-cell {
  line-height: 1.15;
}

.site-cell__code {
  font-variant-numeric: tabular-nums;
}

.site-cell__name {
  color: rgba(var(--v-theme-on-surface), 0.6);
  font-size: 0.72rem;
  max-width: 260px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.name-cell {
  display: inline-block;
  max-width: 320px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  vertical-align: middle;
}

.num-cell {
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.date-cell {
  white-space: nowrap;
}

.datasets-table__empty {
  padding: var(--hs-space-32) var(--hs-space-16);
  color: rgba(var(--v-theme-on-surface), 0.7);
}

.plot-check {
  width: 28px;
  height: 28px;
  padding: 0;
  background: transparent;
  border: none;
  color: rgba(var(--v-theme-on-surface), 0.6);
  transition:
    background-color 120ms ease,
    color 120ms ease;
}

.plot-check:hover {
  background-color: rgba(var(--v-theme-primary), 0.1);
}

.plot-check--checked {
  color: rgb(var(--v-theme-primary));
}

.plot-check--disabled,
.plot-check--disabled:hover {
  color: rgba(var(--v-theme-on-surface), 0.25);
  background-color: transparent;
  cursor: not-allowed !important;
}

/* Count badge next to the plot checkbox showing how many managed (QC)
   datastreams exist for that source datastream. */
.managed-count {
  height: 18px;
  min-width: 18px;
  padding: 0 var(--hs-space-4);
  font-size: 0.65rem;
  font-weight: 700;
  color: rgb(var(--v-theme-primary));
  background-color: rgba(var(--v-theme-primary), 0.14);
  border-radius: var(--hs-radius-sm);
}
</style>
