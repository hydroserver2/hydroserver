<template>
  <div class="ds-filters d-flex align-center flex-wrap">
    <FacetMenu
      label="Sites"
      icon="mdi-map-marker-outline"
      :items="sortedThings"
      item-title="name"
      item-key="id"
      v-model="selectedThings"
      v-model:search="searchThing"
    />

    <FacetMenu
      label="Observed properties"
      icon="mdi-chart-bell-curve-cumulative"
      :items="sortedObservedPropertyNames"
      v-model="selectedObservedPropertyNames"
      v-model:search="searchObservedProperty"
    />

    <FacetMenu
      label="Processing levels"
      icon="mdi-layers-triple-outline"
      :items="sortedProcessingLevelNames"
      v-model="selectedProcessingLevelNames"
      v-model:search="searchProcessingLevel"
    />

    <template v-if="appliedCount">
      <span class="hs-label text-medium-emphasis ds-filters__applied">
        {{ appliedCount }} filter{{ appliedCount === 1 ? '' : 's' }} applied
      </span>
      <v-btn
        size="small"
        variant="text"
        density="comfortable"
        prepend-icon="mdi-close-circle-outline"
        @click="clearFilters"
      >
        Clear
      </v-btn>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useDataVisStore } from '@/store/dataVisualization'
import { storeToRefs } from 'pinia'
import FacetMenu from '@/components/VisualizeData/FacetMenu.vue'

const {
  matchesSelectedObservedProperty,
  matchesSelectedProcessingLevel,
  matchesSelectedThing,
} = useDataVisStore()
const {
  things,
  datastreams,
  processingLevels,
  observedProperties,
  selectedThings,
  selectedObservedPropertyNames,
  selectedProcessingLevelNames,
} = storeToRefs(useDataVisStore())

const searchThing = ref('')
const searchObservedProperty = ref('')
const searchProcessingLevel = ref('')

const sortedProcessingLevelNames = computed(() => {
  const filteredPLs = processingLevels.value.filter(
    (pl) =>
      pl.definition
        ?.toLowerCase()
        .includes(searchProcessingLevel.value.toLowerCase()) &&
      datastreams.value.some(
        (ds) =>
          ds.processingLevel.id === pl.id &&
          matchesSelectedThing(ds) &&
          matchesSelectedObservedProperty(ds)
      )
  )
  const names = filteredPLs.map((pl) => pl.definition)
  return [...new Set(names)].sort()
})

const sortedThings = computed(() => {
  return things.value
    .filter(
      (thing) =>
        thing.name.toLowerCase().includes(searchThing.value.toLowerCase()) &&
        datastreams.value.some(
          (ds) =>
            ds.thing.id === thing.id &&
            matchesSelectedObservedProperty(ds) &&
            matchesSelectedProcessingLevel(ds)
        )
    )
    .sort((a, b) => a.name.localeCompare(b.name))
})

const sortedObservedPropertyNames = computed(() => {
  const filteredProperties = observedProperties.value.filter((op) => {
    return (
      op.name
        .toLowerCase()
        .includes(searchObservedProperty.value.toLowerCase()) &&
      datastreams.value.some(
        (ds) =>
          ds.observedProperty.id === op.id &&
          matchesSelectedThing(ds) &&
          matchesSelectedProcessingLevel(ds)
      )
    )
  })

  const names = filteredProperties.map((pl) => pl.name)
  return [...new Set(names)].sort()
})

watch(sortedThings, (newVal, oldVal) => {
  if (newVal.length < oldVal.length) {
    selectedThings.value = selectedThings.value.filter((selectedThing) =>
      newVal.some((thing) => thing.id === selectedThing.id)
    )
  }
})

watch(sortedObservedPropertyNames, (newVal, oldVal) => {
  if (newVal.length < oldVal.length) {
    selectedObservedPropertyNames.value =
      selectedObservedPropertyNames.value.filter((name) =>
        newVal.includes(name)
      )
  }
})

watch(sortedProcessingLevelNames, (newVal, oldVal) => {
  if (newVal.length < oldVal.length) {
    selectedProcessingLevelNames.value =
      selectedProcessingLevelNames.value.filter((name) => newVal.includes(name))
  }
})

const appliedCount = computed(
  () =>
    selectedThings.value.length +
    selectedObservedPropertyNames.value.length +
    selectedProcessingLevelNames.value.length
)

const clearFilters = () => {
  selectedThings.value = []
  selectedObservedPropertyNames.value = []
  selectedProcessingLevelNames.value = []

  searchThing.value = ''
  searchObservedProperty.value = ''
  searchProcessingLevel.value = ''
}

</script>

<style scoped>
.ds-filters {
  gap: var(--hs-space-8);
}

.ds-filters__applied {
  margin-left: var(--hs-space-4);
}
</style>
