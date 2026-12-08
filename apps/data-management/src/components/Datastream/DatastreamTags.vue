<template>
  <div class="datastream-tags">
    <div class="datastream-tags__head">
      <span class="hs-text-sm text-medium-emphasis">
        {{ entries.length }} {{ entries.length === 1 ? 'tag' : 'tags' }}
      </span>
      <div v-if="canEdit" class="hs-table-actions">
        <v-btn-page-action :disabled="saving || formOpen" @click="openForm()">
          Add tag
        </v-btn-page-action>
      </div>
    </div>

    <v-form
      v-if="formOpen"
      ref="form"
      class="datastream-tags__form"
      validate-on="submit"
      :disabled="saving"
      @submit.prevent="save"
    >
      <div class="datastream-tags__fields">
        <v-combobox
          v-model="key"
          label="Key"
          class="required-label"
          :items="Object.keys(suggestions)"
          :readonly="!!editingKey"
          :rules="keyRules"
          :autofocus="!editingKey"
          density="comfortable"
          hide-details="auto"
        />
        <v-combobox
          v-model="value"
          label="Value"
          class="required-label"
          :items="suggestions[key?.trim() ?? ''] ?? []"
          :rules="valueRules"
          :autofocus="!!editingKey"
          density="comfortable"
          hide-details="auto"
        />
      </div>
      <div class="datastream-tags__form-actions">
        <v-btn-cancel :disabled="saving" @click="formOpen = false">
          Cancel
        </v-btn-cancel>
        <v-btn-dialog-action type="submit" :loading="saving">
          {{ editingKey ? 'Update tag' : 'Save tag' }}
        </v-btn-dialog-action>
      </div>
    </v-form>

    <HsEmptyState v-if="!entries.length && !formOpen" title="No tags yet" compact />

    <dl v-else class="datastream-tags__items">
      <div
        v-for="[tagKey, tagValue] in entries"
        :key="tagKey"
        class="datastream-tags__item"
        :data-testid="`datastream-tag-${tagKey}`"
      >
        <div class="datastream-tags__text">
          <dt class="datastream-tags__key hs-font-data hs-text-2xs">
            {{ tagKey }}
          </dt>
          <dd class="datastream-tags__value hs-text-sm">
            <a
              v-if="webUrl(tagValue)"
              class="text-primary"
              :href="tagValue"
              target="_blank"
              rel="noopener noreferrer"
            >
              {{ tagValue }}
            </a>
            <template v-else>{{ tagValue }}</template>
          </dd>
        </div>
        <div v-if="canEdit" class="d-flex flex-shrink-0 ga-1">
          <v-btn-icon
            :icon="mdiPencil"
            size="small"
            class="hs-table-icon-action"
            :aria-label="`Edit tag ${tagKey}`"
            :disabled="saving"
            @click="openForm(tagKey)"
          />
          <v-btn-icon
            :icon="mdiTrashCanOutline"
            size="small"
            class="hs-table-icon-action hs-table-icon-action--danger"
            :aria-label="`Delete tag ${tagKey}`"
            :disabled="saving"
            @click="deletingKey = tagKey"
          />
        </div>
      </div>
    </dl>

    <v-dialog
      :model-value="!!deletingKey"
      :persistent="saving"
      max-width="28rem"
      @update:model-value="deletingKey = ''"
    >
      <v-card title="Delete tag?">
        <v-card-text>
          Delete <strong>{{ deletingKey }}</strong> from this datastream?
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn-cancel :disabled="saving" @click="deletingKey = ''">
            Cancel
          </v-btn-cancel>
          <v-btn-destructive :loading="saving" @click="remove">
            Delete
          </v-btn-destructive>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import hs, { type ApiResponse, type Datastream } from '@hydroserver/client'
import { HsEmptyState } from '@hydroserver/design-system/vue'
import { mdiPencil, mdiTrashCanOutline } from '@mdi/js'
import type { VForm } from 'vuetify/components'
import { webUrl } from '@/utils/linkedResources'
import { Snackbar } from '@/utils/notifications'

