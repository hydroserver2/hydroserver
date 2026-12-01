<template>
  <section
    ref="datastreamSectionRef"
    class="site-datastreams"
    aria-labelledby="site-datastreams-heading"
  >
    <!-- Reaching for the search or filters loads their names. -->
    <div
      @focusin="loadOptions()"
      @pointerdown="loadOptions()"
    >
      <SiteTableHeader
        heading-id="site-datastreams-heading"
        title="Datastreams"
        :count="total"
      >
        <template #actions>
          <div class="hs-table-actions">
            <v-btn
              size="small"
              variant="text"
              :prepend-icon="mdiChartLine"
              :to="{
                name: 'VisualizeData',
                query: { sites: monitoringSite!.id },
              }"
            >
              Visualize
            </v-btn>
            <v-btn
              size="small"
              variant="text"
              :class="{ 'site-datastreams__toggle--hidden': detailsDatastream }"
              :aria-pressed="showDatastreamIds"
              @click="showDatastreamIds = !showDatastreamIds"
            >
              {{ showDatastreamIds ? 'Display less' : 'Display more' }}
            </v-btn>
            <v-btn-page-action
              v-if="
                hasPermission(
                  PermissionResource.Datastream,
                  PermissionAction.Create,
                  workspace
                )
              "
              data-testid="add-datastream-button"
              @click="openCreate = true"
            >
              Add datastream
            </v-btn-page-action>
          </div>
        </template>
        <template #search>
          <HsQuerySearchInput
            :model-value="search"
            placeholder="Search datastreams…"
            aria-label="Search datastreams"
            :qualifiers="searchQualifiers"
            @update:model-value="updateSearch"
            @clear="clearSearch"
          />
        </template>
        <template #filters>
          <HsTableFilterMenu
            v-for="filter in filterDefinitions"
            :key="filter.key"
            v-model:search="filterSearches[filter.key]"
            :title="`Filter by ${filter.label}`"
            :label="filter.label"
            :section-label="filter.sectionLabel"
            :options="filter.options"
            :selected="parsedSearch.filters[filter.key]"
            case-insensitive
            :empty-text="
              optionsState === 'loading'
                ? 'Loading…'
                : `No ${filter.label.toLowerCase()} found`
            "
            @toggle="toggleFilter(filter.key, $event)"
          >
            <template #activator="{ props: menuProps }">
              <v-btn
                v-bind="menuProps"
                variant="text"
                size="small"
                class="site-table-header__filter-button"
                :class="{
                  'site-table-header__filter-button--active':
                    filter.selectedCount > 0,
                }"
                :append-icon="mdiChevronDown"
                :aria-label="`Filter by ${filter.label.toLowerCase()}`"
              >
                {{ filter.label }}
                <span
                  v-if="filter.selectedCount"
                  class="site-table-header__filter-count"
                >
                  {{ filter.selectedCount }}
                </span>
              </v-btn>
            </template>
          </HsTableFilterMenu>
        </template>
        <template #sort>
          <v-menu location="bottom end" attach="body">
            <template #activator="{ props: menuProps }">
              <v-btn
                v-bind="menuProps"
                variant="text"
                size="small"
                :prepend-icon="mdiSort"
                :append-icon="mdiChevronDown"
                class="site-table-header__sort-button"
              >
                {{ sortButtonLabel }}
              </v-btn>
            </template>
            <v-list class="site-datastreams__sort-menu" density="comfortable">
              <div class="site-datastreams__sort-menu-title">Sort by</div>
              <v-list-item
                v-for="option in sortOptions"
                :key="option.key"
                @click="setSortKey(option.key)"
              >
                <template #prepend>
                  <v-icon
                    :icon="mdiCheck"
                    :class="{
                      'site-datastreams__sort-check--hidden':
                        activeSort.key !== option.key,
                    }"
                  />
                </template>
                <v-list-item-title>{{ option.label }}</v-list-item-title>
              </v-list-item>
              <v-divider class="my-1" />
              <div class="site-datastreams__sort-menu-title">Order</div>
              <v-list-item
                v-for="option in sortOrderOptions"
                :key="option.order"
                @click="setSortOrder(option.order)"
              >
                <template #prepend>
                  <v-icon :icon="option.icon" />
                </template>
                <v-list-item-title>{{ option.label }}</v-list-item-title>
                <template #append>
                  <v-icon
                    :icon="mdiCheck"
                    :class="{
                      'site-datastreams__sort-check--hidden':
                        activeSort.order !== option.order,
                    }"
                  />
                </template>
              </v-list-item>
            </v-list>
          </v-menu>
        </template>
      </SiteTableHeader>
    </div>
    <div
      ref="bodyRef"
      class="site-datastreams__body"
      tabindex="-1"
      :class="{ 'site-datastreams__body--open': detailsDatastream }"
      :style="bodyStyle"
    >
      <nav
        v-if="detailsDatastream"
        ref="railRef"
        class="site-datastreams__rail"
        aria-label="Datastreams"
      >
        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          class="site-datastreams__rail-item hs-title"
          :class="{
            'site-datastreams__rail-item--selected':
              item.id === detailsDatastream.id,
          }"
          :aria-current="item.id === detailsDatastream.id ? 'true' : undefined"
          :data-testid="`datastream-rail-${item.id}`"
          @click="openDetails(item.id)"
        >
          {{ datastreamName(item) }}
        </button>
        <p
          v-if="total === 0"
          class="site-datastreams__rail-empty hs-text-sm"
        >
          No datastreams match the current filters.
        </p>
        <table class="site-datastreams__rail-more" role="presentation">
          <LoadMoreRow
            :colspan="1"
            :has-more="hasMore"
            :loading="listPending"
            :error="listError"
            @load="loadMore"
            @retry="retryList"
          />
        </table>
      </nav>

      <Transition name="datastream-slide">
        <DatastreamDetailsPanel
          v-if="detailsDatastream"
          ref="detailsPanelRef"
          class="site-datastreams__panel"
          :datastream="detailsDatastream"
          :workspace-name="workspace.name"
          :method="detailsDatastream.method"
          :observed-property="detailsDatastream.observedProperty"
          :processing-level="detailsDatastream.processingLevel"
          :unit="detailsDatastream.unit"
          :loading="detailsState === 'loading'"
          :failed="detailsState === 'error'"
          :in-results="detailsIndex >= 0 || hasMore"
          :can-step="items.length > (detailsIndex >= 0 ? 1 : 0) || hasMore"
          :can-edit="
            hasPermission(
              PermissionResource.Datastream,
              PermissionAction.Edit,
              workspace
            )
          "
          :can-view-data="canViewData(detailsDatastream)"
          :stale="isDatastreamStale(detailsDatastream)"
          :downloading="!!downloading[detailsDatastream.id]"
          @close="closeDetails"
          @step="stepDetails"
          @download="onDownload(detailsDatastream.id)"
          @open-chart="selectedChartDatastream = detailsDatastream"
          @retry="reloadOpen"
          @updated="update($event.id, $event)"
          @resources-changed="
            (id, linkedResources) => update(id, { linkedResources })
          "
        >
          <template #actions>
            <DatastreamRowActions
              :datastream="detailsDatastream"
              :workspace="workspace"
              @action="runAction($event, detailsDatastream)"
            />
          </template>
          <template v-if="showTaskRow || showTaskSkeleton" #task>
            <DatastreamTaskStrip
              data-testid="datastream-details-task"
              :tasks="linkedTasksForDatastream(detailsDatastream.id)"
              :loading="showTaskSkeleton"
            />
          </template>
        </DatastreamDetailsPanel>
      </Transition>

      <!-- Mounted only once the cards are first shown, then kept, so a link
           straight to one datastream doesn't load every card's plot. -->
      <table
        v-if="cardsShown"
        v-show="!detailsDatastream"
        class="site-datastreams__table hs-text-sm"
      >
        <tbody>
          <tr
            v-for="(item, index) in renderedDatastreams"
            :key="item.id"
            :class="{
              'site-datastreams__row--highlighted': isTargetDatastream(item.id),
            }"
            :data-datastream-id="item.id"
            :data-load-more-trigger="
              isLoadMoreTrigger(index) ? 'true' : undefined
            "
          >
            <td class="site-datastreams__name-cell" data-label="Datastream">
              <div class="site-datastreams__name-row">
                <button
                  type="button"
                  class="site-datastreams__name"
                  :title="datastreamName(item)"
                  @click="openDetails(item.id)"
                >
                  {{ datastreamName(item) }}
                </button>
                <div class="site-datastreams__id">
                  <span
                    v-if="showDatastreamIds"
                    class="hs-font-data hs-text-sm"
                    :title="item.id"
                  >
                    {{ item.id }}
                  </span>
                  <HsCopyButton
                    :value="item.id"
                    :label="datastreamName(item)"
                    :data-testid="`copy-datastream-id-${item.id}`"
                    @copied="
                      Snackbar.success('Datastream UUID copied to clipboard')
                    "
                    @error="Snackbar.error('Failed to copy datastream UUID')"
                  />
                </div>
              </div>
              <div class="site-datastreams__observation-line">
                <div
                  v-if="!canViewData(item)"
                  class="site-datastreams__private-data"
                >
                  <v-icon :icon="mdiLock" size="16" />
                  Data download restricted
                </div>
                <div v-else class="site-datastreams__observations">
                  <!-- The open panel loads the same observations; two loads at
                       once would cancel each other. -->
                  <Sparkline
                    v-if="detailsDatastream?.id !== item.id"
                    :key="`${item.id}:${item.phenomenonEndTime}`"
                    class="site-datastreams__sparkline"
                    :datastream="item"
                    :unit-name="item.unitName"
                    compact
                    @open-chart="selectedChartDatastream = item"
                    @latest-value="
                      (value) => handleLatestValueUpdate(item.id, value)
                    "
                  />
                  <div
                    class="site-datastreams__latest"
                    :class="latestStatusClass(item)"
                  >
                    <span
                      v-if="shouldShowLatestValue(item.id)"
                      class="site-datastreams__latest-item"
                    >
                      Latest <strong>{{ latestValueDisplay(item) }}</strong>
                    </span>
                    <span
                      v-if="Number(item.valueCount) > 0"
                      class="site-datastreams__latest-item"
                    >
                      {{ item.endDate }}
                    </span>
                    <span
                      v-if="Number(item.valueCount) > 0"
                      class="site-datastreams__latest-item site-datastreams__observation-count"
                    >
                      {{ formatObservationCount(item.valueCount) }} obs
                    </span>
                  </div>
                </div>
              </div>
            </td>
            <td class="site-datastreams__actions-cell" data-label="Actions">
              <DatastreamRowActions
                v-if="!detailsDatastream"
                class="site-datastreams__row-actions"
                :datastream="item"
                :workspace="workspace"
                @action="runAction($event, item)"
              />
              <v-btn
                size="small"
                variant="outlined"
                class="site-datastreams__metadata-button"
                :data-testid="`datastream-metadata-${item.id}`"
                @click="openDetails(item.id)"
              >
                View full metadata
              </v-btn>
              <div
                v-if="downloading[item.id]"
                class="site-datastreams__download"
              >
                <v-progress-circular
                  indeterminate
                  size="16"
                  width="2"
                  color="primary"
                />
                Preparing file…
              </div>
            </td>
            <td
              v-if="showTaskRow || showTaskSkeleton"
              colspan="2"
              class="site-datastreams__task-cell"
            >
              <DatastreamTaskStrip
                class="datastream-task-link--card"
                :tasks="linkedTasksForDatastream(item.id)"
                :loading="showTaskSkeleton"
              />
            </td>
          </tr>
          <tr v-if="total === 0">
            <td colspan="2" class="site-datastreams__empty">
              No datastreams match the current filters.
            </td>
          </tr>
        </tbody>
        <LoadMoreRow
          :colspan="2"
          :has-more="hasMore && allRendered"
          :loading="listPending"
          :error="listError"
          @load="loadMore"
          @retry="retryList"
        />
      </table>
    </div>

    <v-dialog
      v-if="selectedChartDatastream"
      v-model="isChartOpen"
      width="80rem"
    >
      <DatastreamPopupPlot
        :datastream="selectedChartDatastream"
        @close="isChartOpen = false"
      />
    </v-dialog>
  </section>

  <v-dialog v-model="openCreate" width="80rem">
    <DatastreamForm
      :monitoringSite="monitoringSite!"
      :workspace="workspace"
      @close="openCreate = false"
      @created="onCreated"
    />
  </v-dialog>

  <v-dialog v-model="openEdit" width="80rem">
    <DatastreamForm
      :monitoringSite="monitoringSite!"
      :workspace="workspace"
      :datastream="item"
      @close="openEdit = false"
      @updated="onUpdated"
    />
  </v-dialog>

  <v-dialog v-model="openDelete" width="40rem">
    <DatastreamDeleteCard
      :datastream="item"
      @close="openDelete = false"
      @delete="onDelete"
    />
  </v-dialog>

  <v-dialog v-model="openObservationsDelete" width="40rem">
    <ObservationsDeleteCard
      :datastream="item"
      @close="openObservationsDelete = false"
      @delete="onObservationsDelete"
    />
  </v-dialog>
