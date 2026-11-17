<template>
  <!-- Stays mounted while loading so a refresh keeps the plot and its zoom. -->
  <Plot v-if="isUpdating || isDataAvailable" class="fill-height">
    <template #body-overlay>
      <div
        v-if="isUpdating"
        class="data-vis-loading position-absolute d-flex flex-column align-center justify-center pa-6 text-center"
        data-testid="data-loading-indicator"
      >
        <v-progress-circular
          color="primary"
          :size="56"
          :width="4"
          indeterminate
          class="mb-4"
        />
        <template v-if="loadingCount">
          <div class="hs-subheading mb-1">
            Loading observations…
          </div>
          <div class="hs-text-sm text-medium-emphasis">
            Fetching data for
            {{ loadingCount }}
            datastream{{ loadingCount === 1 ? '' : 's' }}
          </div>
        </template>
        <div v-else class="hs-subheading">
          Opening the edit session…
        </div>
      </div>
    </template>
  </Plot>

  <!-- Nothing drawn yet: keep the range control where the plot toolbar puts
       it, so a window can be set before any data is pulled. -->
  <div v-else class="fill-height d-flex flex-column">
    <div class="data-vis-toolbar d-flex align-center px-3 py-1">
      <v-spacer />
      <TimeRangeMenu />
    </div>
    <v-divider />

    <div
      v-if="seriesDatastreams.length"
      class="data-vis-state flex-grow-1 d-flex flex-column align-center justify-center pa-6 text-center"
    >
      <v-icon
        :icon="mdiCalendarRemoveOutline"
        size="56"
        color="warning"
        class="mb-3"
      />
      <div class="hs-subheading mb-1">
        No observations in this range
      </div>
      <div class="text-medium-emphasis" style="max-width: 360px">
        The selected datastream{{ seriesDatastreams.length === 1 ? '' : 's' }}
        returned no data for the current time window. Try a different range
        from the <b>Time range</b> menu above.
      </div>
    </div>

    <div
      v-else
      class="data-vis-state flex-grow-1 d-flex flex-column justify-center align-center pa-6"
    >
      <div class="data-vis-state__steps">
        <div class="data-vis-state__step">
          <div class="data-vis-state__step-num d-inline-flex align-center justify-center rounded-pill">1</div>
          <v-icon
            :icon="mdiFilterVariant"
            size="24"
            color="primary"
            class="data-vis-state__step-icon"
          />
          <div class="data-vis-state__step-body">
            <div class="hs-title">Find a datastream</div>
            <div class="hs-text-sm text-medium-emphasis">
              Use the filter bar and the search box at the top of the table to
              narrow the list.
            </div>
          </div>
        </div>

        <div class="data-vis-state__step">
          <div class="data-vis-state__step-num d-inline-flex align-center justify-center rounded-pill">2</div>
          <v-icon
            :icon="mdiCheckboxMarkedOutline"
            size="24"
            color="primary"
            class="data-vis-state__step-icon"
          />
          <div class="data-vis-state__step-body">
            <div class="hs-title">Plot datastreams</div>
            <div class="hs-text-sm text-medium-emphasis">
              Click the <b>Plot</b> checkbox on rows to preview them together.
            </div>
          </div>
        </div>

        <div class="data-vis-state__step">
          <div class="data-vis-state__step-num d-inline-flex align-center justify-center rounded-pill">3</div>
          <v-icon
            :icon="mdiCalendarRange"
            size="24"
            color="primary"
            class="data-vis-state__step-icon"
          />
          <div class="data-vis-state__step-body">
            <div class="hs-title">Set the time range</div>
            <div class="hs-text-sm text-medium-emphasis">
              Pick the period to inspect from the <b>Time range</b> menu
              above, before or after plotting.
            </div>
          </div>
        </div>

        <div class="data-vis-state__step">
          <div class="data-vis-state__step-num d-inline-flex align-center justify-center rounded-pill">4</div>
          <v-icon
            :icon="mdiPencil"
            size="24"
            color="primary"
            class="data-vis-state__step-icon"
          />
          <div class="data-vis-state__step-body">
            <div class="hs-title">Edit one</div>
            <div class="hs-text-sm text-medium-emphasis">
              Click <b>Edit</b> on a row to pick or create its QC datastream and
              start a session.
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { mdiCalendarRange, mdiCalendarRemoveOutline, mdiCheckboxMarkedOutline, mdiFilterVariant, mdiPencil } from '@mdi/js'
import { useDataVisStore } from '@/store/dataVisualization'
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { usePlotlyStore } from '@/store/plotly'
import { useQcSessionStore } from '@/store/qcSession'
import Plot from '@/components/VisualizeData/Plot.vue'
import TimeRangeMenu from '@/components/VisualizeData/TimeRangeMenu.vue'

const { plotlyOptions } = storeToRefs(usePlotlyStore())

const { loadingStates, seriesDatastreams, qcDatastreamId } = storeToRefs(
  useDataVisStore()
)
const { openingDatastreamId } = storeToRefs(useQcSessionStore())

// Only what is fetching: the edit target never is.
const loadingCount = computed(
  () => Array.from(loadingStates.value.values()).filter(Boolean).length
)
// The edit target loads with its session instead.
const isOpeningSession = computed(
  () =>
    !!openingDatastreamId.value &&
    openingDatastreamId.value === qcDatastreamId.value
)
const isUpdating = computed(
  () => loadingCount.value > 0 || isOpeningSession.value
)

// The editor draws its target and source even with nothing else plotted.
const isDataAvailable = computed(() => {
  return plotlyOptions.value.traces?.length && seriesDatastreams.value?.length
})
</script>

<style scoped>
.data-vis-loading {
  inset: 0;
  z-index: 1;
  background-color: rgba(var(--v-theme-surface), 0.75);
}

.data-vis-toolbar {
  background-color: rgba(var(--v-theme-primary), 0.02);
  min-height: 40px;
}

.data-vis-state {
  background-color: rgba(var(--v-theme-primary), 0.02);
}

.data-vis-state__steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--hs-space-12);
  width: 100%;
}

.data-vis-state__step {
  position: relative;
  display: grid;
  grid-template-columns: 32px 1fr;
  column-gap: var(--hs-space-10);
  align-items: start;
  padding: var(--hs-space-12) var(--hs-space-16);
  background-color: rgb(var(--v-theme-surface));
  border: 1px solid rgba(var(--v-theme-primary), 0.15);
  border-radius: var(--hs-radius-md);
}

.data-vis-state__step-icon {
  grid-row: 1;
  grid-column: 1;
  align-self: start;
  margin-top: var(--hs-space-2);
}

.data-vis-state__step-body {
  grid-row: 1;
  grid-column: 2;
  min-width: 0;
  line-height: 1.35;
}

.data-vis-state__step-num {
  position: absolute;
  top: calc(-1 * var(--hs-space-10));
  left: var(--hs-space-12);
  min-width: 20px;
  height: 20px;
  padding: 0 var(--hs-space-6);
  background-color: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  font-size: 0.7rem;
  font-weight: 700;
  line-height: 1;
}

@media (max-width: 720px) {
  .data-vis-state__steps {
    grid-template-columns: 1fr;
  }
}
</style>
