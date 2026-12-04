<template>
  <div
    v-if="!loading"
    class="datastream-task-link"
    :class="statusClass"
  >
    <v-icon
      :class="[
        'datastream-task-link__icon',
        tasks.length === 1
          ? tasks[0].iconClass
          : '',
      ]"
      :icon="
        !tasks.length
          ? mdiLinkOff
          : tasks.length > 1
            ? mdiAlertOctagon
            : tasks[0].icon
      "
      size="20"
    />
    <div class="datastream-task-link__body">
      <div class="datastream-task-link__meta">
        <span class="datastream-task-link__label hs-label">
          {{
            tasks.length > 1
              ? 'Multiple task targets'
              : tasks.length === 1
                ? tasks[0].label
                : 'No task connected'
          }}
        </span>
        <template
          v-if="tasks.length === 1"
        >
          <RouterLink
            class="datastream-task-link__name hs-title"
            :to="tasks[0].route"
          >
            {{ tasks[0].displayName }}
          </RouterLink>
          <span
            class="datastream-task-link__status"
            :title="tasks[0].status"
          >
            <span
              class="datastream-task-link__dot"
              :style="{
                backgroundColor: taskStatusColor(
                  tasks[0]
                ),
              }"
            />
            <small
              class="datastream-task-link__last-ran font-weight-medium"
            >
              {{
                lastRanLabel(tasks[0])
              }}
            </small>
          </span>
        </template>
        <span
          v-else-if="tasks.length > 1"
          class="datastream-task-link__conflict-text font-weight-bold"
        >
          {{ tasks.length }} tasks are
          feeding this datastream.
        </span>
      </div>
      <div
        v-if="tasks.length > 1"
        class="datastream-task-link__tasks"
      >
        <RouterLink
          v-for="task in tasks"
          :key="task.id"
          :to="task.route"
          class="font-weight-bold"
        >
          {{ task.displayName }}
        </RouterLink>
      </div>
    </div>
    <v-btn
      v-if="tasks.length === 1"
      size="small"
      variant="text"
      color="primary"
      :append-icon="mdiChevronRight"
      :to="tasks[0].route"
    >
      Manage task
    </v-btn>
  </div>
  <div
    v-else
    class="datastream-task-link datastream-task-link--loading"
    aria-label="Loading task information"
  >
    <span class="datastream-task-link__loading-icon" />
    <div class="datastream-task-link__body">
      <span
        class="datastream-task-link__loading-bar datastream-task-link__loading-bar--label"
      />
      <span
        class="datastream-task-link__loading-bar datastream-task-link__loading-bar--name"
      />
    </div>
  </div>
</template>

<script lang="ts">
import type { StatusType } from '@hydroserver/client'

