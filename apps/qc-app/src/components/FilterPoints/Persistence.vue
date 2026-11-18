<template>
  <v-card>
    <v-card-title class="hs-text-md">Find persistent values</v-card-title>

    <v-card-text>
      <div :id="promptId" class="hs-text-sm text-medium-emphasis mb-2">
        Flag runs of identical values that repeat at least
      </div>
      <v-text-field
        v-model.number="times"
        :aria-labelledby="promptId"
        type="number"
        suffix="times in a row"
        min="2"
        density="comfortable"
        variant="outlined"
        hide-details
        @keyup.enter="!isUpdating && onPersistence()"
      />
    </v-card-text>

    <v-card-actions>
      <v-spacer />
      <v-btn-dialog-action
        :disabled="isUpdating"
        @click="onPersistence"
      >
        Apply filter
      </v-btn-dialog-action>
    </v-card-actions>
  </v-card>
</template>

<script setup lang="ts">
import { ref, useId } from 'vue'
import { storeToRefs } from 'pinia'
import { EnumFilterOperations } from '@uwrl/qc-utils'
import { useFilterDispatch } from '@/composables/useFilterDispatch'
import { usePlotlyStore } from '@/store/plotly'

const { isUpdating } = storeToRefs(usePlotlyStore())
const { dispatchFilter, getActiveFilterRange } = useFilterDispatch()

defineEmits(['close'])
const times = ref(2)
const promptId = useId()

const onPersistence = async () => {
  await dispatchFilter(
    EnumFilterOperations.PERSISTENCE,
    times.value,
    getActiveFilterRange()
  )
}
</script>
