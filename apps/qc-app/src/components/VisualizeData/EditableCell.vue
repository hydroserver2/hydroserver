<template>
  <div
    class="editable-cell hs-font-data d-flex align-center w-100 ga-1"
    :class="{
      'editable-cell--edited': edited,
      'justify-end': align === 'end',
    }"
  >
    <div
      v-if="isEditing"
      class="editable-cell__edit d-inline-flex align-center w-100"
      @mousedown.stop
    >
      <input
        ref="inputEl"
        class="editable-cell__input flex-fill"
        :type="inputType"
        :value="draft"
        :step="inputType === 'number' ? 'any' : undefined"
        :style="{ textAlign: align }"
        @input="(e) => (draft = (e.target as HTMLInputElement).value)"
        @keydown.enter.prevent="commit"
        @keydown.escape.prevent="cancel"
      />
      <button
        type="button"
        class="editable-cell__btn editable-cell__btn--confirm d-inline-flex align-center justify-center cursor-pointer flex-grow-0 flex-shrink-0"
        title="Confirm (Enter)"
        aria-label="Confirm edit"
        @mousedown.prevent
        @click="commit"
      >
        <v-icon :icon="mdiCheck" size="16" />
      </button>
      <button
        type="button"
        class="editable-cell__btn editable-cell__btn--cancel d-inline-flex align-center justify-center cursor-pointer flex-grow-0 flex-shrink-0"
        title="Cancel (Esc)"
        aria-label="Cancel edit"
        @mousedown.prevent
        @click="cancel"
      >
        <v-icon :icon="mdiClose" size="16" />
      </button>
    </div>
    <span
      v-else-if="readonly"
      class="editable-cell__display editable-cell__display--readonly d-inline-flex align-center"
    >
      {{ display }}
    </span>
    <template v-else>
      <button
        type="button"
        class="editable-cell__display d-inline-flex align-center cursor-text"
        :title="edited ? `Was: ${originalDisplay}. Click to edit again.` : 'Click to edit'"
        @click="startEditing"
      >
        <span
          v-if="edited"
          class="editable-cell__original hs-text-2xs text-decoration-line-through opacity-60"
        >
          {{ originalDisplay }}
        </span>
        <span class="editable-cell__current font-weight-medium">
          {{ edited ? editedDisplay : display }}
        </span>
      </button>
      <button
        v-if="edited"
        type="button"
        class="editable-cell__btn editable-cell__btn--revert d-inline-flex align-center justify-center cursor-pointer flex-grow-0 flex-shrink-0"
        title="Revert staged edit"
        aria-label="Revert staged edit"
        @click.stop="$emit('clear')"
      >
        <v-icon :icon="mdiUndoVariant" size="14" />
      </button>
    </template>
  </div>
</template>

<script setup lang="ts">
import { mdiCheck, mdiClose, mdiUndoVariant } from '@mdi/js'
import { nextTick, ref, watch } from 'vue'

const props = defineProps<{
  value: string
  display: string
  edited: boolean
  originalDisplay: string
  editedDisplay: string
  inputType: 'number' | 'datetime-local'
  align?: 'start' | 'end'
  /** Show the value without offering to edit it. */
  readonly?: boolean
}>()

const emit = defineEmits<{
  (e: 'save', raw: string): void
  (e: 'clear'): void
}>()

const isEditing = ref(false)
const draft = ref('')
const inputEl = ref<HTMLInputElement | null>(null)

async function startEditing() {
  draft.value = props.value
  isEditing.value = true
  await nextTick()
  inputEl.value?.focus()
  inputEl.value?.select?.()
}

function commit() {
  if (!isEditing.value) return
  isEditing.value = false
  if (draft.value !== props.value) emit('save', draft.value)
}

function cancel() {
  isEditing.value = false
}

watch(
  () => props.readonly,
  (readonly) => {
    if (readonly) cancel()
  }
)
</script>

<style scoped>
.editable-cell {
  min-height: 28px;
}

.editable-cell__display {
  gap: var(--hs-space-6);
  border: 1px dashed transparent;
  border-radius: var(--hs-radius-sm);
  padding: var(--hs-space-2) var(--hs-space-6);
  font: inherit;
  color: inherit;
  max-width: 100%;
  background: transparent;
}

.editable-cell__display:not(.editable-cell__display--readonly):hover {
  border-color: rgba(var(--v-theme-primary), 0.45);
  background-color: rgba(var(--v-theme-primary), 0.06);
}


.editable-cell__edit {
  gap: var(--hs-space-2);
}

.editable-cell__input {
  min-width: 0;
  padding: var(--hs-space-4) var(--hs-space-6);
  border: 1px solid rgb(var(--v-theme-primary));
  border-radius: var(--hs-radius-sm);
  outline: none;
  background-color: rgb(var(--v-theme-surface));
  font: inherit;
}

.editable-cell__input:focus {
  box-shadow: 0 0 0 2px rgba(var(--v-theme-primary), 0.25);
}

.editable-cell__btn {
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid transparent;
  border-radius: var(--hs-radius-sm);
  background: transparent;
  color: inherit;
  transition: background-color 120ms ease, border-color 120ms ease, color 120ms ease;
}

.editable-cell__btn:hover {
  background-color: rgba(var(--v-theme-on-surface), 0.06);
}

.editable-cell__btn--confirm {
  color: rgb(var(--v-theme-success, 76 175 80));
  border-color: rgba(var(--v-theme-success, 76 175 80), 0.4);
}

.editable-cell__btn--confirm:hover {
  background-color: rgba(var(--v-theme-success, 76 175 80), 0.12);
  border-color: rgb(var(--v-theme-success, 76 175 80));
}

.editable-cell__btn--cancel {
  color: rgb(var(--v-theme-error));
  border-color: rgba(var(--v-theme-error), 0.4);
}

.editable-cell__btn--cancel:hover {
  background-color: rgba(var(--v-theme-error), 0.12);
  border-color: rgb(var(--v-theme-error));
}

.editable-cell__btn--revert {
  color: rgb(var(--v-theme-warning));
  opacity: 0.85;
}

.editable-cell__btn--revert:hover {
  background-color: rgba(var(--v-theme-warning), 0.15);
  opacity: 1;
}
</style>