</template>

<script setup lang="ts">
import DatastreamPopupPlot from '@/components/Datastream/DatastreamPopupPlot.vue'
import DatastreamForm from '@/components/Datastream/DatastreamForm.vue'
import DatastreamDeleteCard from './DatastreamDeleteCard.vue'
import Sparkline from '@/components/Sparkline.vue'
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  toRef,
  watch,
} from 'vue'
import { storeToRefs } from 'pinia'
import { useRoute, useRouter } from 'vue-router'
import { useMonitoringSiteStore } from '@/store/monitoringSite'
import { useWorkspaceStore } from '@/store/workspaces'
import {
  Datastream,
  Workspace,
} from '@hydroserver/client'
import { useWorkspacePermissions } from '@/composables/useWorkspacePermissions'
import { Snackbar } from '@/utils/notifications'
import LoadMoreRow from '@/components/base/LoadMoreRow.vue'
import {
  SITE_DATASTREAM_FILTERS,
  useSiteDatastreams,
  type SiteDatastream,
  type SiteDatastreamFilterKey,
} from '@/composables/useSiteDatastreams'
import SiteTableHeader from '@/components/Site/SiteTableHeader.vue'
import { HsTableFilterMenu, HsCopyButton } from '@hydroserver/design-system/vue'
import { downloadDatastreamCsv } from '@/utils/csvExport'
import {
  parseDatastreamQuery,
  serializeDatastreamQuery,
  type DatastreamQueryFilters,
  type DatastreamSort,
  type DatastreamSortKey,
  type DatastreamSortOrder,
} from '@/utils/datastreamSearch'
import { getTaskStatusText } from '@/utils/orchestration/taskRunDetails'
import DatastreamDetailsPanel from './DatastreamDetailsPanel.vue'
import DatastreamTaskStrip, {
  type LinkedDatastreamTask,
} from './DatastreamTaskStrip.vue'
import DatastreamRowActions, {
  type DatastreamAction,
} from './DatastreamRowActions.vue'
import ObservationsDeleteCard from '../Observation/ObservationsDeleteCard.vue'
import hs, {
  PermissionAction,
  PermissionResource,
  type EtlMapping,
  type DataProductTransformation,
} from '@hydroserver/client'
import { HsQuerySearchInput } from '@hydroserver/design-system/vue'
import {
  mdiArrowDown,
  mdiArrowUp,
  mdiCallMerge,
  mdiChartBellCurve,
  mdiChartLine,
  mdiCheck,
  mdiChevronDown,
  mdiLightningBolt,
  mdiLock,
  mdiSigma,
  mdiSort,
} from '@mdi/js'

