<template>
  <div
    v-if="op"
    class="operation-panel d-flex flex-column overflow-hidden bg-surface"
    :data-testid="`operation-panel-${op.id}`"
  >
    <div class="operation-panel__header d-flex align-center">
      <v-avatar :color="colorForOperation(op)" variant="flat" size="28">
        <v-icon :icon="op.icon" size="16" />
      </v-avatar>
      <div class="operation-panel__heading d-flex flex-column flex-grow-1">
        <span class="hs-title text-truncate">
          {{ op.title }}
        </span>
        <span class="hs-text-sm text-medium-emphasis text-truncate">
          {{ op.description }}
        </span>
      </div>
      <v-tooltip location="start" text="Close">
        <template #activator="{ props: tp }">
          <v-btn-icon
            data-testid="operation-close-btn"
            size="x-small"
            density="comfortable"
            v-bind="tp"
            :icon="mdiClose"
            @click="close"
          />
        </template>
      </v-tooltip>
    </div>

    <v-divider />

    <HsEmptyState
      v-if="editLock === 'readOnly'"
      compact
      data-testid="operation-read-only-blocked"
      :icon="mdiLockOutline"
      title="This session is committed and read-only. Return to the current session, or start a new one, to keep editing."
    />

    <HsEmptyState
      v-else-if="editLock === 'preview'"
      compact
      data-testid="operation-preview-blocked"
      :icon="mdiEyeOutline"
      title="An earlier history step is being previewed. Go back to the latest step in the edit history to continue editing."
    />

    <HsEmptyState
      v-else-if="op.requiresSelection && !selectedData?.length"
      compact
      data-testid="operation-needs-selection"
      :icon="mdiSelectionEllipseArrowInside"
      title="Select points on the plot to continue."
    />

    <div
      v-else
      class="operation-panel__body flex-grow-1 overflow-y-auto"
    >
      <section
        v-if="filterRangeToggleVisible"
        class="operation-panel__section operation-panel__section-card overflow-hidden"
      >
        <div class="operation-panel__section-head d-flex align-center">
          <h3 class="operation-panel__section-title hs-label flex-grow-1">Date range mask</h3>
          <v-tooltip
            v-if="filterRangeActive"
            location="start"
            text="Disable date range mask"
          >
            <template #activator="{ props: tp }">
              <v-btn-icon
                size="x-small"
                density="comfortable"
                v-bind="tp"
                data-testid="filter-range-disable-btn"
                :icon="mdiClose"
                aria-label="Disable date range mask"
                @click="filterRangeActive = false"
              />
            </template>
          </v-tooltip>
        </div>
        <FilterRangePanel v-if="filterRangeActive" />
        <div v-else class="operation-panel__section-pad d-flex flex-column align-start">
          <p class="hs-text-sm text-medium-emphasis">
            Run this operation against the full datastream, or apply a
            date range mask to restrict it to a datetime window.
          </p>
          <v-btn
            data-testid="filter-range-enable-btn"
            variant="outlined"
            color="primary"
            :prepend-icon="mdiArrowExpandHorizontal"
            @click="filterRangeActive = true"
          >
            Enable date range mask
          </v-btn>
        </div>
      </section>
      <section
        v-if="isFilter && (within || selectedCount)"
        class="operation-panel__section operation-panel__section-card overflow-hidden"
        data-testid="filter-within-section"
      >
        <h3 class="operation-panel__section-title hs-label">Selected points</h3>
        <div class="operation-panel__section-pad">
          <v-switch
            v-model="within"
            color="primary"
            density="compact"
            hide-details
            data-testid="filter-within-switch"
            :label="`Search only the ${(within ? baseCount : selectedCount).toLocaleString()} selected points`"
          />
          <p class="hs-text-sm text-medium-emphasis">
            {{
              within
                ? 'The filter keeps only matches among these points. Select other points on the plot to search those instead.'
                : 'Narrow the current selection instead of searching the whole datastream.'
            }}
          </p>
        </div>
      </section>
      <section class="operation-panel__section operation-panel__section--op operation-panel__section-card overflow-hidden">
        <component :is="op.component" @close="close" />
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { mdiArrowExpandHorizontal, mdiClose, mdiEyeOutline, mdiLockOutline, mdiSelectionEllipseArrowInside } from '@mdi/js'
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useUIStore } from '@/store/userInterface'
import { useDataVisStore } from '@/store/dataVisualization'
import { colorForOperation, operationsById } from './operations'
import { HsEmptyState } from '@hydroserver/design-system/vue'
import FilterRangePanel from '@/components/FilterPoints/FilterRangePanel.vue'
import { useEditLock } from '@/composables/useEditLock'
import { useFilterWithinSelection } from '@/composables/useFilterWithinSelection'