const props = defineProps<{ datastream: Datastream; canEdit: boolean }>()
const emit = defineEmits<{ updated: [datastream: Datastream] }>()

const entries = computed(() =>
  Object.entries(props.datastream.tags ?? {})
    .map(([key, value]) => [key, String(value ?? '')] as const)
    .sort(([a], [b]) =>
      a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })
    )
)

const form = ref<VForm>()
const formOpen = ref(false)
const editingKey = ref('')
const deletingKey = ref('')
const key = ref<string | null>('')
const value = ref<string | null>('')
const saving = ref(false)
const suggestions = ref<Record<string, string[]>>({})
let suggestionsLoaded = false

const keyRules = [
  (input: string | null) => !!input?.trim() || 'Enter a key.',
  (input: string | null) =>
    !!editingKey.value ||
    !Object.hasOwn(props.datastream.tags ?? {}, input?.trim() ?? '') ||
    'This datastream already has that key.',
]
const valueRules = [
  (input: string | null) => !!input?.trim() || 'Enter a value.',
]

function openForm(tagKey = '') {
  editingKey.value = tagKey
  key.value = tagKey
  value.value = tagKey ? String(props.datastream.tags[tagKey] ?? '') : ''
  formOpen.value = true
  if (!suggestionsLoaded) void loadSuggestions()
}

// Suggestions are a convenience: typing a new key or value still works without them.
async function loadSuggestions() {
  suggestionsLoaded = true
  const response = await hs.datastreams
    .getTagKeys({ workspaceId: props.datastream.workspaceId })
    .catch(() => null)
  if (response?.ok) suggestions.value = response.data
  else suggestionsLoaded = false
}

async function persist(request: () => Promise<ApiResponse<Datastream>>) {
  saving.value = true
  try {
    const response = await request()
    if (!response.ok) throw new Error(response.message)
    emit('updated', response.data)
    return true
  } catch (error) {
    Snackbar.error(
      (error instanceof Error && error.message) || 'Unable to save tags.'
    )
    return false
  } finally {
    saving.value = false
  }
}

async function save() {
  if (saving.value || !(await form.value?.validate())?.valid) return
  const tagKey = editingKey.value || key.value!.trim()
  const tagValue = value.value!.trim()
  const { id } = props.datastream
  if (await persist(() => hs.datastreams.setTag(id, tagKey, tagValue)))
    formOpen.value = false
}

async function remove() {
  const tagKey = deletingKey.value
  if (saving.value || !tagKey) return
  const { id } = props.datastream
  if (await persist(() => hs.datastreams.deleteTag(id, tagKey))) {
    deletingKey.value = ''
    if (editingKey.value === tagKey) formOpen.value = false
  }
}
</script>

<style scoped>
.datastream-tags__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: var(--hs-space-32);
  margin-bottom: var(--hs-space-8);
}

.datastream-tags__form {
  margin-bottom: var(--hs-space-12);
  padding: var(--hs-space-16) var(--hs-space-12) var(--hs-space-12);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-md);
}

.datastream-tags__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: var(--hs-space-12);
}

.datastream-tags__form-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--hs-space-8);
  margin-top: var(--hs-space-12);
}

.datastream-tags__items {
  margin: 0;
}

.datastream-tags__item {
  display: flex;
  align-items: center;
  gap: var(--hs-space-12);
  padding: var(--hs-space-10) 0;
}

.datastream-tags__item + .datastream-tags__item {
  border-top: 1px solid var(--hs-border);
}

.datastream-tags__text {
  flex: 1;
  min-width: 0;
}

.datastream-tags__key {
  display: inline-block;
  max-width: 100%;
  padding: 0 var(--hs-space-6);
  border-radius: var(--hs-radius-sm);
  background: var(--hs-surface-muted);
  color: var(--hs-primary);
  overflow-wrap: anywhere;
}

.datastream-tags__value {
  margin: var(--hs-space-4) 0 0;
  overflow-wrap: anywhere;
}
</style>