const props = defineProps({
  workspace: { type: Object as () => Workspace, required: true },
  targetDatastreamId: { type: String, default: '' },
})

// Lets the page show how many datastreams are available (e.g. on its tab).
const emit = defineEmits<{ 'datastream-count': [count: number] }>()

type FilterOption = { value: string; label: string }
type FilterDefinition = {
  key: SiteDatastreamFilterKey
  label: string
  sectionLabel: string
  options: FilterOption[]
  selectedCount: number
}

const { monitoringSite } = storeToRefs(useMonitoringSiteStore())
const openCreate = ref(false)
const showDatastreamIds = ref(false)
const workspaceRef = toRef(props, 'workspace')
const monitoringSiteIdRef = computed(() => monitoringSite.value!.id)
const downloading = reactive<Record<string, boolean>>({})
const search = ref('')
const datastreamSectionRef = ref<any>(null)
const highlightedDatastreamId = ref('')
const DATASTREAM_HIGHLIGHT_DURATION_MS = 2500
const DATASTREAM_RENDER_BATCH_SIZE = 10
const DATASTREAM_PRELOAD_AHEAD_COUNT = 10
const renderedDatastreamCount = ref(DATASTREAM_RENDER_BATCH_SIZE)
let highlightTimeout: number | undefined
let loadMoreObserver: IntersectionObserver | undefined

const openObservationsDelete = ref(false)
function openObservationDialog(selectedItem: Datastream) {
  item.value = selectedItem
  openObservationsDelete.value = true
}

const { hasPermission } = useWorkspacePermissions(workspaceRef)
const { workspaces } = storeToRefs(useWorkspaceStore())

const canViewOrchestrationInfo = computed(() => {
  return workspaces.value.some(
    (workspace) => workspace.id === props.workspace.id
  )
})

// The open datastream lives in the URL, so it can be shared and survives a reload.
const route = useRoute()
const router = useRouter()
const detailsId = computed(() => {
  const param = route.query.details
  return String((Array.isArray(param) ? param[0] : param) ?? '')
})

const {
  items,
  total,
  siteTotal,
  loading,
  error,
  hasMore,
  loadMore,
  retry,
  parsedSearch,
  hasFilters,
  activeSort,
  optionNames,
  optionsState,
  loadOptions,
  open: detailsDatastream,
  openState: detailsState,
  reloadOpen,
  update,
  refresh,
  remove,
  added,
} = useSiteDatastreams(monitoringSiteIdRef, search, detailsId)

// Changing the search clears the rows a moment before the request starts. A
// filter also waits for its names, unless those couldn't be loaded.
const listPending = computed(
  () =>
    loading.value ||
    (total.value === null && !items.value.length && !listError.value)
)
const listError = computed(() =>
  error.value ||
  (hasFilters.value && optionsState.value === 'error' && total.value === null)
    ? 'Unable to load datastreams.'
    : undefined
)

function retryList() {
  if (optionsState.value === 'error') void loadOptions(true)
  void retry()
}

const item = ref<Datastream>(new Datastream())
const openEdit = ref(false)
const openDelete = ref(false)
function openDialog(datastream: SiteDatastream, dialog: 'edit' | 'delete') {
  // The form edits what it is given, so it gets a copy without related records.
  const {
    unitName: _unitName,
    beginDate: _beginDate,
    endDate: _endDate,
    method: _method,
    observedProperty: _observedProperty,
    processingLevel: _processingLevel,
    unit: _unit,
    ...copy
  } = datastream
  item.value = copy
  if (dialog === 'edit') openEdit.value = true
  else openDelete.value = true
}

async function onUpdated(datastream: Datastream) {
  update(datastream.id, datastream)
  if (optionsState.value === 'ready') void loadOptions(true)
  await refresh(datastream.id)
}

const onCreated = () => added()

async function onDelete() {
  const { id } = item.value
  const response = await hs.datastreams.delete(id).catch(() => null)
  if (!response?.ok) {
    Snackbar.error('Failed to delete datastream')
    return
  }
  openDelete.value = false
  remove(id)
  if (detailsId.value === id) await closeDetails()
}

const selectedChartDatastream = ref<Datastream | null>(null)
const isChartOpen = computed({
  get: () => Boolean(selectedChartDatastream.value),
  set: (isOpen) => {
    if (!isOpen) selectedChartDatastream.value = null
  },
})
const latestValues = reactive<
  Record<string, { text: string; showUnit: boolean; isBad: boolean }>
>({})
const rawEtlTasks = ref<any[]>([])
const rawDataProductTasks = ref<any[]>([])
const etlMappingsByTaskId = ref<Record<string, EtlMapping[]>>({})
const transformationsByTaskId = ref<Record<string, DataProductTransformation[]>>({})
const linkedTasksLoaded = ref(false)
const linkedTasksErrored = ref(false)
let linkedTasksRequestId = 0

const handleLatestValueUpdate = (
  datastreamId: string,
  value: { text: string; showUnit: boolean; isBad: boolean }
) => {
  latestValues[datastreamId] = value
}

const latestValueFor = (datastreamId: string) =>
  latestValues[datastreamId] || { text: '—', showUnit: false, isBad: false }

const shouldShowLatestValue = (datastreamId: string) => {
  const value = latestValueFor(datastreamId)
  return value.text !== 'No observations'
}

const latestValueDisplay = (datastream: { id: string; unitName?: string }) => {
  const value = latestValueFor(datastream.id)
  if (!value.showUnit) return value.text
  return `${value.text} ${datastream.unitName ?? ''}`.trim()
}

const latestStatusClass = (datastream: Datastream) => {
  if (isDatastreamStale(datastream)) return 'site-datastreams__latest--stale'
  const latestValue = latestValueFor(datastream.id)
  if (latestValue.isBad) return 'site-datastreams__latest--error'
  return 'site-datastreams__latest--success'
}

