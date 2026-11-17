<template>
  <v-card>
    <v-card-title class="hs-text-md">Filter by rate of change</v-card-title>

    <v-card-text>
      <div class="hs-text-sm text-medium-emphasis mb-2">
        Select points where the rate of change is
      </div>
      <v-select
        label="Comparator"
        :items="logicalComparators"
        v-model="selectedRateOfChangeComparator"
        return-object
        density="comfortable"
        variant="outlined"
        hide-details
        class="mb-3"
      />
      <v-text-field
        label="Rate of change"
        type="number"
        step="1"
        clearable
        :append-inner-icon="mdiPercentOutline"
        v-model="rateOfChangeValue"
        density="comfortable"
        variant="outlined"
        hide-details
        @keyup.enter="
          rateOfChangeValue != null &&
          !isUpdating &&
          onFilter(selectedRateOfChangeComparator?.title, rateOfChangeValue)
        "
      />
    </v-card-text>

    <v-card-actions>
      <v-spacer />
      <v-btn-dialog-action
        :disabled="isUpdating || rateOfChangeValue == null"
        @click="
          onFilter(selectedRateOfChangeComparator?.title, rateOfChangeValue)
        "
      >
        Apply filter
      </v-btn-dialog-action>
    </v-card-actions>
  </v-card>
</template>

<script setup lang="ts">
import { mdiPercentOutline } from '@mdi/js'
import { useFilterDispatch } from '@/composables/useFilterDispatch'
import { usePlotlyStore } from '@/store/plotly'
import { useUIStore } from '@/store/userInterface'
import { EnumFilterOperations } from '@uwrl/qc-utils'
import { storeToRefs } from 'pinia'

const { isUpdating } = storeToRefs(usePlotlyStore())
const { dispatchFilter, getActiveFilterRange } = useFilterDispatch()
defineEmits(['filter', 'close'])
const { selectedRateOfChangeComparator, rateOfChangeValue } =
  storeToRefs(useUIStore())
const { logicalComparators } = useUIStore()

const onFilter = async (key: string, value: number) => {
  await dispatchFilter(
    EnumFilterOperations.RATE_OF_CHANGE,
    key,
    +value / 100,
    getActiveFilterRange()
  )
}
</script>
