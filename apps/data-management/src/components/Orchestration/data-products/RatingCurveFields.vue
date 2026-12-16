<template>
  <div class="rating-curve-fields">
    <HsFilePicker
      v-model="file"
      v-bind="RATING_CURVE_FILE_OPTIONS"
      :label="fileOptional ? 'Rating curve CSV (optional)' : 'Rating curve CSV'"
      :input-test-id="inputTestId"
      :disabled="disabled"
      :required="!fileOptional"
    />

    <v-alert v-if="fileError" type="error" variant="tonal" density="compact">
      {{ fileError }}
    </v-alert>
    <div
      v-else-if="validatingFile"
      role="status"
      class="hs-text-2xs text-medium-emphasis"
    >
      Validating rating curve CSV…
    </div>

    <div class="rating-curve-fields__metadata">
      <v-text-field
        v-model="name"
        label="Rating curve name"
        class="required-label"
        hide-details="auto"
        :rules="rules.requiredAndMaxLength255"
      />
      <v-select
        v-model="fittingMethod"
        :items="fittingMethodOptions"
        label="Fitting method"
        class="required-label"
        hide-details="auto"
        :rules="rules.required"
      />
      <v-textarea
        v-model="description"
        label="Description"
        rows="2"
        class="rating-curve-fields__description"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { HsFilePicker } from '@hydroserver/design-system/vue'
import type { RatingCurveFittingMethod } from '@hydroserver/client'
import { RATING_CURVE_FILE_OPTIONS } from '@/utils/orchestration/ratingCurveFile'
import { rules } from '@/utils/rules'

defineProps<{
  fileOptional?: boolean
  fileError: string
  validatingFile: boolean
  disabled: boolean
  inputTestId?: string
}>()

const file = defineModel<File | null>('file', { required: true })
const name = defineModel<string>('name', { required: true })
const fittingMethod = defineModel<RatingCurveFittingMethod>('fittingMethod', {
  required: true,
})
const description = defineModel<string>('description', { required: true })

const fittingMethodOptions = [
  { title: 'Linear', value: 'linear' },
  { title: 'Power law', value: 'power_law' },
]
</script>

<style scoped>
.rating-curve-fields {
  display: grid;
  gap: var(--hs-space-12);
}

.rating-curve-fields__metadata {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--hs-space-16) var(--hs-space-12);
}

.rating-curve-fields__description {
  grid-column: 1 / -1;
}

@media (max-width: 680px) {
  .rating-curve-fields__metadata {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