const filterSearches = reactive<Record<SiteDatastreamFilterKey, string>>({
  'observed-property': '',
  unit: '',
  method: '',
  'processing-level': '',
})
const filterDefinitions = computed<FilterDefinition[]>(() =>
  SITE_DATASTREAM_FILTERS.map(({ key, label, sectionLabel }) => ({
    key,
    label,
    sectionLabel,
    options: optionNames(key).map((value) => ({ value, label: value })),
    selectedCount: parsedSearch.value.filters[key].length,
  }))
)
const searchQualifiers = computed(() => [
  ...filterDefinitions.value.map((filter) => ({
    key: filter.key,
    label: filter.label,
    values: filter.options.map((item) => item.value),
  })),
  {
    key: 'sort',
    label: 'Sort',
    values: [
      'name-asc',
      'name-desc',
      'updated-asc',
      'updated-desc',
      'observations-asc',
      'observations-desc',
    ],
  },
])
const sortOptions = [
  { key: 'name' as const, label: 'Datastream name' },
  { key: 'updated' as const, label: 'Last updated' },
  { key: 'observations' as const, label: 'Observation count' },
]
const sortButtonLabel = computed(
  () =>
    sortOptions.find((option) => option.key === activeSort.value.key)?.label ??
    'Sort'
)
const sortOrderOptions = computed(() =>
  activeSort.value.key === 'name'
    ? [
        { order: 'asc' as const, label: 'A–Z', icon: mdiArrowUp },
        { order: 'desc' as const, label: 'Z–A', icon: mdiArrowDown },
      ]
    : activeSort.value.key === 'updated'
      ? [
          { order: 'asc' as const, label: 'Oldest', icon: mdiArrowUp },
          { order: 'desc' as const, label: 'Newest', icon: mdiArrowDown },
        ]
      : [
          {
            order: 'asc' as const,
            label: 'Least observations',
            icon: mdiArrowUp,
          },
          {
            order: 'desc' as const,
            label: 'Most observations',
            icon: mdiArrowDown,
          },
        ]
)
function updateSearch(value: string) {
  search.value = value
}
function clearSearch() {
  search.value = ''
}
function updateSearchFilters(filters: DatastreamQueryFilters) {
  search.value = serializeDatastreamQuery(
    filters,
    parsedSearch.value.text,
    parsedSearch.value.sort
  )
}
function toggleFilter(key: SiteDatastreamFilterKey, value: string) {
  const filters = structuredClone(
    parsedSearch.value.filters
  ) as DatastreamQueryFilters
  const index = filters[key].findIndex(
    (item) => item.toLocaleLowerCase() === value.toLocaleLowerCase()
  )
  if (index >= 0) filters[key].splice(index, 1)
  else filters[key].push(value)
  updateSearchFilters(filters)
}
function updateSort(sort: DatastreamSort) {
  search.value = serializeDatastreamQuery(
    parsedSearch.value.filters,
    parsedSearch.value.text,
    sort
  )
}
function setSortKey(key: DatastreamSortKey) {
  updateSort({
    key,
    order:
      activeSort.value.key === key
        ? activeSort.value.order
        : key === 'name'
          ? 'asc'
          : 'desc',
  })
}
function setSortOrder(order: DatastreamSortOrder) {
  updateSort({ key: activeSort.value.key, order })
}
function datastreamName(datastream: Datastream) {
  return datastream.name?.trim() || 'Unnamed datastream'
}
function formatObservationCount(value: number | string | null | undefined) {
  const count = Number(value)
  return Number.isFinite(count) ? count.toLocaleString() : '—'
}
function canViewData(datastream: Datastream) {
  return (
    !datastream.isRestricted ||
    hasPermission(
      PermissionResource.Observation,
      PermissionAction.View,
      props.workspace
    )
  )
}

const bodyRef = ref<HTMLElement>()
const detailsPanelRef = ref<InstanceType<typeof DatastreamDetailsPanel>>()
const cardsShown = ref(false)
const detailsIndex = computed(() =>
  items.value.findIndex(({ id }) => id === detailsId.value)
)

// Opening and closing never move the page. While open, the body keeps the cards'
// height so the page can't shrink, and the panel starts at the top of the visible
// area. The names and details scroll with the page. Opening from far down the cards
// starts the names where the chosen one lines up with the panel, and scrolling up
// closes the space above both.
const heldHeight = ref(0)
const panelOffset = ref(0)
const railOffset = ref(0)
const railRef = ref<HTMLElement>()
const bodyStyle = computed(() => ({
  minHeight: heldHeight.value ? `${heldHeight.value}px` : undefined,
  '--datastream-panel-offset': `${panelOffset.value}px`,
  '--datastream-rail-offset': `${railOffset.value}px`,
}))

function visibleOffset() {
  const body = bodyRef.value
  if (!body) return 0
  const scroller = body.closest('.site-details-body')
  const pinned =
    scroller && getComputedStyle(scroller).overflowY === 'auto'
      ? scroller.getBoundingClientRect().top
      : parseFloat(
          getComputedStyle(body).getPropertyValue('--v-layout-top')
        ) || 0
  return Math.max(0, Math.round(pinned - body.getBoundingClientRect().top))
}

// The page can be taller than the names, so a jump may land past their end,
// where LoadMoreRow is out of view.
function fillRail() {
  const rail = railRef.value?.getBoundingClientRect()
  if (
    rail?.height &&
    rail.bottom < window.innerHeight &&
    hasMore.value &&
    !loading.value &&
    !error.value
  )
    void loadMore()
}
watch(() => items.value.length, fillRail, { flush: 'post' })

function followScroll() {
  fillRail()
  if (!panelOffset.value && !railOffset.value) return
  const visible = visibleOffset()
  panelOffset.value = Math.min(panelOffset.value, visible)
  railOffset.value = Math.min(railOffset.value, visible)
}

onMounted(() =>
  window.addEventListener('scroll', followScroll, {
    capture: true,
    passive: true,
  })
)
onBeforeUnmount(() =>
  window.removeEventListener('scroll', followScroll, { capture: true })
)

async function openDetails(id: string) {
  const opening = !detailsDatastream.value
  // A name far down the list must not change a panel that is out of view.
  panelOffset.value = Math.max(panelOffset.value, visibleOffset())
  if (opening) {
    heldHeight.value = bodyRef.value?.offsetHeight ?? 0
    panelOffset.value = visibleOffset()
    railOffset.value = 0
    // In place before the cards are hidden.
    await nextTick()
  }
  const { datastream: _highlight, ...query } = route.query
  await router.replace({ query: { ...query, details: id } })
  await nextTick()
  if (opening) {
    const name = railRef.value?.querySelector<HTMLElement>('[aria-current]')
    railOffset.value = Math.max(0, panelOffset.value - (name?.offsetTop ?? 0))
  }
  detailsPanelRef.value?.focusTitle()
}

async function closeDetails() {
  const id = detailsId.value
  const { details: _details, ...query } = route.query
  await router.replace({ query })
  await nextTick()
  const row = bodyRef.value?.querySelector<HTMLElement>(
    `[data-datastream-id="${CSS.escape(id)}"]`
  )
  // Its card may not be loaded yet; loading every card before it would be slow.
  const focusTarget =
    row?.querySelector<HTMLElement>('.site-datastreams__name') ?? bodyRef.value
  focusTarget?.focus({ preventScroll: true })
  // The cards are back in place, so the page no longer needs propping up.
  heldHeight.value = 0
}

async function stepDetails(delta: number) {
  const from = detailsIndex.value < 0 && delta < 0 ? 0 : detailsIndex.value
  if (from + delta >= items.value.length && hasMore.value) await loadMore()
  const rows = items.value
  const next = from + delta
  // Wrap around only once the whole list is here.
  if (!rows.length || (hasMore.value && (next < 0 || next >= rows.length))) return
  void openDetails(rows[(next + rows.length) % rows.length].id)
}

