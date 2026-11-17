<template>
  <v-card class="datastream-info-card" rounded="lg">
    <div class="d-flex align-start ga-3 pa-4 bg-surface-subtle">
      <v-avatar color="primary" variant="tonal" size="40" class="flex-shrink-0">
        <v-icon :icon="mdiDatabaseOutline" />
      </v-avatar>
      <div class="flex-grow-1" style="min-width: 0">
        <div class="hs-label text-medium-emphasis">Datastream Information</div>
        <div v-if="datastream.name" class="hs-heading mt-1">
          {{ datastream.name }}
        </div>
        <div
          v-if="datastream.description"
          class="hs-text-sm text-medium-emphasis mt-1"
        >
          {{ datastream.description }}
        </div>
        <div class="d-flex flex-wrap ga-2 mt-3">
          <v-chip
            v-if="datastream.monitoringSite"
            size="small"
            color="primary"
            variant="tonal"
            :prepend-icon="mdiMapMarker"
            :title="`Filter table by site: ${datastream.monitoringSite.name}`"
            @click="filterBySite"
          >
            {{ datastream.monitoringSite.code || datastream.monitoringSite.name || '–' }}
          </v-chip>
          <v-chip
            v-if="datastream.observedProperty"
            size="small"
            color="default"
            variant="tonal"
            :prepend-icon="mdiWater"
            :title="`Filter table by observed property: ${datastream.observedProperty.name}`"
            @click="filterByObservedProperty"
          >
            {{ datastream.observedProperty.name || '–' }}
          </v-chip>
          <v-chip
            v-if="datastream.processingLevel"
            size="small"
            color="default"
            variant="tonal"
            :prepend-icon="mdiLayers"
            :title="`Filter table by processing level: ${datastream.processingLevel.name}`"
            @click="filterByProcessingLevel"
          >
            {{ datastream.processingLevel.code || '–' }}
          </v-chip>
          <v-chip
            size="small"
            color="default"
            variant="tonal"
            :prepend-icon="mdiCounter"
          >
            {{ datastream.valueCount?.toLocaleString() ?? 0 }} observations
          </v-chip>
          <v-chip
            size="small"
            :color="datastream.isPrivate ? 'warning' : 'success'"
            variant="tonal"
            :prepend-icon="datastream.isPrivate ? mdiLock : mdiLockOpenVariant"
          >
            {{ datastream.isPrivate ? 'Private' : 'Public' }}
          </v-chip>
        </div>
      </div>
      <v-btn
        :loading="downloading"
        :prepend-icon="mdiDownload"
        variant="outlined"
        color="default"
        class="flex-shrink-0"
        @click="downloadDatastream(datastream.id)"
      >
        Download CSV
      </v-btn>
    </div>

    <v-divider />

    <v-card-text class="pa-0 bg-surface-muted">
      <v-expansion-panels
        v-model="expandedPanels"
        multiple
        variant="accordion"
        class="datastream-info-panels"
      >
        <v-expansion-panel value="general">
          <v-expansion-panel-title>
            <template #default>
              <v-icon :icon="mdiInformationOutline" color="primary" class="me-3" />
              <span class="font-weight-medium">General</span>
            </template>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <MetadataList :items="generalItems">
              <template #value="{ item }">
                <template v-if="item.label === 'Tags'">
                  <span v-if="!Object.keys(item.value as Tags).length" class="text-medium-emphasis">
                    No tags
                  </span>
                  <div v-else class="d-flex flex-wrap ga-1 mt-1">
                    <v-chip
                      v-for="[key, value] in Object.entries(item.value as Tags)"
                      :key="key"
                      size="small"
                      color="default"
                      variant="tonal"
                      class="tag-chip"
                    >
                      <strong>{{ key }}</strong>:&nbsp;{{ value }}
                    </v-chip>
                  </div>
                </template>
                <template v-else>
                  <span>{{ item.value ?? '–' }}</span>
                </template>
              </template>
            </MetadataList>
          </v-expansion-panel-text>
        </v-expansion-panel>

        <v-expansion-panel value="location">
          <v-expansion-panel-title>
            <template #default>
              <v-icon :icon="mdiMapMarkerOutline" color="primary" class="me-3" />
              <span class="font-weight-medium">Site &amp; Location</span>
            </template>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <MetadataList :items="locationItems" />
          </v-expansion-panel-text>
        </v-expansion-panel>

        <v-expansion-panel value="method">
          <v-expansion-panel-title>
            <template #default>
              <v-icon :icon="mdiGauge" color="primary" class="me-3" />
              <span class="font-weight-medium">Method</span>
            </template>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <MetadataList :items="methodItems" />
          </v-expansion-panel-text>
        </v-expansion-panel>

        <v-expansion-panel value="observedProperty">
          <v-expansion-panel-title>
            <template #default>
              <v-icon :icon="mdiWaterOutline" color="primary" class="me-3" />
              <span class="font-weight-medium">Observed Property</span>
            </template>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <MetadataList :items="observedPropertyItems" />
          </v-expansion-panel-text>
        </v-expansion-panel>

        <v-expansion-panel value="unit">
          <v-expansion-panel-title>
            <template #default>
              <v-icon :icon="mdiRuler" color="primary" class="me-3" />
              <span class="font-weight-medium">Unit</span>
            </template>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <MetadataList :items="unitItems" />
          </v-expansion-panel-text>
        </v-expansion-panel>

        <v-expansion-panel value="processingLevel">
          <v-expansion-panel-title>
            <template #default>
              <v-icon :icon="mdiLayersOutline" color="primary" class="me-3" />
              <span class="font-weight-medium">Processing Level</span>
            </template>
          </v-expansion-panel-title>
          <v-expansion-panel-text>
            <MetadataList :items="processingLevelItems" />
          </v-expansion-panel-text>
        </v-expansion-panel>
      </v-expansion-panels>
    </v-card-text>

    <v-divider />

    <v-card-actions class="pa-3 ga-2 bg-surface-subtle">
      <v-spacer />
      <v-btn-cancel @click="$emit('close')">Cancel</v-btn-cancel>
      <v-btn
        variant="tonal"
        color="primary"
        :prepend-icon="mdiPlus"
        @click="addToPlot(datastream)"
      >
        Add to Current Plot
      </v-btn>
      <v-btn-page-action
        type="submit"
        :prepend-icon="mdiChartLine"
        @click="clearAndPlot(datastream)"
      >
        Clear and Plot
      </v-btn-page-action>
    </v-card-actions>
  </v-card>
