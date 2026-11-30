<template>
  <header class="edit-ribbon bg-surface border-b" data-testid="edit-ribbon">
    <div class="edit-ribbon__head d-flex flex-wrap align-end">
      <v-tabs
        :model-value="activeGroup"
        aria-label="Operation groups"
        color="primary"
        density="compact"
        @update:model-value="pickGroup"
      >
        <v-tab
          v-for="group in groups"
          :key="group.id"
          :value="group.id"
          :data-testid="`ribbon-tab-${group.id}`"
          class="hs-text-sm"
          @click="collapsed = false"
        >
          {{ group.label }}
        </v-tab>
      </v-tabs>

      <v-spacer />

      <div
        v-if="qcDatastream"
        class="edit-ribbon__target d-flex align-center align-self-center"
        data-testid="ribbon-edit-target"
      >
        <v-chip
          size="x-small"
          color="primary"
          variant="flat"
          label
          class="hs-label flex-shrink-0"
        >
          {{ isReadOnly ? 'Viewing' : 'Editing' }}
        </v-chip>
        <span class="hs-title text-truncate" :title="qcDatastream.name">
          {{ qcDatastream.name }}
        </span>
        <span
          v-if="siteName"
          class="hs-text-sm text-medium-emphasis text-truncate"
        >
          · {{ siteName }}
        </span>
      </div>

      <v-btn-icon
        class="align-self-center"
        data-testid="ribbon-collapse-btn"
        :icon="collapsed ? mdiChevronDown : mdiChevronUp"
        :aria-label="collapsed ? 'Expand ribbon' : 'Collapse ribbon'"
        :title="collapsed ? 'Expand ribbon' : 'Collapse ribbon'"
        :aria-expanded="!collapsed"
        @click="collapsed = !collapsed"
      />
    </div>

    <div
      v-if="!collapsed"
      role="tabpanel"
      class="edit-ribbon__ops bg-background border-t"
      data-testid="ribbon-operations"
    >
      <div class="d-flex flex-wrap align-center edit-ribbon__buttons">
        <v-tooltip
          v-for="op in activeOperations"
          :key="op.id"
          :text="tooltipFor(op)"
          location="bottom"
        >
          <template #activator="{ props: tp }">
            <!-- Disabled buttons get no pointer events, so the span carries the tooltip. -->
            <span v-bind="tp" class="d-inline-flex">
              <v-btn
                :data-testid="`op-${op.id}`"
                :variant="selectedOperation === op.id ? 'tonal' : 'text'"
                :color="selectedOperation === op.id ? colorForOperation(op) : undefined"
                :disabled="isDisabled(op)"
                :aria-pressed="selectedOperation === op.id"
                class="edit-ribbon__op text-none"
                @click="selectOperation(op)"
              >
                <template #prepend>
                  <v-avatar
                    size="22"
                    :color="colorForOperation(op)"
                    variant="flat"
                  >
                    <v-icon :icon="op.icon" size="14" />
                  </v-avatar>
                </template>
                <span class="hs-text-sm">{{ op.title }}</span>
              </v-btn>
            </span>
          </template>
        </v-tooltip>
      </div>
    </div>

    <!-- Outside the collapsible row so a collapsed ribbon still says why. -->
    <div
      v-if="isReadOnly"
      class="edit-ribbon__locked d-flex align-center justify-end bg-background hs-text-sm text-medium-emphasis"
      :class="{ 'border-t': collapsed }"
      data-testid="edit-ribbon-read-only"
    >
      <v-icon :icon="mdiLockOutline" size="16" />
      <span>
        Viewing a committed session. Operations are unavailable until you
        return to the current session or start a new one.
      </span>
    </div>
  </header>
</template>

<script setup lang="ts">
import { mdiChevronDown, mdiChevronUp, mdiLockOutline } from '@mdi/js'
import { computed, ref, watch } from 'vue'
import { storeToRefs } from 'pinia'
import { useDataVisStore } from '@/store/dataVisualization'
import { useUIStore } from '@/store/userInterface'
import {
  operationsById,
  operationsByGroup,
  colorForOperation,
  type OperationGroup,
  type OperationMeta,
} from '@/components/EditData/operations'
import { usePersistedFlag } from '@/composables/useResizable'
import { useEditLock } from '@/composables/useEditLock'

const groups: { id: OperationGroup; label: string }[] = [
  { id: 'filter', label: 'Filter data' },
  { id: 'edit', label: 'Edit data' },
  { id: 'add', label: 'Add data' },
]

const { selectedData, qcDatastream } = storeToRefs(useDataVisStore())
const { selectedOperation } = storeToRefs(useUIStore())
const { editLock } = useEditLock()
const isReadOnly = computed(() => editLock.value === 'readOnly')

const collapsed = usePersistedFlag('qc:editorLayout:ribbonCollapsed', false)
const activeGroup = ref<OperationGroup>('filter')
const activeOperations = computed(() => operationsByGroup[activeGroup.value])

const siteName = computed(() => qcDatastream.value?.monitoringSite?.name)

// Opening an operation from anywhere shows its group.
watch(
  selectedOperation,
  (id) => {
    const op = id ? operationsById[id] : null
    if (op) activeGroup.value = op.group
  },
  { immediate: true }
)

function pickGroup(value: unknown) {
  activeGroup.value = value as OperationGroup
  collapsed.value = false
}

const needsSelection = (op: OperationMeta) =>
  op.requiresSelection && !selectedData.value?.length

const isDisabled = (op: OperationMeta) => isReadOnly.value || needsSelection(op)

const tooltipFor = (op: OperationMeta) =>
  needsSelection(op)
    ? `${op.description}. Select points on the plot to continue.`
    : op.description

function selectOperation(op: OperationMeta) {
  if (isDisabled(op)) return
  selectedOperation.value = selectedOperation.value === op.id ? null : op.id
}
</script>

<style scoped>
.edit-ribbon__head {
  gap: var(--hs-space-12);
  padding: 0 var(--hs-space-8) 0 var(--hs-space-12);
}

.edit-ribbon__target {
  gap: var(--hs-space-6);
  min-width: 0;
  max-width: 100%;
}

.edit-ribbon__ops {
  padding: var(--hs-space-4) var(--hs-space-8);
}

.edit-ribbon__buttons {
  gap: var(--hs-space-2);
}

.edit-ribbon__op :deep(.v-btn__prepend) {
  margin-inline-end: var(--hs-space-6);
}

/* The tint shows the operation color; the label keeps the body text color,
   since light colors like warning are unreadable as text. */
.edit-ribbon__op.v-btn--variant-tonal :deep(.v-btn__content) {
  color: rgb(var(--v-theme-on-surface));
}

/* Vuetify's disabled button fade leaves these labels unreadable. An
   unavailable operation stays legible, like the old operations list. */
.edit-ribbon__op.v-btn--disabled {
  opacity: var(--v-medium-emphasis-opacity);
}

.edit-ribbon__locked {
  gap: var(--hs-space-6);
  padding: var(--hs-space-4) var(--hs-space-8);
}
</style>