function runAction(
  action: DatastreamAction,
  datastream: SiteDatastream | null
) {
  if (!datastream) return
  if (action === 'restrict') void toggleDataRestriction(datastream)
  else if (action === 'privacy') void toggleVisibility(datastream)
  else if (action === 'delete-data') openObservationDialog(datastream)
  else if (action === 'download') void onDownload(datastream.id)
  else openDialog(datastream, action)
}

watch(
  [detailsDatastream, detailsState],
  ([datastream, state]) => {
    if (!datastream && state !== 'loading') cardsShown.value = true
    if (!datastream && state === 'error')
      Snackbar.error('Unable to load datastream details')
  },
  { immediate: true }
)

// Frozen while the cards are hidden behind a panel, so filtering the names
// doesn't load plots for cards nobody can see.
const renderedDatastreams = computed<SiteDatastream[]>((shown) =>
  shown && detailsDatastream.value
    ? shown
    : items.value.slice(0, renderedDatastreamCount.value)
)

const hasMoreDatastreams = computed(
  () => renderedDatastreams.value.length < items.value.length
)
// Cards draw a plot each, so a loaded page is shown ten at a time.
const allRendered = computed(() => !hasMoreDatastreams.value)

const loadMoreTriggerIndex = computed(() => {
  if (!hasMoreDatastreams.value) return -1
  return Math.max(
    0,
    renderedDatastreams.value.length - DATASTREAM_PRELOAD_AHEAD_COUNT
  )
})

function isLoadMoreTrigger(index: number) {
  // Also the last card, for jumps that pass the earlier one (End, scroll bar).
  return (
    hasMoreDatastreams.value &&
    (index === loadMoreTriggerIndex.value ||
      index === renderedDatastreams.value.length - 1)
  )
}

function loadMoreDatastreams() {
  if (!hasMoreDatastreams.value) return
  loadMoreObserver?.disconnect()
  renderedDatastreamCount.value = Math.min(
    renderedDatastreamCount.value + DATASTREAM_RENDER_BATCH_SIZE,
    items.value.length
  )
}

async function observeLoadMoreTrigger() {
  await nextTick()
  loadMoreObserver?.disconnect()
  if (!hasMoreDatastreams.value) return

  const triggers = datastreamSectionElement()?.querySelectorAll<HTMLElement>(
    '[data-load-more-trigger="true"]'
  )
  if (!triggers?.length) return

  if (!window.IntersectionObserver) {
    renderedDatastreamCount.value = items.value.length
    return
  }

  loadMoreObserver ??= new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        loadMoreDatastreams()
      }
    },
    { root: null, threshold: 0 }
  )
  for (const trigger of triggers) loadMoreObserver.observe(trigger)
}

const deepLinkedDatastreamId = computed(() => props.targetDatastreamId.trim())

const targetDatastreamIndex = computed(() => {
  if (!deepLinkedDatastreamId.value) return -1
  return items.value.findIndex(
    (datastream) => String(datastream.id) === deepLinkedDatastreamId.value
  )
})

function isTargetDatastream(datastreamId: string) {
  return (
    !!highlightedDatastreamId.value &&
    String(datastreamId) === highlightedDatastreamId.value
  )
}

function findTargetDatastreamElement() {
  if (!deepLinkedDatastreamId.value) return null
  const section = datastreamSectionElement()
  const elements = Array.from(
    section?.querySelectorAll<HTMLElement>('[data-datastream-id]') ?? []
  )
  return (
    elements.find(
      (element) => element.dataset.datastreamId === deepLinkedDatastreamId.value
    ) ?? null
  )
}

function datastreamSectionElement(): HTMLElement | null {
  const section = datastreamSectionRef.value
  if (!section) return null
  if (section instanceof HTMLElement) return section
  return section.$el instanceof HTMLElement ? section.$el : null
}

function highlightTargetDatastream() {
  highlightedDatastreamId.value = deepLinkedDatastreamId.value
  if (highlightTimeout) window.clearTimeout(highlightTimeout)
  highlightTimeout = window.setTimeout(() => {
    highlightedDatastreamId.value = ''
  }, DATASTREAM_HIGHLIGHT_DURATION_MS)
}

let handledTargetId = ''
async function scrollToTargetDatastream() {
  const id = deepLinkedDatastreamId.value
  if (!id || id === handledTargetId || total.value === null) return
  handledTargetId = id

  // Not on the first page: open it rather than load every page before it.
  if (targetDatastreamIndex.value === -1) {
    void openDetails(id)
    return
  }

  if (targetDatastreamIndex.value >= renderedDatastreamCount.value) {
    renderedDatastreamCount.value = Math.min(
      targetDatastreamIndex.value + DATASTREAM_PRELOAD_AHEAD_COUNT + 1,
      items.value.length
    )
    await nextTick()
  }

  await nextTick()
  datastreamSectionElement()?.scrollIntoView({
    block: 'start',
    behavior: 'smooth',
  })

  window.setTimeout(() => {
    findTargetDatastreamElement()?.scrollIntoView({
      block: 'center',
      behavior: 'smooth',
    })
    highlightTargetDatastream()
  }, 80)
}

const isDatastreamStale = (datastream: Datastream) => {
  if (!datastream.phenomenonEndTime) return true
  const endTime = new Date(datastream.phenomenonEndTime)
  const seventyTwoHoursAgo = new Date(Date.now() - 72 * 60 * 60 * 1000)
  return endTime < seventyTwoHoursAgo
}

const linkedTasksForDatastream = (datastreamId: string) =>
  linkedTasksByDatastreamId.value[datastreamId] ?? []

const showTaskRow = computed(
  () => canViewOrchestrationInfo.value && linkedTasksLoaded.value
)

const showTaskSkeleton = computed(
  () =>
    canViewOrchestrationInfo.value &&
    !linkedTasksLoaded.value &&
    !linkedTasksErrored.value
)

const routeForIngestionTask = (task: any) => {
  const query: Record<string, string> = {
    workspace_id: props.workspace.id,
    task_id: String(task.id),
  }
  if (task.dataConnectionId)
    query.data_connection_id = String(task.dataConnectionId)

  return {
    name: 'OrchestrationIngestionDetails',
    params: { view: 'ingestion' },
    query,
  }
}

const dataProductRouteName = (task: any) => {
  const types = new Set(
    (transformationsByTaskId.value[task.id] ?? []).map(
      (t) => t.transformationType
    )
  )
  if (types.has('aggregation')) return 'OrchestrationAggregationDetails'
  if (types.has('derivation')) return 'OrchestrationDerivationDetails'
  if (types.has('rating_curve')) return 'OrchestrationRatingCurveDetails'
  return 'OrchestrationAggregationDetails'
}

const siteScopedRoute = (task: any, name: string, view: string) => {
  const query: Record<string, string> = {
    workspace_id: props.workspace.id,
    task_id: String(task.id),
  }
  const siteId = task.monitoringSiteId ?? monitoringSite.value?.id
  if (siteId) query.site_id = String(siteId)

  return { name, params: { view }, query }
}

const routeForDataProductTask = (task: any) =>
  siteScopedRoute(task, dataProductRouteName(task), 'aggregation')

const truncateTaskInfoPart = (value: unknown, maxLength = 250) => {
  const text = `${value ?? ''}`.trim()
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text
}

const linkedTaskDisplayName = (task: any) =>
  truncateTaskInfoPart(task.name || task.id)