export type LinkedDatastreamTask = {
  id: string
  name: string
  displayName: string
  label: string
  icon: string
  iconClass: string
  status: StatusType
  lastRunAt: string | null
  route: {
    name: string
    params: { view: string }
    query: Record<string, string>
  }
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { mdiAlertOctagon, mdiChevronRight, mdiLinkOff } from '@mdi/js'
import { TASK_STATUS_COLORS } from '@/utils/orchestration/taskStatusColors'

const props = defineProps<{
  tasks: LinkedDatastreamTask[]
  loading: boolean
}>()

const statusClass = computed(() => {
  if (!props.tasks.length) return 'datastream-task-link--none'
  if (props.tasks.length > 1) return 'datastream-task-link--conflict'

  const statusClasses: Record<StatusType, string> = {
    OK: 'datastream-task-link--ok',
    Pending: 'datastream-task-link--pending',
    'Needs attention': 'datastream-task-link--attention',
    'Violations found': 'datastream-task-link--violations',
    'Behind schedule': 'datastream-task-link--behind',
    Unknown: 'datastream-task-link--none',
    'Loading paused': 'datastream-task-link--none',
  }
  return statusClasses[props.tasks[0].status]
})

const taskStatusColor = (task: LinkedDatastreamTask) =>
  TASK_STATUS_COLORS[task.status] ?? TASK_STATUS_COLORS.Unknown

const formatRelativeTime = (iso: string | null) => {
  if (!iso) return null
  const then = new Date(iso).getTime()
  if (Number.isNaN(then)) return null

  const diffSeconds = Math.round((Date.now() - then) / 1000)
  if (diffSeconds < 45) return 'just now'

  const units: [number, string][] = [
    [60, 'min'],
    [60, 'hr'],
    [24, 'day'],
    [30, 'mo'],
    [12, 'yr'],
  ]
  let value = diffSeconds / 60
  let label = 'min'
  for (let i = 1; i < units.length && value >= units[i][0]; i += 1) {
    value /= units[i][0]
    label = units[i][1]
  }
  const rounded = Math.round(value)
  return `${rounded} ${label}${rounded === 1 ? '' : 's'} ago`
}

const lastRanLabel = (task: LinkedDatastreamTask) => {
  const relative = formatRelativeTime(task.lastRunAt)
  return relative ? `Last ran ${relative}` : 'Never ran'
}
</script>

<style scoped>
.datastream-task-link {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.75rem;
  width: 100%;
  padding: 0.55rem 0.65rem;
  border-left: 3px solid #546e7a;
  border-radius: 6px;
  background: #eceff1;
  color: rgba(0, 0, 0, 0.87);
}

/* Task strip sits flush at the bottom of each card as an integral footer. */
.datastream-task-link--card {
  border-radius: 0;
  width: 100%;
  padding: 0.45rem 0.85rem;
  border-top: 1px solid #eef0f3;
}

.datastream-task-link--ok {
  border-left-color: #357a38;
  background: #e8f5e9;
  color: rgba(0, 0, 0, 0.87);
}

.datastream-task-link--attention,
.datastream-task-link--conflict {
  border-left-color: #c62828;
  background: #fdecea;
  color: rgba(0, 0, 0, 0.87);
}

.datastream-task-link--pending {
  border-left-color: #1769aa;
  background: #e3f1fd;
  color: rgba(0, 0, 0, 0.87);
}

.datastream-task-link--behind {
  border-left-color: #e65100;
  background: #fff3e0;
  color: rgba(0, 0, 0, 0.87);
}

.datastream-task-link--violations {
  border-left-color: var(--hs-warning);
  background: color-mix(in srgb, var(--hs-warning) 12%, var(--hs-surface));
  color: var(--hs-text-primary);
}

.datastream-task-link--none {
  border-left-color: #546e7a;
  background: #eceff1;
  color: rgba(0, 0, 0, 0.87);
}

.datastream-task-link--loading {
  border-left-color: #90a4ae;
  background: #f3f6f8;
  color: rgba(0, 0, 0, 0.38);
}

.datastream-task-link__loading-icon,
.datastream-task-link__loading-bar {
  display: block;
  flex: none;
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    rgba(120, 144, 156, 0.14) 0%,
    rgba(120, 144, 156, 0.28) 42%,
    rgba(120, 144, 156, 0.14) 82%
  );
  background-size: 220% 100%;
  animation: datastream-task-skeleton 1.4s ease-in-out infinite;
}

.datastream-task-link__loading-icon {
  width: 1.1rem;
  height: 1.1rem;
}

.datastream-task-link__loading-bar {
  height: 0.48rem;
}

.datastream-task-link__loading-bar--label {
  width: 8rem;
  max-width: 38%;
}

.datastream-task-link__loading-bar--name {
  width: 20rem;
  max-width: 68%;
}

.datastream-task-link__icon--source {
  color: #2196f3 !important;
}

.datastream-task-link__icon--derived {
  color: #6a1b9a !important;
}

.datastream-task-link__icon--aggregation {
  color: #6a1b9a !important;
}

.datastream-task-link__icon--rating-curve {
  color: #283593 !important;
}

.datastream-task-link__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.datastream-task-link__meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem 0.85rem;
}

.datastream-task-link__label {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: rgba(0, 0, 0, 0.42);
}

.datastream-task-link__name {
  color: rgba(0, 0, 0, 0.87);
  text-decoration: none;
}

.datastream-task-link__name:hover,
.datastream-task-link__tasks a:hover {
  text-decoration: underline;
}

.datastream-task-link__status {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.datastream-task-link__dot {
  display: inline-block;
  width: 0.44rem;
  height: 0.44rem;
  border-radius: 50%;
  flex: none;
}

.datastream-task-link__last-ran {
  white-space: nowrap;
  color: rgba(0, 0, 0, 0.42);
}

.datastream-task-link__tasks {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem 0.75rem;
}

.datastream-task-link__tasks a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 2px;
}

@keyframes datastream-task-skeleton {
  0% {
    background-position: 120% 0;
  }

  100% {
    background-position: -120% 0;
  }
}
</style>
