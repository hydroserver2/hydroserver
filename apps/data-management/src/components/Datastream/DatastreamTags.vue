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

    <TagForm
      v-if="formOpen && !editingKey"
      class="datastream-tags__form--add"
      tag-owner="datastream"
      :tags="datastream.tags"
      :suggestions="suggestions"
      :saving="saving"
      data-testid="datastream-tag-form"
      @cancel="formOpen = false"
      @save="save"
    />

    <HsEmptyState v-if="!entries.length && !formOpen" title="No tags yet" compact />

    <dl v-else class="datastream-tags__items">
      <div
        v-for="[tagKey, tagValue] in entries"
        :key="tagKey"
        class="datastream-tags__item"
        :data-testid="`datastream-tag-${tagKey}`"
      >
        <TagForm
          v-if="formOpen && editingKey === tagKey"
          class="datastream-tags__form--inline"
          tag-owner="datastream"
          submit-label="Update tag"
          :original-key="tagKey"
          :original-value="tagValue"
          :tags="datastream.tags"
          :suggestions="suggestions"
          :saving="saving"
          data-testid="datastream-tag-form"
          @cancel="formOpen = false"
          @save="save"
        />

        <template v-else>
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
              :disabled="saving || formOpen"
              @click="openForm(tagKey)"
            />
            <v-btn-icon
              :icon="mdiTrashCanOutline"
              size="small"
              class="hs-table-icon-action hs-table-icon-action--danger"
              :aria-label="`Delete tag ${tagKey}`"
              :disabled="saving || formOpen"
              @click="deletingKey = tagKey"
            />
          </div>
        </template>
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
import TagForm from '@/components/Forms/TagForm.vue'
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

const formOpen = ref(false)
const editingKey = ref('')
const deletingKey = ref('')
const saving = ref(false)
const suggestions = ref<Record<string, string[]>>({})

function openForm(tagKey = '') {
  editingKey.value = tagKey
  formOpen.value = true
  void loadSuggestions()
}

// Suggestions are a convenience: typing a new key or value still works without them.
async function loadSuggestions() {
  const response = await hs.datastreams
    .getTagKeys({ workspaceId: props.datastream.workspaceId })
    .catch(() => null)
  if (response?.ok) suggestions.value = response.data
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

async function save(tagKey: string, tagValue: string) {
  if (saving.value) return
  const originalKey = editingKey.value
  const { id, tags } = props.datastream
  // The merge patch turns the omitted original key into a deletion.
  const saved = await persist(() =>
    originalKey && tagKey !== originalKey
      ? hs.datastreams.update(
          { id, tags: { [tagKey]: tagValue } },
          { id, tags: { [originalKey]: tags[originalKey] } }
        )
      : hs.datastreams.setTag(id, tagKey, tagValue)
  )
  if (saved) formOpen.value = false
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

.datastream-tags__form--add {
  margin-bottom: var(--hs-space-12);
}

.datastream-tags__form--inline {
  flex: 1;
  min-width: 0;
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
