<template>
  <v-card rounded="lg">
    <DialogHeader :icon="mdiCalendarOutline">
      <template #title>New session on "{{ managedName }}"</template>
      <template #subtitle>
        The window starts where the committed history ends and runs to the end
        of the source record. Adjust it to the period you want to edit: it can
        overlap committed sessions but cannot leave a gap before or after them.
      </template>
    </DialogHeader>

    <div class="px-6 pt-2 pb-4 d-flex flex-column ga-3">
      <div class="hs-text-sm">
        <div>
          <span class="text-medium-emphasis">Source data:</span>
          <span class="hs-font-data">
            {{ formatDateRange(source.phenomenonBeginTime, source.phenomenonEndTime) }}
          </span>
        </div>
        <div data-testid="session-window-committed">
          <span class="text-medium-emphasis">Committed history:</span>
          <span v-if="history" class="hs-font-data">
            {{ formatDateRange(history.begin.toISOString(), history.end.toISOString()) }}
          </span>
          <template v-else>Nothing committed yet</template>
        </div>
      </div>

      <template v-if="begin && end">
        <div v-if="presets.length" class="session-window__presets">
          <span
            v-for="preset in presets"
            :key="preset.id"
            :data-testid="`session-window-preset-slot-${preset.id}`"
            :title="preset.disabledReason ?? preset.title"
          >
            <v-chip
              :data-testid="`session-window-preset-${preset.id}`"
              :color="activePresetId === preset.id ? 'primary' : undefined"
              :variant="activePresetId === preset.id ? 'tonal' : 'outlined'"
              size="small"
              role="button"
              :aria-pressed="String(activePresetId === preset.id)"
              :disabled="!!preset.disabledReason"
              @click="applyPreset(preset)"
            >
              {{ preset.label }}
            </v-chip>
          </span>
        </div>

        <DatePickerField
          v-model="begin"
          data-testid="session-window-from"
          label="From"
          placeholder="Start date"
        />
        <DatePickerField
          v-model="end"
          data-testid="session-window-to"
          label="To"
          placeholder="End date"
        />
      </template>

      <v-alert
        v-if="issue"
        type="warning"
        variant="tonal"
        density="compact"
        data-testid="session-window-error"
      >
        <span class="hs-text-sm">{{ issue.message }}</span>
        <div v-if="issue.fix" class="mt-2">
          <v-btn
            variant="tonal"
            data-testid="session-window-fix"
            @click="applyFix(issue.fix)"
          >
            {{ issue.fix.label }}
          </v-btn>
        </div>
      </v-alert>
    </div>

    <v-divider />

    <v-card-actions class="px-4 py-2">
      <v-spacer />
      <v-btn-cancel
        data-testid="session-window-cancel"
        :disabled="loading"
        @click="emit('cancel')"
      >
        Cancel
      </v-btn-cancel>
      <v-btn-dialog-action
        data-testid="session-window-start"
        :disabled="!!issue"
        :loading="loading"
        @click="onStart"
      >
        Start session
      </v-btn-dialog-action>
    </v-card-actions>
  </v-card>
</template>

<script setup lang="ts">
import { mdiCalendarOutline } from '@mdi/js'
import { computed, ref } from 'vue'
import DatePickerField from '@/components/VisualizeData/DatePickerField.vue'
import DialogHeader from '@/components/base/DialogHeader.vue'
import { formatDateRange } from '@/utils/time'
import type { TimeWindow } from '@/utils/timeRangePresets'
import {
  NO_SOURCE_DATA_ISSUE,
  committedExtent,
  defaultSessionWindow,
  sessionWindowIssue,
  sessionWindowPresets,
  type SessionRange,
  type SessionWindowFix,
  type SessionWindowIssue,
  type SessionWindowPreset,
  type SourceExtent,
} from '@/utils/sessionWindow'

const props = defineProps<{
  managedName: string
  source: SourceExtent
  sessions: readonly SessionRange[]
  loading?: boolean
}>()

const emit = defineEmits<{
  (e: 'confirm', window: TimeWindow): void
  (e: 'cancel'): void
}>()

const initial = defaultSessionWindow(props.source, props.sessions)
const begin = ref<Date | null>(initial?.begin ?? null)
const end = ref<Date | null>(initial?.end ?? null)

const history = computed(() => committedExtent(props.sessions))
const presets = computed(() => sessionWindowPresets(props.source, props.sessions))

const issue = computed<SessionWindowIssue | null>(() => {
  if (!begin.value || !end.value) return NO_SOURCE_DATA_ISSUE
  return sessionWindowIssue(
    { begin: begin.value, end: end.value },
    props.source,
    props.sessions
  )
})

const activePresetId = computed(() => {
  const from = begin.value?.getTime()
  const to = end.value?.getTime()
  if (from === undefined || to === undefined) return null
  return (
    presets.value.find(
      (p) => p.window.begin.getTime() === from && p.window.end.getTime() === to
    )?.id ?? null
  )
})

function applyPreset(preset: SessionWindowPreset) {
  begin.value = new Date(preset.window.begin)
  end.value = new Date(preset.window.end)
}

// Only the endpoints the fix names move; a valid one is left as the user set it.
function applyFix(fix: SessionWindowFix) {
  if (fix.begin) begin.value = new Date(fix.begin)
  if (fix.end) end.value = new Date(fix.end)
}

function onStart() {
  if (issue.value || !begin.value || !end.value) return
  emit('confirm', { begin: begin.value, end: end.value })
}
</script>

<style scoped>
.session-window__presets {
  display: flex;
  flex-wrap: wrap;
  gap: var(--hs-space-4);
}
</style>