const addLinkedTask = (
  grouped: Record<string, LinkedDatastreamTask[]>,
  seen: Set<string>,
  datastreamId: string,
  task: any,
  config: Pick<LinkedDatastreamTask, 'label' | 'icon' | 'route'> &
    Partial<Pick<LinkedDatastreamTask, 'iconClass'>>
) => {
  const key = `${datastreamId}:${task.id}`
  if (seen.has(key)) return
  seen.add(key)
  grouped[datastreamId] ??= []
  grouped[datastreamId].push({
    id: String(task.id),
    name: task.name,
    displayName: linkedTaskDisplayName(task),
    label: config.label,
    icon: config.icon,
    iconClass: config.iconClass ?? '',
    status: getTaskStatusText(task),
    lastRunAt: task.latestRun?.startedAt ?? task.latestRun?.finishedAt ?? null,
    route: config.route,
  })
}

const loadLinkedTasks = async () => {
  const requestId = ++linkedTasksRequestId
  linkedTasksLoaded.value = false
  linkedTasksErrored.value = false
  const site = monitoringSite.value
  if (!canViewOrchestrationInfo.value || !site || !props.workspace?.id) {
    rawEtlTasks.value = []
    rawDataProductTasks.value = []
    etlMappingsByTaskId.value = {}
    transformationsByTaskId.value = {}
    return
  }

  try {
    const [etlTasks, dataProductTasks] = await Promise.all([
      hs.tasks.listAllItems({
        monitoringSiteId: [site.id],
        sortby: ['name'],
      }),
      hs.dataProductTasks.listAllItems({
        monitoringSiteId: [site.id],
        sortby: ['name'],
      }),
    ])
    if (requestId !== linkedTasksRequestId) return

    const etlTaskIds = etlTasks.map((t: any) => t.id)
    const dataProductTaskIds = dataProductTasks.map((t: any) => t.id)

    const [mappings, transformations] = await Promise.all([
      etlTaskIds.length
        ? hs.etlMappings.listAllItems({ etlTaskId: etlTaskIds } as any)
        : Promise.resolve([]),
      dataProductTaskIds.length
        ? hs.dataProductTransformations.listAllItems({
            taskId: dataProductTaskIds,
          } as any)
        : Promise.resolve([]),
    ])
    if (requestId !== linkedTasksRequestId) return

    const groupById = <T extends Record<string, any>>(
      items: T[],
      key: string
    ): Record<string, T[]> => {
      const grouped: Record<string, T[]> = {}
      for (const item of items) {
        ;(grouped[item[key]] ??= []).push(item)
      }
      return grouped
    }

    rawEtlTasks.value = etlTasks ?? []
    rawDataProductTasks.value = dataProductTasks ?? []
    etlMappingsByTaskId.value = groupById(mappings ?? [], 'etlTaskId')
    transformationsByTaskId.value = groupById(transformations ?? [], 'taskId')
    linkedTasksLoaded.value = true
  } catch (error) {
    if (requestId !== linkedTasksRequestId) return
    console.error('Error fetching linked datastream tasks', error)
    linkedTasksErrored.value = true
    rawEtlTasks.value = []
    rawDataProductTasks.value = []
    etlMappingsByTaskId.value = {}
    transformationsByTaskId.value = {}
  }
}

const linkedTasksByDatastreamId = computed<
  Record<string, LinkedDatastreamTask[]>
>(() => {
  if (!linkedTasksLoaded.value) return {}
  const grouped: Record<string, LinkedDatastreamTask[]> = {}
  const seen = new Set<string>()

  for (const task of rawEtlTasks.value) {
    for (const mapping of etlMappingsByTaskId.value[task.id] ?? []) {
      const datastreamId = mapping.targetDatastreamId
      if (!datastreamId) continue
      addLinkedTask(grouped, seen, String(datastreamId), task, {
        label: 'Fed by',
        icon: mdiLightningBolt,
        iconClass: 'datastream-task-link__icon--source',
        route: routeForIngestionTask(task),
      })
    }
  }

  for (const task of rawDataProductTasks.value) {
    const taskTransformations = transformationsByTaskId.value[task.id] ?? []
    const transformationsOfType = (type: string) =>
      taskTransformations.filter((t) => t.transformationType === type)
    const transformationGroups = [
      {
        label: 'Aggregated by',
        icon: mdiCallMerge,
        iconClass: 'datastream-task-link__icon--aggregation',
        transformations: transformationsOfType('aggregation'),
      },
      {
        label: 'Derived by',
        icon: mdiSigma,
        iconClass: 'datastream-task-link__icon--derived',
        transformations: transformationsOfType('derivation'),
      },
      {
        label: 'Rating curve',
        icon: mdiChartBellCurve,
        iconClass: 'datastream-task-link__icon--rating-curve',
        transformations: transformationsOfType('rating_curve'),
      },
    ]
    for (const group of transformationGroups) {
      for (const transformation of group.transformations) {
        const datastreamId = transformation.outputDatastreamId
        if (!datastreamId) continue
        addLinkedTask(grouped, seen, String(datastreamId), task, {
          label: group.label,
          icon: group.icon,
          iconClass: group.iconClass,
          route: routeForDataProductTask(task),
        })
      }
    }
  }

  return grouped
})

watch(
  [() => props.workspace.id, canViewOrchestrationInfo, monitoringSiteIdRef],
  () => {
    void loadLinkedTasks()
  },
  { immediate: true }
)

watch(
  [
    deepLinkedDatastreamId,
    total,
  ],
  () => {
    void scrollToTargetDatastream()
  },
  { immediate: true, flush: 'post' }
)

watch(
  search,
  () => {
    renderedDatastreamCount.value = Math.min(
      DATASTREAM_RENDER_BATCH_SIZE,
      items.value.length
    )
  },
  { flush: 'post' }
)

watch(
  [
    renderedDatastreamCount,
    () => items.value.length,
    () => !!detailsDatastream.value,
  ],
  () => {
    renderedDatastreamCount.value = Math.min(
      Math.max(renderedDatastreamCount.value, DATASTREAM_RENDER_BATCH_SIZE),
      items.value.length
    )
    void observeLoadMoreTrigger()
  },
  { immediate: true, flush: 'post' }
)

onBeforeUnmount(() => {
  if (highlightTimeout) window.clearTimeout(highlightTimeout)
  loadMoreObserver?.disconnect()
})

const onDownload = async (datastreamId: string) => {
  if (downloading[datastreamId]) return
  downloading[datastreamId] = true

  try {
    await downloadDatastreamCsv(datastreamId)
  } catch (err: any) {
    console.error('Error downloading datastream CSV', err)
    Snackbar.error(err.message)
  } finally {
    downloading[datastreamId] = false
  }
}

// Shown at once, and put back if the server refuses.
async function toggle(
  { id }: Datastream,
  field: 'isRestricted' | 'isPrivate',
  value: boolean
) {
  update(id, { [field]: value })
  const response = await hs.datastreams
    .update({ id, [field]: value })
    .catch(() => null)
  if (response?.ok) return
  update(id, { [field]: !value })
  Snackbar.error('Unable to update datastream')
}

const toggleDataRestriction = (datastream: Datastream) =>
  toggle(datastream, 'isRestricted', !datastream.isRestricted)
const toggleVisibility = (datastream: Datastream) =>
  toggle(datastream, 'isPrivate', !datastream.isPrivate)

