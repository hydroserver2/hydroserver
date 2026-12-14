<template>
  <v-input
    v-model="file"
    :id="id"
    :disabled="disabled"
    :validation-value="validationError"
    :rules="[(error: string) => error || true]"
    :error-messages="selectionError || fileError"
    validate-on="input"
    hide-details="auto"
  >
    <template #default="{ isDisabled, messagesId }">
      <div class="hs-file-picker" role="group" :aria-labelledby="labelId">
        <label
          :id="labelId"
          :for="inputId"
          class="hs-label"
          :class="{ 'required-label': required }"
        >
          {{ label }}
        </label>
        <div
          class="hs-file-picker__drop"
          :class="{
            'hs-file-picker__drop--active': dragDepth > 0 && !isDisabled.value,
          }"
          @dragenter.prevent="onDragEnter($event, isDisabled.value)"
          @dragover.prevent="onDragOver($event, isDisabled.value)"
          @dragleave.prevent="onDragLeave"
          @drop.prevent="onDrop($event, isDisabled.value)"
        >
          <input
            :id="inputId"
            ref="input"
            type="file"
            hidden
            :accept="accept"
            :disabled="isDisabled.value"
            :data-testid="inputTestId"
            @change="onInput"
          />
          <div class="hs-file-picker__actions">
            <v-btn
              :id="id"
              type="button"
              variant="outlined"
              color="primary"
              :disabled="isDisabled.value"
              :aria-describedby="
                [hintId, messagesId.value].filter(Boolean).join(' ')
              "
              @click="input?.click()"
            >
              Browse files
            </v-btn>
            <span class="hs-text-sm text-medium-emphasis"
              >or drag and drop a file here</span
            >
          </div>
          <div :id="hintId" class="hs-text-sm text-medium-emphasis">
            {{
              accept
                ? `Supported file types: ${fileTypes}.`
                : 'All file types are supported.'
            }}
          </div>
        </div>
        <div class="hs-file-picker__selection">
          <span role="status" class="hs-file-picker__filename hs-text-sm">
            <template v-if="file"
              >{{ file.name }} ({{ formatSize(file.size) }})</template
            >
            <template v-else>{{ currentFileHint }}</template>
          </span>
          <v-btn
            v-if="file"
            type="button"
            variant="text"
            size="small"
            :disabled="isDisabled.value"
            aria-label="Clear selected file"
            @click="clearFile"
          >
            Clear
          </v-btn>
        </div>
      </div>
    </template>
  </v-input>
</template>

<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

const props = withDefaults(
  defineProps<{
    label: string
    accept?: string
    fileTypes: string
    currentFileHint?: string
    required?: boolean
    disabled?: boolean
    inputTestId?: string
  }>(),
  { disabled: undefined }
)

const file = defineModel<File | null>({ required: true })
const id = useId()
const inputId = `${id}-file`
const labelId = `${id}-label`
const hintId = `${id}-hint`
const input = ref<HTMLInputElement>()
const dragDepth = ref(0)
const selectionError = ref('')
const fileError = computed(() => (file.value ? validateFile(file.value) : ''))

const validationError = computed(
  () =>
    fileError.value || (props.required && !file.value ? 'Choose a file.' : '')
)

watch(
  () => props.accept,
  () => {
    selectionError.value = ''
  }
)

function formatSize(bytes: number) {
  if (bytes < 1000) return `${bytes} B`
  if (bytes < 1_000_000) return `${Number((bytes / 1000).toFixed(1))} KB`
  return `${Number((bytes / 1_000_000).toFixed(1))} MB`
}

function validateFile(candidate: File) {
  const name = candidate.name.toLowerCase()
  const type = candidate.type.toLowerCase()
  const accepted = props.accept
    ?.toLowerCase()
    .split(',')
    .map((value) => value.trim())
  if (
    accepted &&
    !accepted.some((value) => {
      if (value.startsWith('.')) return name.endsWith(value)
      if (value.endsWith('/*')) return type.startsWith(value.slice(0, -1))
      return type === value
    })
  )
    return `Choose a supported file type (${props.fileTypes}).`
  return ''
}

function selectFile(files: FileList) {
  if (!files.length) return
  if (files.length > 1) {
    selectionError.value = 'Choose one file at a time.'
    return
  }

  const candidate = files[0]
  selectionError.value = validateFile(candidate)
  if (!selectionError.value) file.value = candidate
}

function onInput(event: Event) {
  const target = event.target as HTMLInputElement
  if (!target.disabled && target.files) selectFile(target.files)
  // Clearing the native input allows the same file to be picked again.
  target.value = ''
}

function onDragEnter(event: DragEvent, disabled: boolean) {
  if (!disabled && event.dataTransfer?.types.includes('Files'))
    dragDepth.value++
}

function onDragOver(event: DragEvent, disabled: boolean) {
  if (event.dataTransfer)
    event.dataTransfer.dropEffect =
      !disabled && dragDepth.value ? 'copy' : 'none'
}

function onDragLeave() {
  dragDepth.value = Math.max(0, dragDepth.value - 1)
}

function onDrop(event: DragEvent, disabled: boolean) {
  dragDepth.value = 0
  if (!disabled && event.dataTransfer?.files)
    selectFile(event.dataTransfer.files)
}

function clearFile() {
  selectionError.value = ''
  file.value = null
  document.getElementById(id)?.focus()
}
</script>

<style scoped>
.hs-file-picker {
  display: grid;
  gap: var(--hs-space-4);
  width: 100%;
  min-width: 0;
}

.hs-file-picker__drop {
  display: grid;
  justify-items: center;
  gap: var(--hs-space-8);
  padding: var(--hs-space-16);
  border: 2px dotted var(--hs-default);
  border-radius: var(--hs-radius-md);
  background: var(--hs-surface);
  text-align: center;
}

.hs-file-picker__drop--active {
  border-color: var(--hs-primary);
  background: var(--hs-surface-muted);
}

.hs-file-picker__actions,
.hs-file-picker__selection {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: var(--hs-space-8);
}

.hs-file-picker__selection {
  justify-content: flex-start;
}

.hs-file-picker__filename {
  min-width: 0;
  overflow-wrap: anywhere;
}

.hs-file-picker__filename:empty {
  display: none;
}
</style>
