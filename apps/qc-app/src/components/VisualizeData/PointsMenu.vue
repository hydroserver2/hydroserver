<template>
  <div
    v-if="isPlotPreview || activeTab === 'plot'"
    class="points-menu d-inline-flex align-stretch rounded-lg"
    :class="{
      'points-menu--on': areTooltipsEnabled,
      'points-menu--off': !areTooltipsEnabled,
    }"
  >
    <div
      v-if="tooltipsMode === 'auto'"
      data-testid="tooltips-counter"
      class="points-menu__cell points-menu__cell--counter d-inline-flex align-center justify-center"
      aria-live="polite"
      :title="
        tooltipsAutoDisabled
          ? `Data points disabled: ${visiblePoints.toLocaleString()} visible, threshold ${tooltipsMaxDataPoints.toLocaleString()}`
          : `${visiblePoints.toLocaleString()} of ${tooltipsMaxDataPoints.toLocaleString()} threshold points visible`
      "
    >
      <span
        class="points-menu__count"
        :class="{
          'points-menu__count--over': tooltipsAutoDisabled,
        }"
        >{{ visiblePoints.toLocaleString() }}</span
      >
      <span class="points-menu__count-sep"
        >/{{ tooltipsMaxDataPoints.toLocaleString() }}</span
      >
    </div>
    <button
      v-else
      type="button"
      data-testid="tooltips-toggle-btn"
      class="points-menu__cell points-menu__cell--toggle d-inline-flex align-center justify-center cursor-pointer"
      :aria-label="`Data points: ${areTooltipsEnabled ? 'on' : 'off'} (click to toggle)`"
      :aria-pressed="areTooltipsEnabled"
      @click="toggleTooltips"
    >
      <v-icon :icon="mdiChartTimelineVariant" size="18" />
    </button>

    <span class="points-menu__divider" aria-hidden="true" />

    <v-menu
      v-model="modeMenuOpen"
      :close-on-content-click="false"
      location="bottom end"
      offset="6"
    >
      <template #activator="{ props: caretProps }">
        <button
          v-bind="caretProps"
          type="button"
          data-testid="tooltips-mode-btn"
          class="points-menu__cell points-menu__cell--caret d-inline-flex align-center justify-center cursor-pointer"
          :aria-label="`Data points mode: ${tooltipsModeLabel}`"
        >
          <v-icon :icon="mdiMenuDown" size="18" />
        </button>
      </template>
      <v-list
        density="compact"
        min-width="300"
        class="qc-popover"
        data-testid="tooltips-mode-menu"
      >
        <v-list-subheader
          class="text-uppercase hs-label"
        >
          Data points
        </v-list-subheader>
        <v-list-item
          v-for="opt in tooltipsModeOptions"
          :key="opt.value"
          :data-testid="`tooltips-mode-${opt.value}`"
          :active="tooltipsMode === opt.value"
          color="primary"
          @click="setTooltipsMode(opt.value)"
        >
          <template #prepend>
            <v-icon
              :icon="
                tooltipsMode === opt.value
                  ? mdiCheckCircle
                  : mdiCircleOutline
              "
              :color="tooltipsMode === opt.value ? 'primary' : 'default'"
              size="18"
            />
          </template>
          <v-list-item-title>
            {{ opt.title }}
          </v-list-item-title>
          <v-list-item-subtitle class="hs-text-sm">
            {{ opt.subtitle }}
          </v-list-item-subtitle>
        </v-list-item>

        <template v-if="tooltipsMode === 'auto'">
          <v-divider class="my-1" />
          <div class="px-4 pt-2 pb-3">
            <div
              :id="thresholdPromptId"
              class="hs-text-md text-medium-emphasis mb-3"
            >
              Points stop rendering above this count; only the line
              remains.<br />Raise on fast machines, lower on slow ones.
            </div>
            <div class="d-flex align-center ga-2">
              <v-text-field
                v-model.number="pendingThreshold"
                :aria-labelledby="thresholdPromptId"
                data-testid="threshold-input"
                type="number"
                min="100"
                step="1000"
                density="compact"
                variant="outlined"
                hide-details
                single-line
                suffix="pts"
                class="flex-grow-1"
                @keyup.enter="applyThreshold"
              />
              <v-btn-dialog-action
                data-testid="threshold-apply-btn"
                :disabled="!isPendingThresholdValid"
                @click="applyThreshold"
              >
                Apply
              </v-btn-dialog-action>
            </div>
          </div>
        </template>
      </v-list>
    </v-menu>
  </div>
</template>