const { selectedOperation, filterRangeActive } = storeToRefs(useUIStore())
const { selectedData } = storeToRefs(useDataVisStore())
const { editLock } = useEditLock()
const { within, baseCount, selectedCount } = useFilterWithinSelection()

const op = computed(() =>
  selectedOperation.value ? operationsById[selectedOperation.value] : null
)

// datetimeRange has its own picker that would duplicate the shared range UI.
const OPS_WITH_OWN_RANGE = new Set(['datetimeRange'])

const isFilter = computed(() => op.value?.group === 'filter')

const filterRangeToggleVisible = computed(
  () => isFilter.value && !OPS_WITH_OWN_RANGE.has(op.value!.id)
)

function close() {
  selectedOperation.value = null
}
</script>

<style scoped>
.operation-panel {
  min-height: 0;
  max-height: 100%;
}

.operation-panel__header {
  gap: var(--hs-space-8);
  padding: var(--hs-space-8) var(--hs-space-12);
  background: var(--hs-surface-muted);
}

.operation-panel__heading {
  min-width: 0;
}

.operation-panel__body {
  min-height: 0;
  padding: var(--hs-space-8);
}

.operation-panel__section-card {
  background: var(--hs-surface);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-md);
}

.operation-panel__section + .operation-panel__section {
  margin-top: var(--hs-space-12);
}

.operation-panel__section-head {
  gap: var(--hs-space-4);
  padding: var(--hs-space-4) var(--hs-space-4) 0 0;
}

.operation-panel__section-title {
  color: var(--hs-text-secondary);
  letter-spacing: 0.04em;
  text-transform: uppercase;
  padding: var(--hs-space-8) var(--hs-space-12) var(--hs-space-4);
  margin: 0;
}

.operation-panel__section-pad {
  gap: var(--hs-space-4);
  padding: 0 var(--hs-space-12) var(--hs-space-12);
}

.operation-panel__section-pad p {
  margin: 0;
}

/* Flatten the embedded v-card so the operation reads as part of the
   section instead of a dialog-in-a-sidebar. */
.operation-panel__section :deep(> .v-card),
.operation-panel__section :deep(> .v-form > .v-card) {
  box-shadow: none !important;
  border-radius: 0 !important;
  min-width: 0 !important;
  width: 100% !important;
  background: transparent !important;
}

.operation-panel__body :deep(.v-card-subtitle) {
  padding: 0 var(--hs-space-12) var(--hs-space-8) !important;
  font-size: var(--hs-font-sm) !important;
}

.operation-panel__body :deep(.v-card-text) {
  padding: var(--hs-space-12) !important;
  height: auto !important;
  resize: none !important;
}

.operation-panel__body :deep(.v-card-actions) {
  padding: var(--hs-space-8) var(--hs-space-12) !important;
  min-height: 0 !important;
}

/* The panel header already names the operation: hide the embedded
   card title (and the divider that follows it) to avoid duplication. */
.operation-panel__section--op :deep(> .v-card > .v-card-title),
.operation-panel__section--op :deep(> .v-form > .v-card > .v-card-title),
.operation-panel__section--op :deep(> .v-card > .v-card-title + .v-divider),
.operation-panel__section--op
  :deep(> .v-form > .v-card > .v-card-title + .v-divider) {
  display: none !important;
}
</style>
