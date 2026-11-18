<template>
  <div class="edit-history-step-details px-3 py-2">
    <template v-if="showArgs">
      <div class="hs-text-sm text-medium-emphasis mb-1">Arguments</div>
      <ul class="edit-history-step-details__args pa-0 ma-0 overflow-y-auto">
        <li
          v-for="(arg, argIdx) of entry.args"
          :key="argIdx"
          class="hs-text-sm px-1 py-1"
          style="word-break: break-all"
        >
          <code class="hs-text-sm hs-font-data">{{ formatArg(arg) }}</code>
        </li>
      </ul>
    </template>

    <div v-if="times.length" :data-testid="`history-points-${index}`">
      <div
        class="hs-text-sm text-medium-emphasis mb-1"
        :class="{ 'mt-3': showArgs }"
      >
        Points ({{ times.length.toLocaleString() }})
      </div>
      <v-virtual-scroll
        :items="times"
        :item-height="POINT_ROW_HEIGHT"
        max-height="12rem"
        class="edit-history-step-details__points"
      >
        <template #default="{ item }">
          <div
            class="hs-text-sm hs-font-data px-1"
            :style="{ height: `${POINT_ROW_HEIGHT}px` }"
          >
            {{ formatDateTime(item) }}
          </div>
        </template>
      </v-virtual-scroll>
    </div>

    <!-- Dev-only: whether the dispatch ran on a worker or inline. -->
    <div
      v-if="applied && isDev && entry.execution?.mode"
      class="hs-text-sm text-medium-emphasis mt-3 d-flex align-center ga-2"
      :data-testid="`history-execution-${index}`"
    >
      <v-chip
        size="x-small"
        variant="tonal"
        :color="entry.execution.mode === 'inline' ? 'success' : 'primary'"
        class="edit-history-step-details__mode hs-label text-uppercase"
        :title="
          entry.execution.mode === 'inline'
            ? 'Ran on the main thread (inline)'
            : 'Ran on a web worker'
        "
      >
        {{ entry.execution.mode }}
      </v-chip>
    </div>

    <div
      v-if="entry.performedBy"
      class="hs-text-sm text-medium-emphasis mt-3"
      :data-testid="`history-author-detail-${index}`"
    >
      Applied by {{ entry.performedBy }}
    </div>

    <v-textarea
      v-if="!readOnly"
      :model-value="entry.comment ?? ''"
      :data-testid="`history-comment-${index}`"
      label="Comment"
      placeholder="Why was this operation applied?"
      variant="outlined"
      density="compact"
      rows="2"
      auto-grow
      hide-details
      class="hs-text-sm mt-3"
      @update:model-value="emit('update:comment', $event)"
    />
    <template v-else>
      <div class="hs-text-sm text-medium-emphasis mt-3 mb-1">Comment</div>
      <div
        class="hs-text-sm"
        :class="{ 'text-medium-emphasis font-italic': !entry.comment }"
        :data-testid="`history-comment-readonly-${index}`"
      >
        {{ entry.comment || 'No comment.' }}
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
/** The expanded part of an edit history step: its arguments, the points it
 *  changed, who applied it, and its comment. */

import { computed } from 'vue'
import { EnumFilterOperations, type HistoryItem } from '@uwrl/qc-utils'
import { formatDateTime } from '@/utils/time'

const props = defineProps<{
  entry: HistoryItem
  index: number
  /** False for a step past the one on screen, whose run no longer holds. */
  applied: boolean
  readOnly: boolean
}>()

const emit = defineEmits<{ (e: 'update:comment', value: string): void }>()

const isDev = import.meta.env.DEV

const POINT_ROW_HEIGHT = 24

// Read at run time, so they name points that later edits move or renumber.
const times = computed(() => Array.from(props.entry.execution?.times ?? []))

// A selection's only argument is the positions its points list replaces.
const showArgs = computed(
  () =>
    !(props.entry.method === EnumFilterOperations.SELECTION && times.value.length)
)

function formatArg(arg: unknown): string {
  if (Array.isArray(arg)) {
    const len = arg.length
    if (!len) return '[]'
    const preview = arg
      .slice(0, 5)
      .map((v) => (typeof v === 'number' ? v : JSON.stringify(v)))
      .join(', ')
    return len <= 5 ? `[${preview}]` : `[${preview}, … (${len} items)]`
  }
  if (arg && typeof arg === 'object') {
    try {
      return JSON.stringify(arg)
    } catch {
      return String(arg)
    }
  }
  return String(arg)
}
</script>

<style scoped>
.edit-history-step-details {
  background-color: rgba(var(--v-theme-primary), 0.03);
  border-left: 2px solid rgb(var(--v-theme-primary));
}

.edit-history-step-details__args {
  list-style: none;
  max-height: 12rem;
}

.edit-history-step-details__mode {
  height: var(--hs-space-16);
  padding-inline: var(--hs-space-6);
}
</style>
