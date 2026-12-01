<template>
  <div data-testid="datastream-details" @keydown.esc="closeOnEscape">
    <nav class="datastream-details__nav" aria-label="Datastream details">
      <v-btn
        class="datastream-details__back"
        variant="text"
        :prepend-icon="mdiArrowLeft"
        @click="emit('close')"
      >
        Back to datastreams
      </v-btn>
      <!-- A shared link can open one that isn't in the loaded list. -->
      <div
        v-if="position >= 0 && total !== null"
        class="datastream-details__steps"
      >
        <v-btn
          :icon="mdiChevronLeft"
          variant="outlined"
          size="small"
          class="datastream-details__step"
          aria-label="Previous datastream"
          :disabled="position === 0"
          @click="emit('step', -1)"
        />
        <span class="hs-text-sm text-medium-emphasis" role="status">
          {{ position + 1 }} of {{ total }}
        </span>
        <v-btn
          :icon="mdiChevronRight"
          variant="outlined"
          size="small"
          class="datastream-details__step"
          aria-label="Next datastream"
          :loading="stepping"
          :disabled="position >= total - 1"
          @click="emit('step', 1)"
        />
      </div>
    </nav>

    <section class="datastream-details" :aria-labelledby="titleId">
      <header class="datastream-details__header">
        <div class="datastream-details__title-row">
          <h3
            :id="titleId"
            ref="title"
            class="datastream-details__title hs-heading"
            tabindex="-1"
          >
            {{ name }}
          </h3>
          <div class="datastream-details__controls">
            <v-btn
              v-if="canEdit"
              variant="outlined"
              :prepend-icon="mdiPencil"
              @click="emit('edit')"
            >
              Edit
            </v-btn>
            <v-btn-destructive
              v-if="canDelete"
              variant="outlined"
              :prepend-icon="mdiTrashCanOutline"
              @click="emit('delete')"
            >
              Delete
            </v-btn-destructive>
            <slot name="actions" />
          </div>
        </div>

        <div v-if="canViewData" class="datastream-details__observations">
          <Sparkline
            :key="sparklineKey"
            class="datastream-details__sparkline"
            :datastream="datastream"
            :unit-name="datastream.unitName"
            compact
            @open-chart="emit('open-chart')"
            @latest-value="latest = $event"
          />
          <div
            v-if="latest && latest.text !== 'No observations'"
            class="datastream-details__latest"
          >
            <span
              class="datastream-details__value hs-subheading"
              :class="{
                'datastream-details__value--stale': stale,
                'datastream-details__value--error': !stale && latest.isBad,
              }"
              data-testid="datastream-details-latest"
            >
              {{ latest.text }}
              <template v-if="latest.showUnit">{{ datastream.unitName }}</template>
            </span>
            <span class="hs-text-sm text-medium-emphasis">
              {{ datastream.endDate }}
            </span>
            <v-chip v-if="stale" size="x-small" variant="tonal">
              No data in the last 72 hours
            </v-chip>
          </div>
        </div>
        <p v-else class="datastream-details__restricted hs-text-sm">
          <v-icon :icon="mdiLock" size="16" />
          Data download restricted
        </p>
        <div
          v-if="downloading"
          class="datastream-details__download hs-text-sm"
          role="status"
        >
          <v-progress-circular indeterminate size="16" width="2" color="primary" />
          Preparing file…
        </div>
      </header>

      <div v-if="$slots.task" class="datastream-details__task">
        <slot name="task" />
      </div>

      <v-tabs
        v-model="tab"
        color="primary"
        density="comfortable"
        show-arrows
        class="datastream-details__tabs"
      >
        <v-tab value="metadata">Metadata</v-tab>
        <v-tab value="linked-resources">
          Linked resources
          <v-chip size="x-small" variant="tonal" class="ml-2">
            {{ resourceCount }}
          </v-chip>
        </v-tab>
        <v-tab value="tags">
          Tags
          <v-chip size="x-small" variant="tonal" class="ml-2">
            {{ Object.keys(datastream.tags ?? {}).length }}
          </v-chip>
        </v-tab>
      </v-tabs>

      <div class="datastream-details__body hs-text-sm">
        <template v-if="tab === 'metadata'">
          <v-alert v-if="failed" type="error" variant="tonal" class="mb-4">
            Unable to load all of this datastream’s metadata.
            <template #append>
              <v-btn variant="text" @click="emit('retry')">Retry</v-btn>
            </template>
          </v-alert>
          <v-progress-linear
            v-else-if="loading && !method"
            indeterminate
            class="mb-4"
            aria-label="Loading datastream metadata"
          />
          <p v-if="datastream.description" class="datastream-details__description">
            {{ datastream.description }}
          </p>
          <dl class="datastream-details__facts">
            <div v-for="fact in facts" :key="fact.label">
              <dt>{{ fact.label }}</dt>
              <dd>{{ fact.value }}</dd>
            </div>
            <div class="datastream-details__uuid">
              <dt>Datastream UUID</dt>
              <dd>
                <span class="hs-font-data">{{ datastream.id }}</span>
                <HsCopyButton
                  :value="datastream.id"
                  :label="name"
                  @copied="Snackbar.success('Datastream UUID copied to clipboard')"
                  @error="Snackbar.error('Failed to copy datastream UUID')"
                />
              </dd>
            </div>
          </dl>
          <section
            v-for="group in metadata"
            :key="group.title"
            class="datastream-details__group"
          >
            <h4 class="hs-title">{{ group.title }}</h4>
            <dl class="datastream-details__metadata">
              <template v-for="item in group.items" :key="item.label">
                <dt>{{ item.label }}</dt>
                <dd v-if="item.copy" class="datastream-details__copyable">
                  <span class="hs-font-data">{{ item.value }}</span>
                  <HsCopyButton
                    :value="item.value"
                    :label="`${group.title} ${item.label}`"
                    @copied="Snackbar.success('UUID copied to clipboard')"
                    @error="Snackbar.error('Failed to copy UUID')"
                  />
                </dd>
                <dd v-else>
                  <span
                    v-for="(part, index) in valueParts(item.value)"
                    :key="index"
                    class="datastream-details__value-part"
                  >
                    <a
                      v-if="webUrl(part)"
                      class="text-primary"
                      :href="part"
                      target="_blank"
                      rel="noopener noreferrer"
                      >{{ part }}</a
                    >
                    <template v-else>{{ part }}</template>
                  </span>
                </dd>
              </template>
            </dl>
          </section>
        </template>

        <DatastreamLinkedResources
          v-else-if="tab === 'linked-resources'"
          :key="`resources-${datastream.id}`"
          :datastream-id="datastream.id"
          :can-edit="canEdit"
          @changed="emit('resources-changed', datastream.id, $event)"
        />

        <DatastreamTags
          v-else
          :key="`tags-${datastream.id}`"
          :datastream="datastream"
          :can-edit="canEdit"
          @updated="emit('updated', $event)"
        />
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useId, watch } from 'vue'
import {
  DATASTREAM_TYPE_LABELS,
  type Datastream,
  type DatastreamType,
  type LinkedResource,
  type Method,
  type ObservedProperty,
  type ProcessingLevel,
  type Unit,
} from '@hydroserver/client'
import { HsCopyButton } from '@hydroserver/design-system/vue'
import {
  mdiArrowLeft,
  mdiChevronLeft,
  mdiChevronRight,
  mdiLock,
  mdiPencil,
  mdiTrashCanOutline,
} from '@mdi/js'
import DatastreamLinkedResources from '@/components/Datastream/DatastreamLinkedResources.vue'
import DatastreamTags from '@/components/Datastream/DatastreamTags.vue'
import Sparkline from '@/components/Sparkline.vue'
import { webUrl } from '@/utils/linkedResources'
import { Snackbar } from '@/utils/notifications'