async function onObservationsDelete() {
  try {
    await hs.datastreams.deleteObservations(item.value.id)
    await refresh(item.value.id)
  } catch (error) {
    console.error('Failed to delete observations', error)
    Snackbar.error('Failed to delete observations')
  }
  openObservationsDelete.value = false
}

watch(siteTotal, (count) => {
  if (count !== null) emit('datastream-count', count)
})
</script>

<style scoped>
/* Datastream list — plain card list (replaces the Vuetify data table for full
   layout control), modelled on the Claude Design "strip" prototype. */
.datastream-list {
  --datastream-list-grid: minmax(0, 1.1fr) minmax(0, 1.3fr) 10.75rem;
  --datastream-list-inline: calc(0.75rem + 1px + 0.85rem);
  padding: 0 0 0.75rem;
  background: #fafbfc;
  overflow: visible;
}

.datastream-list__head {
  position: sticky;
  top: 0;
  z-index: 1;
  display: grid;
  grid-template-columns: var(--datastream-list-grid);
  gap: 1.25rem;
  padding: 0.5rem var(--datastream-list-inline);
  background: rgb(var(--v-theme-surface));
  border-bottom: 1px solid #e2e5e9;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.56);
}

.datastream-list__head-actions {
  text-align: right;
}

.ds-card {
  margin: 0.5rem 0.75rem 0;
  background: #fff;
  border: 1px solid #e2e5e9;
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.05);
}

.ds-card--highlighted {
  border-color: #1565c0;
  box-shadow: 0 0 0 2px rgba(21, 101, 192, 0.18);
}

.ds-card__grid {
  display: grid;
  grid-template-columns: var(--datastream-list-grid);
  gap: 1.25rem;
  padding: 0.6rem 0.85rem;
}

.ds-card__grid > .datastream-actions {
  align-items: flex-end;
}

.datastream-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.35rem;
  padding: 0.75rem 1rem;
  background: rgb(var(--v-theme-secondary));
  color: rgb(var(--v-theme-on-secondary));
  border-radius: 12px 12px 0 0;
}

.datastream-toolbar__left {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  flex: 1 1 420px;
  min-width: 220px;
}

.datastream-toolbar__actions {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.3rem;
  margin-left: auto;
}

.datastream-toolbar__title {
  margin: 0;
  line-height: 1.2;
  color: inherit;
}

.datastream-toolbar :deep(.v-field__input) {
  color: rgb(var(--v-theme-on-secondary));
}

.datastream-toolbar :deep(.v-field__prepend-inner) {
  color: rgba(var(--v-theme-on-secondary), 0.8);
}

.datastream-toolbar :deep(.v-label) {
  color: rgba(var(--v-theme-on-secondary), 0.8);
}

.datastream-toolbar :deep(.v-field__outline__start),
.datastream-toolbar :deep(.v-field__outline__end) {
  border-color: rgba(var(--v-theme-on-secondary), 0.5);
}

.datastream-toolbar :deep(.v-field__outline__notch) {
  border-color: rgba(var(--v-theme-on-secondary), 0.5);
}

.datastream-toolbar :deep(.v-field__clearable) {
  color: rgba(var(--v-theme-on-secondary), 0.9);
}

.datastream-search {
  max-width: 260px;
  min-width: 200px;
  flex: 0 1 260px;
}

@media (max-width: 1200px) {
  .datastream-toolbar__left {
    flex-direction: column;
    align-items: flex-start;
  }

  .datastream-search {
    max-width: 100%;
    flex: 1 1 100%;
  }
}

.datastream-latest {
  display: flex;
  flex-direction: column;
  padding-top: 0;
}

.datastream-mobile-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  padding: 0.6rem;
}

