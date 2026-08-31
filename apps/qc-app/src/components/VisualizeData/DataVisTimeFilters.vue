<template>
  <div class="time-filters d-flex align-center flex-wrap">
    <v-btn-toggle
      :model-value="selectedDateBtnId"
      density="compact"
      variant="outlined"
      divided
      class="time-filters__presets"
    >
      <v-btn
        v-for="option in dateOptions"
        :key="option.id"
        :value="option.id"
        :data-testid="`time-preset-${option.id}`"
        :title="(option as any).title ?? option.label"
        size="small"
        @click="onDateBtnClick(option.id)"
      >
        {{ option.label }}
      </v-btn>
    </v-btn-toggle>

    <v-menu :close-on-content-click="false" location="bottom end">
      <template #activator="{ props: menuProps }">
        <v-btn
          v-bind="menuProps"
          data-testid="time-custom-range"
          variant="outlined"
          size="small"
          class="time-filters__range"
          prepend-icon="mdi-calendar-range"
          append-icon="mdi-menu-down"
        >
          {{ rangeLabel }}
        </v-btn>
      </template>

      <v-card class="time-filters__card">
        <div class="time-filters__card-body">
          <div class="hs-label text-medium-emphasis time-filters__note">
            Changing the range re-fetches observations from the server.
          </div>

          <div class="hs-label text-medium-emphasis">From</div>
          <DatePickerField
            :model-value="beginDate"
            placeholder="Start date"
            @update:model-value="setDateRange({ begin: $event })"
          />

          <div class="hs-label text-medium-emphasis">To</div>
          <DatePickerField
            :model-value="endDate"
            placeholder="End date"
            @update:model-value="setDateRange({ end: $event })"
          />
        </div>
      </v-card>
    </v-menu>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import DatePickerField from '@/components/VisualizeData/DatePickerField.vue'
import { useDataVisStore } from '@/store/dataVisualization'
import { storeToRefs } from 'pinia'

const { setDateRange, onDateBtnClick } = useDataVisStore()
const { dateOptions, beginDate, endDate, selectedDateBtnId } =
  storeToRefs(useDataVisStore())

const dateFormat = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
})

/** "Custom range" while a preset is active, the loaded window otherwise. */
const rangeLabel = computed(() =>
  selectedDateBtnId.value === -1
    ? `${dateFormat.format(beginDate.value)} - ${dateFormat.format(
        endDate.value
      )}`
    : 'Custom range'
)
</script>

<style scoped>
.time-filters {
  gap: var(--hs-space-8);
}

.time-filters__presets {
  border-radius: var(--hs-radius-sm);
  height: auto;
}

.time-filters__range {
  border-radius: var(--hs-radius-sm);
  text-transform: none;
}

.time-filters__card {
  min-width: 280px;
  border-radius: var(--hs-radius-md);
}

.time-filters__card-body {
  display: flex;
  flex-direction: column;
  gap: var(--hs-space-4);
  padding: var(--hs-space-12);
}

.time-filters__note {
  margin-bottom: var(--hs-space-4);
}
</style>