<script setup lang="ts">
import { mdiChartTimelineVariant, mdiCheckCircle, mdiCircleOutline, mdiMenuDown } from '@mdi/js'
import { computed, ref, useId } from 'vue'
import { storeToRefs } from 'pinia'
import { usePlotlyStore } from '@/store/plotly'
import { useUIStore } from '@/store/userInterface'
import { handleRelayout } from '@/utils/plotting/plotly'
import { useBufferedNumber } from '@/composables/useBufferedNumber'

const {
  areTooltipsEnabled,
  visiblePoints,
  tooltipsMaxDataPoints,
  tooltipsMode,
  tooltipsManualEnabled,
  activeTab,
} = storeToRefs(usePlotlyStore())
const { isPlotPreview } = storeToRefs(useUIStore())
const thresholdPromptId = useId()

const tooltipsAutoDisabled = computed(
  () =>
    tooltipsMode.value === 'auto' &&
    visiblePoints.value > tooltipsMaxDataPoints.value
)
const tooltipsModeOptions = [
  {
    value: 'manual',
    title: 'Manual toggle',
    subtitle: 'Click the icon to turn data points on or off',
  },
  {
    value: 'auto',
    title: 'Automatic',
    subtitle: 'Show until the visible-points threshold is reached',
  },
] as const
const tooltipsModeLabel = computed(
  () =>
    tooltipsModeOptions.find((o) => o.value === tooltipsMode.value)?.title ??
    'Automatic'
)
const modeMenuOpen = ref(false)
function setTooltipsMode(mode: 'manual' | 'auto') {
  tooltipsMode.value = mode
  if (mode === 'manual') modeMenuOpen.value = false
  handleRelayout(null)
}

function toggleTooltips() {
  // Manual override; switching back to auto must go through the
  // dropdown so a stray click doesn't drop the user out of the
  // threshold-driven behaviour they configured.
  tooltipsManualEnabled.value = !areTooltipsEnabled.value
  tooltipsMode.value = 'manual'
  handleRelayout(null)
}

const {
  pending: pendingThreshold,
  isValid: isPendingThresholdValid,
  apply: applyPendingThreshold,
} = useBufferedNumber(tooltipsMaxDataPoints, modeMenuOpen, { min: 100 })
const applyThreshold = () => {
  if (applyPendingThreshold()) {
    modeMenuOpen.value = false
    handleRelayout(null)
  }
}
</script>

<style scoped>
/* Combobox-style data-points control. Wrapper owns the chrome
   so the two cells read as one control. */
.points-menu {
  height: 36px;
  border: 1px solid transparent;
  transition:
    background-color 120ms ease,
    border-color 120ms ease;
}
.points-menu--on {
  background-color: rgba(var(--v-theme-primary), 0.12);
  border-color: rgba(var(--v-theme-primary), 0.22);
  color: rgb(var(--v-theme-primary));
}
.points-menu--off {
  background-color: transparent;
  border-color: rgba(var(--v-theme-on-surface), 0.16);
  color: rgba(var(--v-theme-on-surface), 0.6);
}

.points-menu__cell {
  background: transparent;
  border: none;
  padding: 0;
  color: inherit;
  transition: background-color 120ms ease;
}
.points-menu__cell:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: -2px;
}
.points-menu__cell--toggle {
  width: 30px;
  border-top-left-radius: calc(var(--hs-radius-md) - 1px);
  border-bottom-left-radius: calc(var(--hs-radius-md) - 1px);
}

.points-menu__cell--counter {
  padding: 0 var(--hs-space-8);
  border-top-left-radius: calc(var(--hs-radius-md) - 1px);
  border-bottom-left-radius: calc(var(--hs-radius-md) - 1px);
  cursor: default;
  gap: var(--hs-space-4);
  font-family: var(--hs-font-data);
  font-size: 0.7rem;
  line-height: 1;
  white-space: nowrap;
}

.points-menu__count {
  font-weight: 600;
}

.points-menu__count--over {
  color: rgb(var(--v-theme-warning));
}

.points-menu__count-sep {
  opacity: 0.6;
}
.points-menu__cell--caret {
  width: 22px;
  border-top-right-radius: calc(var(--hs-radius-md) - 1px);
  border-bottom-right-radius: calc(var(--hs-radius-md) - 1px);
}
.points-menu__cell:not(:disabled):hover {
  background-color: rgba(var(--v-theme-on-surface), 0.06);
}
.points-menu--on
  .points-menu__cell:not(:disabled):hover {
  background-color: rgba(var(--v-theme-primary), 0.18);
}
.points-menu__cell:disabled {
  cursor: default;
  opacity: 0.5;
}

.points-menu__divider {
  width: 1px;
  align-self: stretch;
  background-color: rgba(var(--v-theme-on-surface), 0.16);
}
.points-menu--on .points-menu__divider {
  background-color: rgba(var(--v-theme-primary), 0.22);
}
</style>