const props = defineProps<{
  datastream: Datastream & {
    unitName: string
    beginDate: string
    endDate: string
    linkedResources?: LinkedResource[]
  }
  workspaceName: string
  method?: Method
  observedProperty?: ObservedProperty
  processingLevel?: ProcessingLevel
  unit?: Unit
  loading: boolean
  failed: boolean
  // Its place in the list, or -1 if it isn't loaded there.
  position: number
  total: number | null
  stepping: boolean
  canEdit: boolean
  canDelete: boolean
  canViewData: boolean
  stale: boolean
  downloading: boolean
}>()
const emit = defineEmits<{
  close: []
  step: [delta: number]
  edit: []
  delete: []
  retry: []
  'open-chart': []
  updated: [datastream: Datastream]
  'resources-changed': [datastreamId: string, resources: LinkedResource[]]
}>()

// Kept while switching datastreams, so one tab can be compared across them.
const tab = ref('metadata')
const titleId = useId()
const title = ref<HTMLElement>()
const latest = ref<{ text: string; showUnit: boolean; isBad: boolean }>()

const name = computed(
  () => props.datastream.name?.trim() || 'Unnamed datastream'
)
const resourceCount = computed(
  () => props.datastream.linkedResources?.length ?? 0
)
// Redraw when the data behind the plot changes, e.g. after deleting data.
const sparklineKey = computed(
  () => `${props.datastream.id}:${props.datastream.phenomenonEndTime}`
)

