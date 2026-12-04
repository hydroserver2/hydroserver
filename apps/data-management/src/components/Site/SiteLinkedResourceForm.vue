<template>
  <v-form validate-on="blur" :disabled="saving" @submit.prevent="submit">
    <v-card>
      <v-toolbar flat color="primary" class="flex-shrink-0">
        <v-card-title :id="titleId" class="hs-subheading">
          {{ resource ? 'Edit linked resource' : 'Add linked resource' }}
        </v-card-title>
      </v-toolbar>
      <v-divider />

      <v-card-text>
        <v-text-field
          v-model="name"
          label="Name"
          class="required-label"
          aria-required="true"
          :maxlength="255"
          :rules="nameRules"
          autofocus
        />

        <v-alert v-if="typeLoadError" type="error" variant="tonal" class="mb-4">
          {{ typeLoadError }}
          <template #append>
            <v-btn
              variant="text"
              :disabled="saving"
              @click="emit('retryTypes')"
            >
              Retry
            </v-btn>
          </template>
        </v-alert>

        <v-row dense>
          <v-col cols="12" :sm="showSourcePicker ? 6 : 12">
            <v-select
              v-model="type"
              label="Resource type"
              class="required-label"
              aria-required="true"
              :items="typeOptions"
              :loading="loadingTypes"
              :disabled="loadingTypes"
              :rules="typeRules"
              :no-data-text="typeEmptyMessage"
            />
          </v-col>
          <v-col v-if="showSourcePicker" cols="12" sm="6">
            <v-select
              v-model="source"
              label="Source"
              class="required-label"
              aria-required="true"
              :items="sourceOptions"
              :rules="rules.required"
            />
          </v-col>
        </v-row>
        <v-text-field
          v-if="source === 'link'"
          v-model="link"
          label="External URL"
          class="required-label"
          aria-required="true"
          type="url"
          autocomplete="url"
          :maxlength="2000"
          :rules="urlRules"
        />
        <v-file-input
          v-else-if="fileUploadEnabled"
          v-model="file"
          :label="resource ? 'Replace file (optional)' : 'File'"
          :class="{ 'required-label': !resource }"
          :aria-required="!resource"
          :accept="type === 'Photo' ? 'image/*' : undefined"
          :hint="currentFileHint"
          :persistent-hint="!!currentFileHint"
          :rules="fileRules"
          prepend-icon=""
          :prepend-inner-icon="mdiPaperclip"
          variant="outlined"
          show-size
        />
        <v-list-item
          v-else
          title="Current file"
          :subtitle="filename || resource?.name"
          class="px-0 mb-3"
        />

        <v-textarea
          v-model="description"
          label="Description"
          rows="2"
          auto-grow
          :max-rows="5"
          hide-details="auto"
          class="mt-2"
        />

        <div v-if="saveError" ref="errorMessage" tabindex="-1" class="mt-4">
          <v-alert type="error" variant="tonal">
            {{ saveError }}
          </v-alert>
        </div>
      </v-card-text>

      <v-divider />
      <v-card-actions class="flex-shrink-0">
        <v-spacer />
        <v-btn-cancel :disabled="saving" @click="emit('close')">
          Cancel
        </v-btn-cancel>
        <v-btn-dialog-action
          type="submit"
          :loading="saving"
          :disabled="saving || (!resource && loadingTypes)"
        >
          {{ resource ? 'Update' : 'Save' }}
        </v-btn-dialog-action>
      </v-card-actions>
    </v-card>
  </v-form>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { LinkedResource } from '@hydroserver/client'
import { mdiPaperclip } from '@mdi/js'
import type { SubmitEventPromise } from 'vuetify'
import { rules } from '@/utils/rules'

const props = defineProps<{
  titleId: string
  resource?: LinkedResource
  isFile: boolean
  filename: string
  fileUploadEnabled: boolean
  resourceTypes: string[] | null
  loadingTypes: boolean
  typeLoadError: string
  saving: boolean
  saveError: string
}>()
const emit = defineEmits<{
  close: []
  retryTypes: []
  save: [data: FormData]
}>()

const sourceOptions = [
  { title: 'External link', value: 'link' },
  { title: 'Upload a file', value: 'file' },
]
const resource = props.resource
const originalName = resource?.name.trim() ?? ''
const originalDescription = resource?.description?.trim() ?? ''
const originalLink = props.isFile ? '' : (resource?.link ?? '')

const name = ref(resource?.name ?? '')
const description = ref(resource?.description ?? '')
const type = ref(resource?.type ?? '')
const source = ref<'link' | 'file'>(props.isFile ? 'file' : 'link')
const link = ref(originalLink)
const file = ref<File | null>(null)
const errorMessage = ref<HTMLElement>()

const showSourcePicker = computed(() => !resource && props.fileUploadEnabled)
const typeOptions = computed(() => [
  ...new Set([
    ...(props.resourceTypes ?? []),
    ...(resource ? [resource.type] : []),
  ]),
])
const typeEmptyMessage = computed(
  () => props.typeLoadError || 'No resource types are configured.'
)
const currentFileHint = computed(() =>
  resource && !file.value
    ? `Current file: ${props.filename || resource.name}`
    : undefined
)

const [required] = rules.required
const nameRules = [
  (value: string | null) => required(value?.trim() ?? ''),
  ...rules.maxLength(255),
]
const typeRules = [
  (value: string | null) =>
    value
      ? typeOptions.value.includes(value) || 'Select a resource type.'
      : typeOptions.value.length === 0
        ? typeEmptyMessage.value
        : 'Select a resource type.',
  ...rules.maxLength(200),
]
const urlRules = [
  (value: string | null) => required(value?.trim() ?? ''),
  ...rules.maxLength(2000),
  (value: string | null) => {
    const url = value?.trim() ?? ''
    if (resource && url === originalLink) return true
    if (/^https?:\/\//i.test(url) && URL.canParse(url)) return true
    return 'Enter a valid URL starting with http:// or https://.'
  },
]
const fileRules = [
  (value: File | null) => !!resource || !!value || 'Choose a file to upload.',
]

watch(
  () => props.resourceTypes,
  (types) => {
    if (!resource && !type.value && types?.length === 1) type.value = types[0]
  },
  { immediate: true }
)
watch(
  () => props.saveError,
  (error) => {
    if (error) errorMessage.value?.focus()
  },
  { flush: 'post' }
)

async function submit(event: SubmitEventPromise) {
  if (props.saving) return
  const { valid, errors } = await event
  if (!valid) {
    if (errors[0]) document.getElementById(String(errors[0].id))?.focus()
    return
  }
  if (props.saving) return

  const data = new FormData()
  const nextName = name.value.trim()
  const nextDescription = description.value.trim()
  const nextLink = link.value.trim()
  if (!resource || nextName !== originalName) data.set('name', nextName)
  if (!resource || type.value !== resource.type) data.set('type', type.value)
  if (!resource || nextDescription !== originalDescription)
    data.set('description', nextDescription)
  if (source.value === 'link' && (!resource || nextLink !== originalLink))
    data.set('link', nextLink)
  if (source.value === 'file' && props.fileUploadEnabled && file.value)
    data.set('file', file.value)

  if (resource && [...data.keys()].length === 0) emit('close')
  else emit('save', data)
}
</script>