.datastream-card {
  padding: 0.6rem;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.datastream-card--highlighted {
  border-color: #1565c0;
  box-shadow: 0 0 0 2px rgba(21, 101, 192, 0.18);
}

.datastream-card__content {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.datastream-card__icons {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.datastream-card__actions {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.datastream-card__meta-btn {
  align-self: flex-start;
}

.datastream-title {
  max-width: 360px;
  overflow-wrap: anywhere;
}

.datastream-info-list,
.datastream-time-list {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding-top: 0;
}

.datastream-line {
  margin: 0;
  line-height: 1.3;
}

.datastream-id {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.datastream-actions {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
}

.datastream-actions__icons {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 32px;
  flex-wrap: wrap;
}

.datastream-download {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

@media (max-width: 960px) {
  .datastream-search {
    max-width: 100%;
    flex: 1 1 100%;
  }
}

@media (max-width: 700px) {
  .datastream-toolbar__left,
  .datastream-toolbar__actions {
    width: 100%;
  }

  .datastream-toolbar__left {
    flex-direction: column;
    align-items: stretch;
  }

  .datastream-toolbar__actions {
    justify-content: flex-start;
  }

  .datastream-toolbar__actions :deep(.v-btn) {
    width: 100%;
    justify-content: center;
  }

  .datastream-info-list,
  .datastream-time-list {
    gap: 0.35rem;
  }

  .datastream-copy-btn {
    min-width: 40px;
    min-height: 40px;
  }
}

@media (min-width: 961px) {
  .datastream-info-list,
  .datastream-time-list {
    gap: 0.2rem;
  }
}
/* Site details datastream table */
.site-datastreams {
  min-width: 0;
}
.site-datastreams__row-actions,
.site-datastreams__private-data,
.site-datastreams__latest {
  display: flex;
  align-items: center;
}
.site-datastreams__empty,
.site-datastreams__details dt,
.site-datastreams__latest {
  color: var(--hs-text-secondary);
}
.site-datastreams__name:hover,
.site-datastreams__name:focus-visible {
  color: rgb(var(--v-theme-primary));
}
/* Opening a datastream collapses the cards to a list of names and slides its
   details in beside them, below the search and filters. */
.site-datastreams {
  container: site-datastreams / inline-size;
}
/* Otherwise the browser scrolls to follow whatever sits below the table when
   the panel makes it taller. The site body scrolls on desktop, the page on phones. */
:global(html:has(.site-datastreams__body)),
:global(.site-details-body:has(.site-datastreams__body)) {
  overflow-anchor: none;
}
/* Keeps its space, so the header doesn't rewrap when a datastream opens. */
.site-datastreams__toggle--hidden {
  visibility: hidden;
}
.site-datastreams__body {
  position: relative;
  overflow-x: clip;
  outline: none;
}
.site-datastreams__body--open {
  display: grid;
  grid-template-columns: 14rem minmax(0, 1fr);
  gap: var(--hs-space-12);
  align-items: start;
  padding-top: var(--hs-space-8);
}
.site-datastreams__rail {
  position: relative;
  margin-top: var(--datastream-rail-offset, 0);
  overflow: hidden;
  background: var(--hs-surface);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-md);
}
.site-datastreams__panel {
  margin-top: var(--datastream-panel-offset, 0);
}
.site-datastreams__rail-item {
  display: block;
  width: 100%;
  padding: var(--hs-space-10) var(--hs-space-12);
  color: var(--hs-text-primary);
  text-align: start;
  overflow-wrap: anywhere;
  border-inline-start: 3px solid transparent;
}
.site-datastreams__rail-item + .site-datastreams__rail-item {
  border-top: 1px solid var(--hs-border);
}
.site-datastreams__rail-item:hover {
  background: var(--hs-surface-muted);
}
.site-datastreams__rail-item:focus-visible {
  outline: 2px solid var(--hs-primary);
  outline-offset: -2px;
}
.site-datastreams__rail-item--selected {
  color: var(--hs-primary);
  background: color-mix(in srgb, var(--hs-primary) 10%, var(--hs-surface));
  border-inline-start-color: var(--hs-primary);
}
.site-datastreams__rail-more {
  width: 100%;
}
.site-datastreams__rail-empty {
  margin: 0;
  padding: var(--hs-space-12);
  color: var(--hs-text-secondary);
}
.datastream-slide-enter-active,
.datastream-slide-leave-active {
  transition: transform 0.24s cubic-bezier(0.2, 0, 0, 1);
}
.datastream-slide-enter-from,
.datastream-slide-leave-to {
  transform: translateX(calc(100% + var(--hs-space-16)));
}
/* Slides out over the cards, which are already back underneath. */
.datastream-slide-leave-active {
  position: absolute;
  top: var(--hs-space-8);
  right: 0;
  z-index: 1;
  width: calc(100% - 14rem - var(--hs-space-12));
}
@container site-datastreams (width < 40rem) {
  .site-datastreams__body--open {
    grid-template-columns: minmax(0, 1fr);
  }
  .site-datastreams__rail {
    display: none;
  }
  .datastream-slide-leave-active {
    width: 100%;
  }
}
@media (prefers-reduced-motion: reduce) {
  .datastream-slide-enter-active,
  .datastream-slide-leave-active {
    transition: none;
  }
}
/* The rows sit directly on the page's tab card: no extra bordered wrapper or
   tinted backdrop, just the filter bar and one card per datastream. */
.site-datastreams__table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
}
.site-datastreams__table tbody {
  display: flex;
  flex-direction: column;
  gap: var(--hs-space-8);
  padding: var(--hs-space-8) 0 0;
}
.site-datastreams__table tbody tr {
  position: relative;
  display: block;
  overflow: hidden;
  background: var(--hs-surface);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-md);
}
.site-datastreams__table tbody tr.site-datastreams__row--highlighted {
  border-color: rgb(var(--v-theme-primary));
  box-shadow: 0 0 0 var(--hs-space-2) rgb(var(--v-theme-primary) / 0.18);
}
.site-datastreams__table td {
  padding: var(--hs-space-12);
  vertical-align: top;
}
.site-datastreams__name-cell {
  min-width: 28rem;
}
.site-datastreams__name-row {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: var(--hs-space-8);
}
.site-datastreams__name {
  flex: 0 1 auto;
  text-align: start;
  min-width: 0;
  overflow: hidden;
  color: var(--hs-text-primary);
  font-size: var(--hs-font-md);
  font-weight: var(--hs-font-weight-semibold);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.site-datastreams__id {
  display: flex;
  flex: 0 0 auto;
  gap: var(--hs-space-4);
  align-items: center;
  min-width: 0;
  color: var(--hs-text-muted);
  font-size: var(--hs-font-2xs);
}
.site-datastreams__id span {
  color: var(--hs-text-primary);
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.site-datastreams__observation-line {
  margin-top: var(--hs-space-8);
}
.site-datastreams__observations {
  display: flex;
  gap: var(--hs-space-12);
  align-items: center;
}
.site-datastreams__sparkline {
  flex: 0 0 calc(5 * var(--hs-space-32));
  min-width: 0;
}
.site-datastreams__latest {
  flex-wrap: nowrap;
  gap: var(--hs-space-8);
  min-width: 0;
  font-size: var(--hs-font-sm);
  white-space: nowrap;
}
.site-datastreams__latest-item {
  display: inline-flex;
  gap: var(--hs-space-8);
  align-items: center;
}
.site-datastreams__latest-item + .site-datastreams__latest-item::before {
  width: var(--hs-space-4);
  height: var(--hs-space-4);
  content: '';
  background: currentColor;
  border-radius: 50%;
}
.site-datastreams__latest--stale {
  color: var(--hs-text-muted);
}
.site-datastreams__latest--error {
  color: var(--hs-error);
}
.site-datastreams__latest--success {
  color: var(--hs-success);
}
.site-datastreams__observation-count {
  color: var(--hs-text-secondary);
}
.site-datastreams__private-data {
  gap: var(--hs-space-6);
  min-height: var(--hs-space-32);
}
.site-datastreams__actions-cell {
  width: 1%;
  white-space: nowrap;
  display: flex;
  gap: var(--hs-space-8);
  align-items: center;
  justify-content: flex-end;
}
.site-datastreams__task-cell {
  display: block;
  width: 100%;
  padding: 0 !important;
}
.site-datastreams__row-actions {
  order: 2;
  justify-content: flex-end;
  gap: var(--hs-space-2);
}
.site-datastreams__metadata-button {
  order: 1;
  flex: none;
  margin: 0;
}
.site-datastreams__download {
  order: 3;
  display: flex;
  gap: var(--hs-space-6);
  align-items: center;
  margin: 0;
  color: var(--hs-text-secondary);
  font-size: var(--hs-font-2xs);
}
.site-datastreams__empty {
  padding: var(--hs-space-16) !important;
  text-align: center;
}
.site-datastreams__sort-menu {
  min-width: 17rem;
  max-height: 20rem;
  padding-block: var(--hs-space-8);
  overflow-y: auto;
}
.site-datastreams__sort-menu-title {
  padding: var(--hs-space-8) var(--hs-space-16);
  color: var(--hs-text-secondary);
  font-size: var(--hs-font-sm);
  font-weight: var(--hs-font-weight-semibold);
}
.site-datastreams__sort-check--hidden {
  visibility: hidden;
}
@media (min-width: 60.0625rem) {
  .site-datastreams__table tbody tr {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
  }
  .site-datastreams__name-cell {
    display: block;
    width: auto;
    min-width: 0;
  }
  .site-datastreams__actions-cell {
    position: static;
    grid-column: 2;
    grid-row: 1;
    width: max-content;
  }
  .site-datastreams__task-cell {
    grid-column: 1 / -1;
  }
}
@media (max-width: 60rem) {
  .site-datastreams__table,
  .site-datastreams__table tbody,
  .site-datastreams__table tr,
  .site-datastreams__table td {
    display: block;
    width: 100%;
  }
  /* Keep the cards stacked with a gap between them. */
  .site-datastreams__table tbody {
    display: flex;
    flex-direction: column;
  }
  .site-datastreams__table tbody tr {
    padding: 0;
  }
  .site-datastreams__table td {
    padding: var(--hs-space-6) var(--hs-space-12);
  }
  .site-datastreams__name-cell {
    padding-top: var(--hs-space-12) !important;
    min-width: 0;
  }
  .site-datastreams__actions-cell {
    position: static;
    padding-bottom: var(--hs-space-12) !important;
  }
  .site-datastreams__task-cell {
    padding: 0 !important;
  }
  .site-datastreams__row-actions {
    justify-content: flex-start;
  }
}
@media (max-width: 40rem) {
  .site-datastreams__sparkline {
    flex-basis: calc(4 * var(--hs-space-32));
  }
  /* Phone cards are too narrow for value, date, and count on one line: let
     them wrap below the sparkline instead of being clipped by the card. */
  .site-datastreams__observations {
    flex-wrap: wrap;
    row-gap: var(--hs-space-4);
  }
  .site-datastreams__latest {
    flex-wrap: wrap;
    row-gap: var(--hs-space-2);
    white-space: normal;
  }
  .site-datastreams__latest-item {
    white-space: nowrap;
  }
}
</style>