</template>

<script setup lang="ts">
import { mdiChartLine, mdiCounter, mdiDatabaseOutline, mdiDownload, mdiGauge, mdiInformationOutline, mdiLayers, mdiLayersOutline, mdiLock, mdiLockOpenVariant, mdiMapMarker, mdiMapMarkerOutline, mdiPlus, mdiRuler, mdiWater, mdiWaterOutline } from '@mdi/js'
import { useDataVisStore } from '@/store/dataVisualization'
import { storeToRefs } from 'pinia'
import { computed, ref, h } from 'vue'
import {
  DATASTREAM_TYPE_LABELS,
  Datastream,
  type DatastreamExtended,
  type Tags,
} from '@hydroserver/client'
import { formatTimeWithZone } from '@/utils/time'
import { downloadDatastreamCsv } from '@/utils/csvExport'

const props = defineProps({
  datastream: {
    type: Object as () => Datastream & DatastreamExtended,
    required: true,
  },
})
const emit = defineEmits(['close'])

const {
  selectedMonitoringSites,
  selectedObservedPropertyNames,
  selectedProcessingLevelNames,
} = storeToRefs(useDataVisStore())
const { plotDatastream, setPlottedDatastreams } = useDataVisStore()
const downloading = ref(false)
const tags = computed<Tags>(() => props.datastream.tags ?? {})
const expandedPanels = ref<string[]>(['general'])

