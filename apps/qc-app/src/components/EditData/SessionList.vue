<template>
  <div class="qc-session-list">
    <div class="qc-session-list__header px-1 py-1 d-flex align-center ga-2">
      <v-icon :icon="mdiSourceBranch" color="primary" size="16" />
      <span class="hs-text-sm font-weight-medium">Sessions</span>
    </div>

    <HsEmptyState v-if="!sessions.length" compact title="No sessions yet." />

    <v-timeline
      v-else
      side="end"
      align="start"
      density="compact"
      truncate-line="both"
      line-thickness="2"
      class="qc-session-list__timeline px-2 py-2"
    >
      <SessionTimelineItem
        v-for="session of orderedSessions"
        :key="session.id"
        :kind="session.status"
        :viewed="session.id === viewedSessionId"
        :data-testid="`session-${session.id}`"
      >
        <!-- Only the header selects; clicks inside the nested panel must not. -->
        <div class="d-flex align-start ga-2">
          <button
            type="button"
            class="qc-session-list__header-btn flex-grow-1 cursor-pointer"
            :data-testid="`session-header-${session.id}`"
            @click="onSelect(session)"
          >
            <div class="hs-text-sm font-weight-medium text-truncate">
              {{ sessionLabel(session) }}
            </div>
            <div
              v-if="session.description"
              class="hs-text-sm hs-font-data text-medium-emphasis text-truncate"
            >
              {{ sessionPeriod(session) }}
            </div>
          </button>
          <div class="d-flex flex-column align-end ga-1 flex-shrink-0">
            <v-chip
              v-if="session.id === currentSessionId"
              size="x-small"
              color="warning"
              variant="tonal"
              label
            >
              Editing
            </v-chip>
            <v-btn-cancel
              v-else-if="session.id === viewedSessionId && isReadOnly && currentSessionId"
              size="small"
              :prepend-icon="mdiKeyboardReturn"
              data-testid="session-return-current"
              @click="returnToCurrent"
            >
              Return to current
            </v-btn-cancel>
            <v-chip v-else size="x-small" color="default" variant="tonal" label>
              View
            </v-chip>
            <slot v-if="session.id === currentSessionId" name="current-action" />
          </div>
        </div>

        <div v-if="session.id === viewedSessionId" class="mt-2">
          <slot name="operations" />
        </div>
        <div
          v-else-if="operationCount(session)"
          class="hs-text-sm text-medium-emphasis mt-1 cursor-pointer"
          :data-testid="`session-preview-${session.id}`"
          @click="onSelect(session)"
        >
          {{ previewLabel(session) }}
        </div>
        <div
          v-else
          class="hs-text-sm text-medium-emphasis font-italic mt-1"
          :data-testid="`session-preview-${session.id}`"
        >
          No operations.
        </div>
      </SessionTimelineItem>
    </v-timeline>

    <div v-if="!viewedSessionId" class="pa-2">
      <slot name="operations" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { mdiKeyboardReturn, mdiSourceBranch } from '@mdi/js'
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useQcSessionStore } from '@/store/qcSession'
import { HsEmptyState } from '@hydroserver/design-system/vue'
import SessionTimelineItem from '@/components/EditData/SessionTimelineItem.vue'
import { formatDateRange } from '@/utils/time'
import { sessionOperations } from '@/utils/qcHistory'
import type { QualityControlSession } from '@hydroserver/client'

const store = useQcSessionStore()
const { sessions, currentSessionId, viewedSessionId, isReadOnly } =
  storeToRefs(store)

// Oldest first by creation time. Phenomenon start orders by the edited
// window, which says nothing about recency and ties on equal windows.
const orderedSessions = computed(() =>
  [...sessions.value].sort((a, b) => a.createdAt.localeCompare(b.createdAt))
)

const sessionPeriod = (session: QualityControlSession): string =>
  formatDateRange(session.phenomenonTimeStart, session.phenomenonTimeEnd)

const operationCount = (session: QualityControlSession): number =>
  sessionOperations(session).length

function previewLabel(session: QualityControlSession): string {
  const total = operationCount(session)
  return `${total} operation${total === 1 ? '' : 's'}`
}

function sessionLabel(session: QualityControlSession): string {
  return session.description || sessionPeriod(session)
}

defineSlots<{
  operations?: () => any
  /** Shown in the current session's card, e.g. the Close session button. */
  'current-action'?: () => any
}>()

const emit = defineEmits<{ (e: 'view', sessionId: string): void }>()

function onSelect(session: QualityControlSession): void {
  emit('view', session.id)
}

function returnToCurrent(): void {
  if (currentSessionId.value) emit('view', currentSessionId.value)
}
</script>

<style scoped>
.qc-session-list__header {
  min-height: var(--hs-space-32);
}

.qc-session-list__header-btn {
  min-width: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
}

.qc-session-list__header-btn:focus-visible {
  outline: 2px solid rgb(var(--v-theme-primary));
  outline-offset: 2px;
}
</style>
