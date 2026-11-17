<template>
  <v-card rounded="lg">
    <div class="d-flex align-start ga-3 px-4 pt-4 pb-2">
      <v-avatar color="primary" variant="tonal" size="40" class="flex-shrink-0">
        <v-icon :icon="mdiPencilBoxOutline" />
      </v-avatar>
      <div>
        <div class="hs-subheading">
          Quality control for "{{ source.name }}"
        </div>
        <div class="hs-text-sm text-medium-emphasis mt-1">
          Continue an in-progress session, start a new one, or set up a new
          managed datastream.
        </div>
      </div>
    </div>

    <v-divider />

    <div class="qc-chooser__body pa-4">
      <div v-if="loading" class="py-6 text-center">
        <v-progress-circular indeterminate color="primary" size="28" />
      </div>

      <template v-else>
        <HsEmptyState
          v-if="!options.length"
          class="qc-chooser__empty"
          compact
          title="No QC datastreams for this source yet."
        >
          Create one to start editing.
        </HsEmptyState>

        <v-card
          v-for="opt in options"
          :key="opt.historyId"
          variant="outlined"
          class="mb-3"
        >
          <div class="px-3 py-2 d-flex align-center ga-2">
            <v-icon :icon="mdiPencilBoxOutline" color="primary" size="18" />
            <div class="d-flex flex-column" style="min-width: 0">
              <span class="hs-title">
                {{ opt.managed.name }}
              </span>
              <span class="hs-text-sm text-medium-emphasis">
                {{ summary(opt) }}
              </span>
            </div>
            <v-spacer />
            <v-btn-icon
              size="small"
              :icon="mdiTrashCanOutline"
              color="error"
              :data-testid="`delete-managed-${opt.managed.id}`"
              title="Delete this managed datastream"
              @click="pendingDelete = { option: opt }"
            />
          </div>

          <v-divider />

          <v-timeline
            side="end"
            align="start"
            density="compact"
            truncate-line="both"
            line-thickness="2"
            class="px-3 py-2"
          >
            <!-- Heads the timeline as its own node so starting a session
                 reads as part of the history rather than a header action. -->
            <SessionTimelineItem v-if="!hasInProgress(opt)" kind="new">
              <div class="d-flex align-center ga-2">
                <div class="flex-grow-1 hs-text-sm text-medium-emphasis">
                  {{
                    opt.sessions.length
                      ? 'Continue from the latest commit'
                      : 'No sessions yet'
                  }}
                </div>
                <v-btn-dialog-action
                  class="flex-shrink-0"
                  :data-testid="`edit-managed-${opt.managed.id}`"
                  @click="emit('edit', opt)"
                >
                  Start new session
                </v-btn-dialog-action>
              </div>
            </SessionTimelineItem>
            <!-- Only one session can be open at a time; say so rather than
                 leaving the start node out. -->
            <SessionTimelineItem
              v-else
              kind="new"
              :data-testid="`session-blocked-${opt.managed.id}`"
            >
              <div class="hs-text-sm text-medium-emphasis">
                A session is in progress. Continue it, or delete it to start a
                new one.
              </div>
            </SessionTimelineItem>

            <SessionTimelineItem
              v-for="s in orderedSessions(opt.sessions)"
              :key="s.id"
              :kind="s.status"
              :data-testid="`chooser-session-${s.id}`"
            >
              <div class="d-flex align-center ga-2">
                <div class="flex-grow-1" style="min-width: 0">
                  <div class="hs-title text-truncate">
                    {{ sessionLabel(s) }}
                  </div>
                  <div
                    v-if="s.description"
                    class="hs-text-sm hs-font-data text-medium-emphasis text-truncate"
                  >
                    {{ sessionPeriod(s) }}
                  </div>
                  <!-- The Continue button carries this state visually, so the
                       row only needs it spelled out for screen readers. -->
                  <span v-if="s.status === 'in_progress'" class="d-sr-only">
                    In progress
                  </span>
                </div>

                <v-chip
                  v-if="s.status !== 'in_progress'"
                  size="x-small"
                  color="default"
                  variant="tonal"
                  label
                  class="flex-shrink-0"
                >
                  Committed
                </v-chip>

                <v-btn-dialog-action
                  v-if="s.status === 'in_progress'"
                  class="flex-shrink-0"
                  :data-testid="`continue-session-${s.id}`"
                  @click="emit('edit', opt)"
                >
                  Continue
                </v-btn-dialog-action>
                <!-- A committed session's edits are already on the managed
                     datastream, so only the in-progress one can be deleted. -->
                <v-btn-icon
                  size="x-small"
                  v-if="s.status === 'in_progress'"
                  :icon="mdiTrashCanOutline"
                  color="error"
                  class="flex-shrink-0"
                  :data-testid="`delete-session-${s.id}`"
                  title="Delete this session"
                  @click="pendingDelete = { option: opt, session: s }"
                />
              </div>
            </SessionTimelineItem>
          </v-timeline>
        </v-card>

        <!-- Secondary once there is a managed datastream to start a
             session on. -->
        <v-btn
          block
          :variant="options.length ? 'text' : 'tonal'"
          color="primary"
          :prepend-icon="mdiPlus"
          data-testid="chooser-create-managed"
          @click="emit('create')"
        >
          Create new managed datastream
        </v-btn>
      </template>
    </div>

    <v-divider />

    <v-card-actions class="px-4 py-2">
      <v-spacer />
      <v-btn-cancel data-testid="chooser-cancel" @click="emit('cancel')">
        Cancel
      </v-btn-cancel>
    </v-card-actions>
  </v-card>

  <v-dialog v-model="confirmOpen" max-width="480" persistent>
    <v-card
      v-if="pendingDelete"
      rounded="lg"
      :data-testid="
        pendingDelete.session ? 'delete-session-dialog' : 'delete-managed-dialog'
      "
    >
      <div class="d-flex align-center ga-3 px-6 pt-5 pb-2">
        <v-avatar color="error" variant="tonal" size="40">
          <v-icon :icon="mdiDeleteAlertOutline" size="22" />
        </v-avatar>
        <div class="d-flex flex-column">
          <div class="hs-heading">
            {{
              pendingDelete.session
                ? 'Delete this session?'
                : 'Delete this managed datastream?'
            }}
          </div>
          <div class="hs-text-sm text-medium-emphasis">
            This permanently removes quality control work
          </div>
        </div>
      </div>

      <v-card-text class="pt-2 pb-4 px-6">
        <p v-if="pendingDelete.session" class="mb-3">
          "{{ sessionLabel(pendingDelete.session) }}" and its saved operations
          are removed. Nothing in it was committed, so the managed datastream's
          observations and earlier sessions are untouched.
        </p>
        <p v-else class="mb-3">
          "{{ pendingDelete.option.managed.name }}", its observations and its
          {{ pendingDelete.option.sessions.length }} session{{
            pendingDelete.option.sessions.length === 1 ? '' : 's'
          }}
          are removed. The source datastream is untouched.
        </p>

        <v-alert type="error" variant="tonal" density="compact">
          <span class="hs-text-sm">This cannot be undone.</span>
        </v-alert>
      </v-card-text>

      <v-divider />
      <v-card-actions class="d-flex align-center ga-2 px-4 py-3">
        <v-btn-cancel data-testid="cancel-delete" @click="pendingDelete = null">
          Cancel
        </v-btn-cancel>
        <v-spacer />
        <v-btn-destructive
          :prepend-icon="mdiDeleteOutline"
          :data-testid="
            pendingDelete.session
              ? `confirm-delete-session-${pendingDelete.session.id}`
              : `confirm-delete-${pendingDelete.option.managed.id}`
          "
          @click="onConfirmDelete"
        >
          {{ pendingDelete.session ? 'Delete session' : 'Delete datastream' }}
        </v-btn-destructive>
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { mdiDeleteAlertOutline, mdiDeleteOutline, mdiPencilBoxOutline, mdiPlus, mdiTrashCanOutline } from '@mdi/js'
import { computed, ref } from 'vue'
import type { Datastream, QualityControlSession } from '@hydroserver/client'
import type { ManagedDatastreamOption } from '@/composables/useManagedDatastreams'
import { formatDateRange } from '@/utils/time'
import { datastreamSummary } from '@/utils/datastreamSummary'
import { HsEmptyState } from '@hydroserver/design-system/vue'
import SessionTimelineItem from '@/components/EditData/SessionTimelineItem.vue'