function filterBySite() {
  const monitoringSite = props.datastream.monitoringSite
  if (!monitoringSite) return
  selectedMonitoringSites.value = [monitoringSite]
  emit('close')
}

function filterByObservedProperty() {
  const name = props.datastream.observedProperty?.name
  if (!name) return
  selectedObservedPropertyNames.value = [name]
  emit('close')
}

function filterByProcessingLevel() {
  const name = props.datastream.processingLevel?.name
  if (!name) return
  selectedProcessingLevelNames.value = [name]
  emit('close')
}

const MetadataList = (props: { items: { label: string; value: any; data?: boolean }[] }, { slots }: any) =>
  h(
    'dl',
    { class: 'metadata-list' },
    props.items.flatMap((item, index) => [
      h('dt', { key: `k-${index}`, class: 'metadata-list__key' }, item.label),
      h(
        'dd',
        {
          key: `v-${index}`,
          class: ['metadata-list__value', { 'hs-font-data': item.data }],
        },
        slots.value
          ? slots.value({ item })
          : [item.value === null || item.value === undefined || item.value === '' ? '–' : String(item.value)]
      ),
    ])
  )

const downloadDatastream = async (id: string) => {
  downloading.value = true
  try {
    await downloadDatastreamCsv(id)
  } catch (error) {
    console.error('Error downloading datastream', error)
  }
  downloading.value = false
}

const addToPlot = async (datastream: Datastream) => {
  emit('close')
  await plotDatastream(datastream)
}

const clearAndPlot = async (datastream: Datastream) => {
  emit('close')
  await setPlottedDatastreams([datastream])
}

const d = computed(() => props.datastream)

const generalItems = computed(() => [
  { label: 'Workspace Name', value: d.value.workspace?.name },
  { label: 'Datastream Name', value: d.value.name },
  { label: 'Description', value: d.value.description },
  { label: 'Number Of Observations', value: d.value.valueCount?.toLocaleString(), data: true },
  { label: 'Date Last Updated', value: formatTimeWithZone(d.value.phenomenonEndTime), data: true },
  { label: 'Begin Date', value: formatTimeWithZone(d.value.phenomenonBeginTime), data: true },
  { label: 'End Date', value: formatTimeWithZone(d.value.phenomenonEndTime), data: true },
  { label: 'Type', value: DATASTREAM_TYPE_LABELS[d.value.type] ?? d.value.type },
  { label: 'Sample Medium', value: d.value.sampledMedium },
  { label: 'No-data Value', value: d.value.noDataValue, data: true },
  { label: 'Id', value: d.value.id, data: true },
  { label: 'Aggregation Statistic', value: d.value.aggregationStatistic },
  { label: 'Intended Time Spacing', value: d.value.intendedTimeSpacing },
  { label: 'Intended Time Spacing Unit', value: d.value.intendedTimeSpacingUnit },
  { label: 'Time Aggregation Interval', value: d.value.timeAggregationInterval },
  { label: 'Time Aggregation Interval Unit', value: d.value.timeAggregationIntervalUnit },
  { label: 'Tags', value: tags.value },
  { label: 'Is Private', value: d.value.isPrivate ? 'Yes' : 'No' },
  { label: 'Data Download', value: d.value.isRestricted ? 'Restricted' : 'Allowed' },
])

const locationItems = computed(() => {
  const t = d.value.monitoringSite
  if (!t) return []
  const l = t
  return [
    { label: 'Site Name', value: t.name },
    { label: 'Site Code', value: t.code },
    { label: 'Description', value: t.description },
    { label: 'Site Type', value: t.type },
    { label: 'Latitude', value: l.latitude, data: true },
    { label: 'Longitude', value: l.longitude, data: true },
    { label: 'Elevation (m)', value: l.elevationM, data: true },
    { label: 'Elevation Datum', value: l.elevationDatum },
    { label: 'State/Province/Region', value: l.adminArea1 },
    { label: 'County/District', value: l.adminArea2 },
    { label: 'Country', value: l.country },
    { label: 'Is Private', value: t.isPrivate ? 'Yes' : 'No' },
    { label: 'MonitoringSite Id', value: t.id, data: true },
  ]
})

