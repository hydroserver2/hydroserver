<template>
  <div class="ts-picker">
    <div class="ts-picker__header d-flex align-center ga-2 px-3 py-2">
      <span class="font-weight-medium">Available series</span>
      <span class="text-medium-emphasis">{{ series.length }}</span>
    </div>
    <div class="px-3 pb-2">
      <v-text-field
        v-model="search"
        :prepend-inner-icon="mdiMagnify"
        placeholder="Search site, variable, method…"
        clearable
        hide-details
      />
    </div>
    <div v-if="atCap" class="ts-picker__cap px-3 pb-2 text-medium-emphasis">
      Up to {{ cap }} series can be plotted at once. Remove one to add another.
    </div>
    <ul class="ts-picker__list pa-0 ma-0">
      <li v-for="meta in filtered" :key="meta.id" class="ts-picker__item">
        <div class="d-flex align-start ga-1">
          <v-checkbox-btn
            :model-value="plottedIds.includes(meta.id)"
            :disabled="atCap && !plottedIds.includes(meta.id)"
            :title="plottedIds.includes(meta.id) ? 'Remove from plot' : 'Plot this series'"
            density="compact"
            @update:model-value="$emit('toggle', meta.id)"
          />
          <div class="flex-grow-1 ts-picker__text" @click="toggleOpen(meta.id)">
            <div class="ts-picker__title">{{ meta.siteCode }} · {{ meta.variableName }}</div>
            <div class="ts-picker__sub text-medium-emphasis">
              {{ meta.siteName }}
            </div>
            <div class="ts-picker__sub text-medium-emphasis">
              {{ meta.valueCount.toLocaleString('en-US') }} values · {{ formatDay(meta.begin) }} to
              {{ formatDay(meta.end) }}
            </div>
          </div>
          <v-btn
            :icon="open.includes(meta.id) ? mdiChevronUp : mdiInformationOutline"
            size="x-small"
            variant="text"
            :title="open.includes(meta.id) ? 'Hide details' : 'Show details'"
            @click="toggleOpen(meta.id)"
          />
        </div>
        <dl v-if="open.includes(meta.id)" class="ts-picker__details">
          <template v-for="row in detailRows(meta)" :key="row[0]">
            <dt>{{ row[0] }}</dt>
            <dd>{{ row[1] || '-' }}</dd>
          </template>
        </dl>
      </li>
      <li v-if="!filtered.length" class="ts-picker__empty text-medium-emphasis">No series match.</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { mdiChevronUp, mdiInformationOutline, mdiMagnify } from '@mdi/js'
import type { SeriesMeta } from './types'

const props = defineProps<{ series: SeriesMeta[]; plottedIds: string[]; cap: number }>()
defineEmits<{ toggle: [id: string] }>()

const search = ref('')
const open = ref<string[]>([])
const atCap = computed(() => props.plottedIds.length >= props.cap)

const filtered = computed(() => {
  const q = (search.value ?? '').trim().toLowerCase()
  if (!q) return props.series
  return props.series.filter((s) =>
    [s.siteCode, s.siteName, s.variableName, s.unitName, s.unitAbbreviation, s.methodName, s.processingLevel, s.sampleMedium]
      .join(' ')
      .toLowerCase()
      .includes(q)
  )
})

function toggleOpen(id: string) {
  open.value = open.value.includes(id) ? open.value.filter((i) => i !== id) : [...open.value, id]
}

const formatDay = (ms: number) => new Date(ms).toISOString().slice(0, 10)

const detailRows = (s: SeriesMeta): [string, string][] => [
  ['Units', [s.unitName, s.unitAbbreviation && `(${s.unitAbbreviation})`].filter(Boolean).join(' ')],
  ['Sample medium', s.sampleMedium],
  ['Method', s.methodName],
  ['Processing level', [s.processingLevelCode, s.processingLevel].filter(Boolean).join(' · ')],
  ['Aggregation statistic', s.aggregationStatistic],
  ['Status', s.status ?? ''],
  ['UTC offset', s.utcOffset != null ? String(s.utcOffset) : ''],
  ['Coordinates', s.latitude != null && s.longitude != null ? `${s.latitude}, ${s.longitude}` : ''],
]
</script>

<style scoped>
.ts-picker__header {
  border-top: 1px solid #ddd;
}
.ts-picker__cap {
  font-size: 12px;
}
.ts-picker__list {
  list-style: none;
}
.ts-picker__item {
  padding: 6px 12px 6px 4px;
  border-top: 1px solid #eee;
}
.ts-picker__text {
  cursor: pointer;
  min-width: 0;
  padding-top: 6px;
}
.ts-picker__title {
  font-weight: 500;
  line-height: 1.3;
}
.ts-picker__sub {
  font-size: 12px;
  line-height: 1.35;
}
.ts-picker__details {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  column-gap: 10px;
  row-gap: 2px;
  margin: 6px 0 2px 40px;
  font-size: 12px;
}
.ts-picker__details dt {
  color: #777;
  font-weight: normal;
}
.ts-picker__details dd {
  margin: 0;
}
.ts-picker__empty {
  padding: 12px;
  list-style: none;
}
</style>