const spacing = (amount?: number | null, unit?: string | null) =>
  amount ? `${amount} ${amount === 1 ? unit?.replace(/s$/, '') : unit}` : ''

type Item = { label: string; value: string }
const present = (items: { label: string; value: unknown }[]): Item[] =>
  items
    .filter(({ value }) => value !== null && value !== undefined && value !== '')
    .map(({ label, value }) => ({ label, value: String(value) }))

// Most-asked first: what it measures, how, how often, and for how long.
const facts = computed(() => {
  const d = props.datastream
  return present([
    { label: 'Observed property', value: props.observedProperty?.name },
    { label: 'Unit', value: d.unitName },
    { label: 'Method', value: props.method?.name },
    { label: 'Processing level', value: props.processingLevel?.name },
    {
      label: 'Time spacing',
      value: spacing(d.intendedTimeSpacing, d.intendedTimeSpacingUnit),
    },
    {
      label: 'Observations',
      value: Number.isFinite(Number(d.valueCount))
        ? Number(d.valueCount).toLocaleString()
        : '',
    },
    {
      label: 'First observation',
      value: d.phenomenonBeginTime ? d.beginDate : '',
    },
    {
      label: 'Last observation',
      value: d.phenomenonEndTime ? d.endDate : '',
    },
    { label: 'Visibility', value: d.isPrivate ? 'Private' : 'Public' },
    {
      label: 'Data download',
      value: d.isRestricted ? 'Restricted' : 'Allowed',
    },
  ])
})

type MetadataItem = Item & { copy?: boolean }

// Every field of a linked record, so a blank one is plainly blank.
const linkedItems = (
  record: { id: string; workspaceId?: string | null },
  fields: [label: string, value: string | null | undefined][]
): MetadataItem[] => [
  ...fields.map(([label, value]) => ({ label, value: value?.trim() || '–' })),
  {
    label: 'Workspace',
    value: !record.workspaceId
      ? 'System (shared by all workspaces)'
      : record.workspaceId === props.datastream.workspaceId
        ? props.workspaceName
        : record.workspaceId,
  },
  { label: 'UUID', value: record.id, copy: true },
]

const metadata = computed(() => {
  const d = props.datastream
  const { method, observedProperty: op, processingLevel: level, unit } = props
  const groups: { title: string; items: MetadataItem[] }[] = [
    {
      title: 'Sampling',
      items: [
        ...present([
          { label: 'Sampled medium', value: d.sampledMedium },
          { label: 'Aggregation statistic', value: d.aggregationStatistic },
          {
            label: 'Aggregation interval',
            value: spacing(
              d.timeAggregationInterval,
              d.timeAggregationIntervalUnit
            ),
          },
          { label: 'Nodata value', value: d.noDataValue },
          { label: 'Status', value: d.status },
          {
            label: 'Type',
            value: DATASTREAM_TYPE_LABELS[d.type as DatastreamType] ?? d.type,
          },
          { label: 'Workspace', value: props.workspaceName },
        ]),
        { label: 'Workspace UUID', value: d.workspaceId, copy: true },
      ],
    },
  ]
  if (op)
    groups.push({
      title: 'Observed property',
      items: linkedItems(op, [
        ['Name', op.name],
        ['Type', op.type],
        ['Code', op.code],
        ['Definition', op.definition],
        ['Description', op.description],
      ]),
    })
  if (method)
    groups.push({
      title: 'Method',
      items: linkedItems(method, [
        ['Name', method.name],
        ['Type', method.type],
        ['Code', method.code],
        ['Sensor manufacturer', method.sensorModelManufacturer],
        ['Sensor model', method.sensorModel],
        ['Sensor model definition', method.sensorModelDefinition],
        ['Definition', method.definition],
        ['Description', method.description],
      ]),
    })
  if (unit)
    groups.push({
      title: 'Unit',
      items: linkedItems(unit, [
        ['Name', unit.name],
        ['Symbol', unit.symbol],
        ['Type', unit.type],
        ['Definition', unit.definition],
      ]),
    })
  if (level)
    groups.push({
      title: 'Processing level',
      items: linkedItems(level, [
        ['Name', level.name],
        ['Code', level.code],
        ['Definition', level.definition],
        ['Description', level.description],
      ]),
    })
  return groups
})

// System units list several definition addresses in one value: "http://a; http://b".
const valueParts = (value: string) =>
  /^\w+:\/\//.test(value) ? value.split(/;\s+/).filter(Boolean) : [value]