const methodItems = computed(() => {
  const method = d.value.method
  if (!method) return []
  return [
    { label: 'Name', value: method.name },
    { label: 'Description', value: method.description },
    { label: 'Type', value: method.type },
    { label: 'Code', value: method.code },
    { label: 'Definition', value: method.definition },
    { label: 'Sensor model', value: method.sensorModel },
    {
      label: 'Sensor model manufacturer',
      value: method.sensorModelManufacturer,
    },
    {
      label: 'Sensor model definition',
      value: method.sensorModelDefinition,
    },
  ]
})

const observedPropertyItems = computed(() => {
  const op = d.value.observedProperty
  if (!op) return []
  return [
    { label: 'Name', value: op.name },
    { label: 'Definition', value: op.definition },
    { label: 'Description', value: op.description },
    { label: 'Type', value: op.type },
    { label: 'Code', value: op.code },
  ]
})

const unitItems = computed(() => {
  const u = d.value.unit
  if (!u) return []
  return [
    { label: 'Name', value: u.name },
    { label: 'Symbol', value: u.symbol },
    { label: 'Definition', value: u.definition },
    { label: 'Type', value: u.type },
  ]
})

const processingLevelItems = computed(() => {
  const pl = d.value.processingLevel
  if (!pl) return []
  return [
    { label: 'Name', value: pl.name },
    { label: 'Code', value: pl.code },
    { label: 'Description', value: pl.description },
    { label: 'Definition', value: pl.definition },
  ]
})

</script>

<style scoped lang="scss">
.datastream-info-card {
  overflow: hidden;
}

.datastream-info-panels :deep(.v-expansion-panel) {
  background-color: transparent;
}

.datastream-info-panels :deep(.v-expansion-panel-title) {
  background-color: rgb(var(--v-theme-surface));
  min-height: 48px;
}

.datastream-info-panels :deep(.v-expansion-panel-title--active) {
  background-color: rgba(var(--v-theme-primary), 0.04);
}

.datastream-info-panels :deep(.v-expansion-panel-text__wrapper) {
  padding: var(--hs-space-12) var(--hs-space-24) var(--hs-space-16);
  background-color: rgb(var(--v-theme-surface));
}

.tag-chip {
  max-width: 100%;
  height: auto;
  min-height: var(--hs-space-24);
}

.tag-chip :deep(.v-chip__content) {
  white-space: normal;
  overflow-wrap: anywhere;
}
</style>

<style>
.metadata-list {
  display: grid;
  grid-template-columns: minmax(180px, 32%) 1fr;
  margin: 0;
  border-radius: var(--hs-radius-sm);
  overflow: hidden;
  border: 1px solid rgba(var(--v-theme-on-surface), 0.08);
}

.metadata-list__key {
  font-family: inherit;
  font-size: var(--hs-font-sm) !important;
  font-weight: var(--hs-font-weight-bold) !important;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), 0.56) !important;
  padding: var(--hs-space-8) var(--hs-space-12);
  background-color: var(--hs-surface-muted);
  border-right: 1px solid rgba(var(--v-theme-on-surface), 0.08);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  display: flex;
  align-items: center;
  margin: 0;
}

.metadata-list__value {
  margin: 0;
  color: rgba(var(--v-theme-on-surface), 0.9) !important;
  font-weight: var(--hs-font-weight-medium) !important;
  padding: var(--hs-space-8) var(--hs-space-12);
  border-bottom: 1px solid rgba(var(--v-theme-on-surface), 0.06);
  word-break: break-word;
  background-color: var(--hs-surface);
  display: flex;
  align-items: center;
  min-height: calc(var(--hs-space-32) + var(--hs-space-4));
}

.metadata-list__key:nth-last-of-type(1),
.metadata-list__value:nth-last-of-type(1) {
  border-bottom: none;
}
</style>