defineProps<{
  source: Datastream
  options: ManagedDatastreamOption[]
  loading?: boolean
}>()

const emit = defineEmits<{
  (e: 'edit', option: ManagedDatastreamOption): void
  (e: 'delete', option: ManagedDatastreamOption): void
  (e: 'deleteSession', option: ManagedDatastreamOption, sessionId: string): void
  (e: 'create'): void
  (e: 'cancel'): void
}>()

// The delete awaiting confirmation: a whole managed datastream, or one of
// its sessions.
const pendingDelete = ref<{
  option: ManagedDatastreamOption
  session?: QualityControlSession
} | null>(null)

const confirmOpen = computed({
  get: () => !!pendingDelete.value,
  set: (open: boolean) => {
    if (!open) pendingDelete.value = null
  },
})

function onConfirmDelete() {
  const pending = pendingDelete.value
  pendingDelete.value = null
  if (!pending) return
  if (pending.session) emit('deleteSession', pending.option, pending.session.id)
  else emit('delete', pending.option)
}

const summary = (opt: ManagedDatastreamOption) =>
  datastreamSummary(opt.managed, opt.sessions)

const hasInProgress = (opt: ManagedDatastreamOption) =>
  opt.sessions.some((s) => s.status === 'in_progress')

const orderedSessions = (sessions: QualityControlSession[]) =>
  [...sessions].sort((a, b) => a.createdAt.localeCompare(b.createdAt))

const sessionPeriod = (s: QualityControlSession) =>
  formatDateRange(s.phenomenonTimeStart, s.phenomenonTimeEnd)

const sessionLabel = (s: QualityControlSession) =>
  s.description || sessionPeriod(s)
</script>

<style scoped>
/* The shared compact padding is sized for a panel, not a one-line message. */
.qc-chooser__body .qc-chooser__empty {
  padding: var(--hs-space-12) var(--hs-space-20);
}
</style>
