<template>
  <div class="datastream-resources">
    <div class="datastream-resources__head">
      <span class="hs-text-sm text-medium-emphasis">
        <template v-if="resources">
          {{ resources.length }}
          {{ resources.length === 1 ? 'resource' : 'resources' }}
        </template>
      </span>
      <div class="hs-table-actions">
        <v-btn
          v-if="rows.length"
          variant="text"
          size="small"
          :aria-pressed="showDetails"
          @click="showDetails = !showDetails"
        >
          {{ showDetails ? 'Display less' : 'Display more' }}
        </v-btn>
        <v-btn-page-action
          v-if="canEdit"
          ref="addButton"
          :disabled="saving"
          @click="openEditor($event)"
        >
          Add resource
        </v-btn-page-action>
      </div>
    </div>

    <v-progress-linear
      v-if="loading && !resources"
      indeterminate
      aria-label="Loading linked resources"
    />
    <v-alert v-if="loadError" type="error" variant="tonal">
      Unable to load linked resources.
      <template #append>
        <v-btn variant="text" @click="load">Retry</v-btn>
      </template>
    </v-alert>
    <HsEmptyState
      v-else-if="resources && !resources.length"
      title="No linked resources yet"
      compact
    />

    <ul v-if="rows.length" class="datastream-resources__list">
      <li v-for="view in rows" :key="view.resource.id">
        <LinkedResourceRow
          class="datastream-resources__row"
          :view="view"
          :can-edit="canEdit"
          :show-details="showDetails"
          :busy="saving"
          :downloading-id="downloadingId"
          @preview="previewing = view.resource"
          @download="download(view.resource)"
          @edit="openEditor($event, view)"
          @delete="openDelete(view.resource)"
        />
      </li>
    </ul>

    <v-dialog
      v-model="editorOpen"
      :aria-labelledby="editorTitleId"
      :persistent="saving"
      max-width="36rem"
      scrollable
      @after-leave="restoreEditorFocus"
    >
      <SiteLinkedResourceForm
        :key="editorSession"
        :title-id="editorTitleId"
        :resource="editing?.resource"
        :is-file="editing?.isFile ?? false"
        :filename="editing?.filename ?? ''"
        :file-upload-enabled="fileUploadEnabled"
        :resource-types="resourceTypes"
        :loading-types="loadingTypes"
        :type-load-error="typeLoadError"
        :saving="saving"
        :save-error="saveError"
        @retry-types="loadTypes"
        @close="editorOpen = false"
        @save="save"
      />
    </v-dialog>

    <v-dialog v-model="deleteOpen" :persistent="saving" max-width="28rem">
      <v-card v-if="deleting" title="Delete linked resource?">
        <v-card-text>
          Delete <strong>{{ deleting.name }}</strong> from this datastream?
          <v-alert v-if="saveError" type="error" variant="tonal" class="mt-3">
            {{ saveError }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn-cancel :disabled="saving" @click="deleteOpen = false">
            Cancel
          </v-btn-cancel>
          <v-btn-destructive :loading="saving" @click="remove">
            Delete
          </v-btn-destructive>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <v-dialog
      :model-value="!!previewing"
      width="60rem"
      @update:model-value="previewing = null"
    >
      <v-card v-if="previewing">
        <v-img :src="previewing.link" :alt="previewing.name" max-height="70vh" />
        <v-card-actions>
          <span class="hs-text-sm text-medium-emphasis px-2">
            {{ previewing.name }}
          </span>
          <v-spacer />
          <v-btn variant="text" @click="previewing = null">Close</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import hs, { type LinkedResource } from '@hydroserver/client'
import { HsEmptyState } from '@hydroserver/design-system/vue'
import LinkedResourceRow from '@/components/Site/LinkedResourceRow.vue'
import SiteLinkedResourceForm from '@/components/Site/SiteLinkedResourceForm.vue'
import { settings } from '@/config/settings'
import { downloadBlob } from '@/utils/download'
import {
  linkedResourceTooLargeMessage,
  linkedResourceView,
  urlFilename,
  webUrl,
  type LinkedResourceView,
} from '@/utils/linkedResources'
import { Snackbar } from '@/utils/notifications'

// Mounted once per datastream, when its tab is first opened.
const props = defineProps<{ datastreamId: string; canEdit: boolean }>()
const emit = defineEmits<{ changed: [resources: LinkedResource[]] }>()

const fileUploadEnabled = settings.extensionsConfiguration.fileUploadEnabled
const resources = ref<LinkedResource[] | null>(null)
const loading = ref(false)
const loadError = ref(false)
const showDetails = ref(false)
const previewing = ref<LinkedResource | null>(null)
const downloadingId = ref<string | null>(null)

const rows = computed(() =>
  (resources.value ?? []).map((resource) =>
    linkedResourceView(resource, [`datastreams/${props.datastreamId}`])
  )
)

async function load() {
  loading.value = true
  loadError.value = false
  try {
    const response = await hs.datastreams.getLinkedResources(props.datastreamId)
    if (!response.ok) throw new Error(response.message)
    resources.value = response.data as LinkedResource[]
    emit('changed', resources.value)
  } catch {
    loadError.value = true
  } finally {
    loading.value = false
  }
}
void load()

const resourceTypes = ref<string[] | null>(null)
const loadingTypes = ref(false)
const typeLoadError = ref('')

async function loadTypes() {
  loadingTypes.value = true
  typeLoadError.value = ''
  try {
    const response = await hs.linkedResourceTypes.list({ fetch_all: true })
    if (!response.ok) throw new Error(response.message)
    resourceTypes.value = response.data.map(({ name }) => name)
  } catch {
    typeLoadError.value = 'Unable to load resource types.'
  } finally {
    loadingTypes.value = false
  }
}

const saving = ref(false)
const saveError = ref('')
const editorOpen = ref(false)
const editorSession = ref(0)
const editorTitleId = useId()
const editing = ref<LinkedResourceView>()
const deleteOpen = ref(false)
const deleting = ref<LinkedResource>()
const addButton = ref<{ $el: HTMLElement }>()
let editorTrigger: HTMLElement | undefined

function openEditor(event: MouseEvent, view?: LinkedResourceView) {
  if (saving.value) return
  editorTrigger =
    event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined
  editing.value = view
  saveError.value = ''
  editorSession.value++
  editorOpen.value = true
  if (resourceTypes.value === null && !loadingTypes.value) void loadTypes()
}

function restoreEditorFocus() {
  if (editorOpen.value) return
  const trigger = editorTrigger?.isConnected
    ? editorTrigger
    : addButton.value?.$el
  trigger?.focus()
}

async function save(data: FormData) {
  if (saving.value) return
  saving.value = true
  saveError.value = ''
  const resource = editing.value?.resource
  try {
    const response = resource
      ? await hs.datastreams.updateLinkedResource(
          props.datastreamId,
          resource.id,
          data
        )
      : await hs.datastreams.createLinkedResource(props.datastreamId, data)
    if (!response.ok) {
      saveError.value =
        response.status === 409
          ? 'A linked resource with this name already exists on the datastream.'
          : response.status === 413
            ? linkedResourceTooLargeMessage(data, resource?.type)
            : response.message || 'Unable to save linked resource.'
      return
    }
    editorOpen.value = false
    Snackbar.success(
      resource ? 'Linked resource updated.' : 'Linked resource added.'
    )
    void load()
  } catch (error) {
    saveError.value =
      error instanceof Error ? error.message : 'Unable to save linked resource.'
  } finally {
    saving.value = false
  }
}

function openDelete(resource: LinkedResource) {
  deleting.value = resource
  saveError.value = ''
  deleteOpen.value = true
}

async function remove() {
  const resource = deleting.value
  if (saving.value || !resource) return
  saving.value = true
  saveError.value = ''
  try {
    const response = await hs.datastreams.deleteLinkedResource(
      props.datastreamId,
      resource.id
    )
    if (!response.ok)
      throw new Error(response.message || 'Unable to delete linked resource.')
    deleteOpen.value = false
    Snackbar.success('Linked resource deleted.')
    void load()
  } catch (error) {
    saveError.value =
      error instanceof Error
        ? error.message
        : 'Unable to delete linked resource.'
  } finally {
    saving.value = false
  }
}

async function download(resource: LinkedResource) {
  if (downloadingId.value !== null) return
  downloadingId.value = resource.id
  try {
    // File storage can issue expiring URLs. Read the current URL at download time.
    const response = await hs.datastreams.getLinkedResource(
      props.datastreamId,
      resource.id
    )
    const url = response.ok ? webUrl(response.data.link) : null
    if (!url) throw new Error('File URL is unavailable.')
    const fileResponse = await fetch(url)
    if (!fileResponse.ok) throw new Error('File download failed.')
    downloadBlob(await fileResponse.blob(), urlFilename(url) || resource.name)
  } catch {
    Snackbar.error(`Unable to download ${resource.name}.`)
  } finally {
    downloadingId.value = null
  }
}
</script>

<style scoped>
.datastream-resources__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  min-height: var(--hs-space-32);
  margin-bottom: var(--hs-space-8);
}

.datastream-resources__list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.datastream-resources__list li + li .datastream-resources__row {
  border-block-start: 1px solid var(--hs-border);
}

/* The panel's padding is the only space below the list. */
.datastream-resources__list li:last-child .datastream-resources__row,
.datastream-resources__list li:last-child :deep(.resource-details) {
  padding-block-end: 0;
}
</style>
