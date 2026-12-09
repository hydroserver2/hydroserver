<template>
  <div class="datastream-filter-bar" data-testid="datastream-filter-bar">
    <span class="datastream-filter-bar__label hs-text-sm">Filter</span>

    <HsTableFilterMenu
      v-for="filter in filterDefinitions"
      :key="filter.key"
      :title="`Filter by ${filter.title}`"
      :label="filter.label"
      :section-label="filter.sectionLabel"
      :options="filter.options"
      :selected="filter.selected"
      :search-placeholder="`Search ${filter.sectionLabel.toLowerCase()}`"
      case-insensitive
      :empty-text="`No ${filter.sectionLabel.toLowerCase()} found`"
      @toggle="toggleDatastreamFilter(filter.key, $event)"
    >
      <template #activator="{ props: menuProps }">
        <v-btn
          v-bind="menuProps"
          variant="text"
          size="small"
          class="datastream-filter-bar__button"
          :class="{
            'datastream-filter-bar__button--active': filter.count > 0,
          }"
          :append-icon="mdiChevronDown"
          :data-testid="`filter-${filter.key}`"
          :aria-label="`Filter by ${filter.title}${
            filter.count ? ` (${filter.count} selected)` : ''
          }`"
        >
          {{ filter.label }}
          <span
            v-if="filter.count"
            class="datastream-filter-bar__count"
            :data-testid="`filter-${filter.key}-count`"
          >
            {{ filter.count }}
          </span>
        </v-btn>
      </template>
    </HsTableFilterMenu>

    <v-divider vertical class="datastream-filter-bar__divider" />

    <v-btn
      size="small"
      rounded="pill"
      :variant="plottedOnly ? 'tonal' : 'outlined'"
      :color="plottedOnly ? 'primary' : 'default'"
      :prepend-icon="mdiChartLine"
      :aria-pressed="plottedOnly"
      data-testid="plotted-only-toggle"
      class="datastream-filter-bar__toggle"
      @click="plottedOnly = !plottedOnly"
    >
      Plotted only
    </v-btn>
  </div>
</template>

<script setup lang="ts">
import { HsTableFilterMenu } from '@hydroserver/design-system/vue'
import type { HsTableFilterOption } from '@hydroserver/design-system/vue'
import { mdiChartLine, mdiChevronDown } from '@mdi/js'
import { storeToRefs } from 'pinia'
import { computed } from 'vue'
import { useDataVisStore } from '@/store/dataVisualization'
import type { QcQueryKey } from '@/utils/datastreamQuery'

const plottedOnly = defineModel<boolean>('plottedOnly', { default: false })

const store = useDataVisStore()
const {
  matchesSelectedMonitoringSite,
  matchesSelectedObservedProperty,
  matchesSelectedProcessingLevel,
  toggleDatastreamFilter,
} = store
const {
  catalogDatastreams,
  monitoringSites,
  observedProperties,
  processingLevels,
  parsedDatastreamQuery,
} = storeToRefs(store)

type CatalogDatastream = (typeof catalogDatastreams.value)[number]

const distinctCount = (values: string[]) =>
  new Set(values.map((v) => v.toLocaleLowerCase())).size

type FilterDefinition = {
  key: QcQueryKey
  label: string
  title: string
  sectionLabel: string
  options: HsTableFilterOption[]
  selected: string[]
  /** Distinct selected values, ignoring case. */
  count: number
}

// Each dropdown lists what the other two filters still leave.
const siteOptions = computed<HsTableFilterOption[]>(() => {
  const codes = new Set<string>()
  for (const ds of catalogDatastreams.value) {
    const code = ds.monitoringSite?.code
    if (
      code &&
      matchesSelectedObservedProperty(ds) &&
      matchesSelectedProcessingLevel(ds)
    )
      codes.add(code)
  }
  return monitoringSites.value
    .filter((site) => codes.has(site.code))
    .map((site) => ({ value: site.code, label: `${site.code} · ${site.name}` }))
    .sort((a, b) => a.label.localeCompare(b.label))
})

function nameOptions(
  catalog: readonly { id: string; name: string }[],
  idOf: (ds: CatalogDatastream) => string | undefined,
  matchesOthers: (ds: CatalogDatastream) => boolean
): HsTableFilterOption[] {
  const ids = new Set<string>()
  for (const ds of catalogDatastreams.value) {
    const id = idOf(ds)
    if (id && matchesOthers(ds)) ids.add(id)
  }
  const names = new Set(catalog.filter((c) => ids.has(c.id)).map((c) => c.name))
  return [...names].sort().map((name) => ({ value: name, label: name }))
}

const observedPropertyOptions = computed(() =>
  nameOptions(
    observedProperties.value,
    (ds) => ds.observedProperty?.id,
    (ds) =>
      matchesSelectedMonitoringSite(ds) && matchesSelectedProcessingLevel(ds)
  )
)

const processingLevelOptions = computed(() =>
  nameOptions(
    processingLevels.value,
    (ds) => ds.processingLevel?.id,
    (ds) =>
      matchesSelectedMonitoringSite(ds) && matchesSelectedObservedProperty(ds)
  )
)

const filterDefinitions = computed<FilterDefinition[]>(() => {
  const { filters } = parsedDatastreamQuery.value
  return [
    {
      key: 'site',
      label: 'Site',
      title: 'site',
      sectionLabel: 'Sites',
      options: siteOptions.value,
      selected: filters.site,
      count: distinctCount(filters.site),
    },
    {
      key: 'observed-property',
      label: 'Observed property',
      title: 'observed property',
      sectionLabel: 'Observed properties',
      options: observedPropertyOptions.value,
      selected: filters['observed-property'],
      count: distinctCount(filters['observed-property']),
    },
    {
      key: 'processing-level',
      label: 'Processing level',
      title: 'processing level',
      sectionLabel: 'Processing levels',
      options: processingLevelOptions.value,
      selected: filters['processing-level'],
      count: distinctCount(filters['processing-level']),
    },
  ]
})
</script>

<style scoped>
.datastream-filter-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--hs-space-8);
  padding: var(--hs-space-8) var(--hs-space-16);
  background-color: rgb(var(--v-theme-surface));
}

.datastream-filter-bar__label {
  color: var(--hs-text-secondary);
}

.datastream-filter-bar__button {
  min-width: auto;
  color: var(--hs-text-primary);
  text-transform: none;
}

.datastream-filter-bar__button--active {
  color: rgb(var(--v-theme-primary));
  background-color: rgba(var(--v-theme-primary), 0.08);
}

.datastream-filter-bar__count {
  min-width: 18px;
  margin-left: var(--hs-space-4);
  padding: 0 var(--hs-space-6);
  color: rgb(var(--v-theme-on-primary));
  font-size: var(--hs-font-2xs);
  line-height: 18px;
  text-align: center;
  background: rgb(var(--v-theme-primary));
  border-radius: var(--hs-radius-pill);
}

.datastream-filter-bar__divider {
  align-self: stretch;
  margin: var(--hs-space-4) 0;
}

.datastream-filter-bar__toggle {
  text-transform: none;
}
</style>