function closeOnEscape(event: KeyboardEvent) {
  // Escape clears an open dropdown or field first.
  const target = event.target as HTMLElement
  if (
    event.defaultPrevented ||
    target.closest(
      'input, textarea, [role="combobox"], [aria-haspopup][aria-expanded="true"]'
    )
  )
    return
  emit('close')
}

const focusTitle = () => title.value?.focus({ preventScroll: true })
onMounted(() => nextTick(focusTitle))
watch(
  () => props.datastream.id,
  () => {
    latest.value = undefined
  }
)
defineExpose({ focusTitle })
</script>

<style scoped>
.datastream-details {
  min-width: 0;
  overflow: hidden;
  background: var(--hs-surface);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-md);
}

.datastream-details__nav,
.datastream-details__steps,
.datastream-details__title-row,
.datastream-details__controls,
.datastream-details__observations,
.datastream-details__restricted {
  display: flex;
  align-items: center;
  gap: var(--hs-space-8);
}

.datastream-details__nav {
  justify-content: space-between;
  margin-bottom: var(--hs-space-12);
}

/* Lines the label's icon up with the card below. */
.datastream-details__back {
  height: var(--hs-space-32);
  margin-inline-start: calc(-1 * var(--hs-space-12));
}

.datastream-details__step {
  width: var(--hs-space-32);
  height: var(--hs-space-32);
  border-color: var(--hs-border);
  border-radius: var(--hs-radius-sm);
}

.datastream-details__header {
  padding: var(--hs-space-16);
}

.datastream-details__title-row {
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
}

.datastream-details__title {
  flex: 1 1 16rem;
  min-width: 0;
  margin: 0;
  overflow-wrap: anywhere;
  outline: none;
}

.datastream-details__controls {
  flex: none;
}

.datastream-details__controls > .v-btn {
  height: var(--hs-space-32);
}

.datastream-details__observations {
  flex-wrap: wrap;
  gap: var(--hs-space-8) var(--hs-space-12);
  margin-top: var(--hs-space-8);
}

.datastream-details__sparkline {
  flex: 0 0 calc(5 * var(--hs-space-32));
  min-width: 0;
}

.datastream-details__latest {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--hs-space-2) var(--hs-space-8);
}

.datastream-details__value {
  color: var(--hs-success);
}

.datastream-details__value--stale {
  color: var(--hs-text-muted);
}

.datastream-details__value--error {
  color: var(--hs-error);
}

.datastream-details__download {
  display: flex;
  align-items: center;
  gap: var(--hs-space-6);
  margin-top: var(--hs-space-8);
  color: var(--hs-text-secondary);
}

.datastream-details__restricted {
  margin: var(--hs-space-8) 0 0;
  color: var(--hs-text-secondary);
}

.datastream-details__task {
  padding: 0 var(--hs-space-16) var(--hs-space-16);
}

.datastream-details__tabs {
  /* Leaves the selected tab's underline clear of the border. */
  box-sizing: content-box;
  border-block: 1px solid var(--hs-border);
}

/* Tall enough that switching tabs doesn't make the page jump. */
.datastream-details__body {
  min-height: 18rem;
  padding: var(--hs-space-16);
}

.datastream-details__description {
  margin: 0 0 var(--hs-space-16);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.datastream-details__facts {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  gap: var(--hs-space-12) var(--hs-space-16);
  margin: 0;
}

.datastream-details dt {
  color: var(--hs-text-secondary);
}

.datastream-details dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.datastream-details__facts dd {
  font-weight: var(--hs-font-weight-medium);
}

.datastream-details__uuid {
  grid-column: 1 / -1;
}

.datastream-details__uuid dd,
.datastream-details__copyable {
  display: flex;
  align-items: center;
  gap: var(--hs-space-4);
}

.datastream-details__group {
  margin-top: var(--hs-space-24);
}

.datastream-details__group h4 {
  margin: 0 0 var(--hs-space-8);
  padding-bottom: var(--hs-space-4);
  border-bottom: 1px solid var(--hs-border);
}

.datastream-details__metadata {
  display: grid;
  grid-template-columns: minmax(6rem, 10rem) minmax(0, 1fr);
  gap: var(--hs-space-6) var(--hs-space-16);
  margin: 0;
}

.datastream-details__value-part {
  display: block;
}

.datastream-details__metadata dd {
  white-space: pre-line;
}

@container site-datastreams (width < 40rem) {
  .datastream-details__facts {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .datastream-details__metadata {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }

  .datastream-details__metadata dd {
    margin-bottom: var(--hs-space-8);
  }
}
</style>
