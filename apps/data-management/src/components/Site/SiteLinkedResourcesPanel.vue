<template>
  <section
    class="linked-resources-panel"
    aria-labelledby="site-linked-resources-heading"
    @dragover.prevent
    @drop.prevent="uploadDroppedPhotos"
  >
    <SiteTableHeader
      heading-id="site-linked-resources-heading"
      title="Linked resources"
      :count="total"
    >
      <template #actions>
        <div v-if="canEdit || rows.length" class="hs-table-actions ms-auto">
          <v-btn
            v-if="rows.length"
            size="small"
            variant="text"
            :aria-expanded="showDetails"
            :aria-controls="listId"
            @click="showDetails = !showDetails"
          >
            {{ showDetails ? 'View less' : 'View more' }}
          </v-btn>
          <v-btn-page-action
            v-if="canEdit"
            :disabled="busy || !!error"
            @click="openEditor()"
          >
            Add resource
          </v-btn-page-action>
        </div>
      </template>
      <template #search>
        <HsQuerySearchInput
          v-model="search"
          :qualifiers="searchQualifiers"
          placeholder="Search linked resources…"
          aria-label="Search linked resources"
        />
      </template>
      <template #filters>
        <HsTableFilterMenu
          v-for="filter in filterDefinitions"
          :key="filter.key"
          :title="`Filter by ${filter.label}`"
          :label="filter.label"
          :section-label="filter.sectionLabel"
          :searchable="filter.key === 'type'"
          :options="filter.options"
          :selected="selectedFilters[filter.key]"
          case-insensitive
          @toggle="toggleFilter(filter.key, $event)"
        >
          <template #activator="{ props: menuProps }">
            <v-btn
              v-bind="menuProps"
              variant="text"
              size="small"
              :append-icon="mdiChevronDown"
              :aria-label="`Filter by ${filter.label.toLowerCase()}`"
              class="site-table-header__filter-button"
              :class="{
                'site-table-header__filter-button--active':
                  selectedFilters[filter.key].length,
              }"
            >
              {{ filter.label }}
              <span
                v-if="selectedFilters[filter.key].length"
                class="site-table-header__filter-count"
              >
                {{ selectedFilters[filter.key].length }}
              </span>
            </v-btn>
          </template>
        </HsTableFilterMenu>
      </template>
      <template #sort>
        <v-menu location="bottom end" attach="body">
          <template #activator="{ props: menuProps }">
            <v-btn
              v-bind="menuProps"
              variant="text"
              size="small"
              :prepend-icon="mdiSort"
              :append-icon="mdiChevronDown"
              class="site-table-header__sort-button"
            >
              {{ sortFields[sortField] }}
            </v-btn>
          </template>
          <v-list density="comfortable">
            <v-list-subheader>Sort by</v-list-subheader>
            <v-list-item
              v-for="(label, field) in sortFields"
              :key="field"
              :title="label"
              :active="sortField === field"
              @click="updateSort(`${field}-${sortOrder}`)"
            />
            <v-divider class="my-1" />
            <v-list-subheader>Order</v-list-subheader>
            <v-list-item
              v-for="order in sortOrders"
              :key="order.value"
              :title="order.label"
              :prepend-icon="order.icon"
              :active="sortOrder === order.value"
              @click="updateSort(`${sortField}-${order.value}`)"
            />
          </v-list>
        </v-menu>
      </template>
    </SiteTableHeader>

    <v-progress-linear
      v-if="(!rows.length && loading) || uploadingPhotos"
      indeterminate
      color="primary"
      aria-label="Loading linked resources"
    />
    <v-alert v-if="error && !rows.length" type="error" variant="tonal">
      Unable to load linked resources.
      <template #append>
        <v-btn variant="text" @click="retry">Retry</v-btn>
      </template>
    </v-alert>

    <HsEmptyState
      v-else-if="total === 0 && !uploadingPhotos"
      :title="hasFilters ? 'No matching resources' : 'No linked resources yet'"
      compact
    >
      <template v-if="!hasFilters && canEdit && fileUploadEnabled">
        Drop JPEG or PNG images here to add photos.
      </template>
    </HsEmptyState>

    <table
      v-if="rows.length"
      :id="listId"
      class="linked-resources-list"
      aria-label="Linked resource results"
    >
      <tbody>
        <tr
          v-for="{ resource, url, isFile, extension, filename } in rows"
          :key="resource.id"
        >
          <td>
            <div class="linked-resource-row">
              <button
                v-if="resource.type === 'Photo' && url"
                type="button"
                class="resource-thumbnail"
                :aria-label="`Preview ${resource.name}`"
                @click="emit('open-photo', resource)"
              >
                <v-img :src="url.href" height="100%" cover />
              </button>
              <div
                v-else
                class="resource-tile"
                :class="{ 'resource-tile--link': !isFile }"
                aria-hidden="true"
              >
                <v-icon
                  :icon="isFile ? mdiFileDocument : mdiWeb"
                  :size="extension ? 16 : 20"
                />
                <span v-if="extension" class="resource-extension hs-text-2xs">
                  {{ extension }}
                </span>
              </div>

              <div class="resource-name">
                <div class="hs-title">
                  <a
                    v-if="url && !isFile"
                    :href="url.href"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="text-primary"
                  >
                    {{ resource.name }}
                    <v-icon :icon="mdiOpenInNew" size="small" />
                  </a>
                  <template v-else>{{ resource.name }}</template>
                </div>
              </div>

              <div class="d-flex flex-shrink-0 ga-1">
                <v-btn-icon
                  v-if="isFile"
                  :icon="mdiDownload"
                  size="small"
                  class="hs-table-icon-action"
                  :title="`Download ${resource.name}`"
                  :aria-label="`Download ${resource.name}`"
                  :loading="downloadingId === resource.id"
                  :disabled="downloadingId !== null"
                  @click="downloadResource(resource)"
                />
                <template v-if="canEdit">
                  <v-btn-icon
                    :icon="mdiPencil"
                    size="small"
                    class="hs-table-icon-action"
                    :title="`Edit ${resource.name}`"
                    :aria-label="`Edit ${resource.name}`"
                    :disabled="busy"
                    @click="openEditor(resource, isFile)"
                  />
                  <v-btn-icon
                    :icon="mdiTrashCanOutline"
                    size="small"
                    class="hs-table-icon-action hs-table-icon-action--danger"
                    :title="`Delete ${resource.name}`"
                    :aria-label="`Delete ${resource.name}`"
                    :disabled="busy"
                    @click="openDeleteDialog(resource)"
                  />
                </template>
              </div>

              <div v-if="showDetails" class="resource-details hs-text-sm">
                <div class="text-medium-emphasis">
                  {{ resource.type }} ·
                  {{ isFile ? 'File' : 'External link' }}
                </div>
                <p
                  v-if="resource.type !== 'Photo' && resource.description"
                  class="resource-description mb-0"
                >
                  {{ resource.description }}
                </p>
                <button
                  v-if="isFile && filename"
                  type="button"
                  class="resource-link text-primary"
                  :disabled="downloadingId !== null"
                  @click="downloadResource(resource)"
                >
                  {{ filename }}
                </button>
                <a
                  v-else-if="url && !isFile"
                  :href="url.href"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="resource-link text-primary"
                >
                  {{ url.href }}
                </a>
              </div>
            </div>
          </td>
        </tr>
      </tbody>
      <LoadMoreRow
        :colspan="1"
        :has-more="active && hasMore"
        :loading="loading"
        :error="error ? 'Unable to load more linked resources.' : undefined"
        @load="loadMore"
        @retry="retry"
      />
    </table>
  </section>

  <v-dialog v-model="editorOpen" :persistent="saving" max-width="36rem">
    <v-card
      :title="editingResource ? 'Edit linked resource' : 'Add linked resource'"
    >
      <v-form :disabled="saving" @submit.prevent="saveResource">
        <v-card-text>
          <v-alert
            v-if="typeLoadError"
            type="error"
            variant="tonal"
            class="mb-4"
          >
            {{ typeLoadError }}
            <template #append>
              <v-btn variant="text" @click="loadTypes">Retry</v-btn>
            </template>
          </v-alert>
          <v-text-field
            v-model="name"
            label="Name"
            class="required-label"
            maxlength="255"
          />
          <v-select
            v-model="type"
            label="Resource type"
            class="required-label"
            :items="typeOptions"
            :loading="loadingTypes"
            :disabled="loadingTypes"
            :no-data-text="typeLoadError || 'No resource types are configured.'"
            variant="outlined"
          />
          <v-textarea v-model="description" label="Description" rows="2" />
          <v-select
            v-if="!editingResource && fileUploadEnabled"
            v-model="source"
            label="Source"
            :items="sourceOptions"
            variant="outlined"
          />
          <v-text-field
            v-if="source === 'link'"
            v-model="link"
            label="External URL"
            class="required-label"
            type="url"
            maxlength="2000"
            :rules="[
              (value) =>
                !value ||
                !!webUrl(value.trim()) ||
                'Enter an HTTP or HTTPS URL.',
            ]"
          />
          <v-file-input
            v-else-if="fileUploadEnabled"
            v-model="file"
            :label="editingResource ? 'Replace file (optional)' : 'File'"
            :class="{ 'required-label': !editingResource }"
            :accept="type === 'Photo' ? 'image/*' : undefined"
            variant="outlined"
          />
          <v-alert v-if="mutationError" type="error" variant="tonal">
            {{ mutationError }}
          </v-alert>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn-cancel :disabled="saving" @click="editorOpen = false"
            >Cancel</v-btn-cancel
          >
          <v-btn-dialog-action
            type="submit"
            :disabled="!canSave"
            :loading="saving"
          >
            Save
          </v-btn-dialog-action>
        </v-card-actions>
      </v-form>
    </v-card>
  </v-dialog>

  <v-dialog v-model="deleteOpen" :persistent="saving" max-width="28rem">
    <v-card v-if="deletingResource" title="Delete linked resource?">
      <v-card-text>
        <p>
          Delete <strong>{{ deletingResource.name }}</strong> from this site?
        </p>
        <v-alert v-if="mutationError" type="error" variant="tonal" class="mt-3">
          {{ mutationError }}
        </v-alert>
      </v-card-text>
      <v-card-actions>
        <v-spacer />
        <v-btn-cancel :disabled="saving" @click="deleteOpen = false"
          >Cancel</v-btn-cancel
        >
        <v-btn-destructive :loading="saving" @click="deleteResource"
          >Delete</v-btn-destructive
        >
      </v-card-actions>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { computed, reactive, ref, useId, watch } from 'vue'
import hs, { type LinkedResource } from '@hydroserver/client'
import {
  HsEmptyState,
  HsQuerySearchInput,
  HsTableFilterMenu,
} from '@hydroserver/design-system/vue'
import {
  mdiArrowDown,
  mdiArrowUp,
  mdiChevronDown,
  mdiDownload,
  mdiFileDocument,
  mdiOpenInNew,
  mdiPencil,
  mdiSort,
  mdiTrashCanOutline,
  mdiWeb,
} from '@mdi/js'
import SiteTableHeader from '@/components/Site/SiteTableHeader.vue'
import LoadMoreRow from '@/components/base/LoadMoreRow.vue'
import { usePagedList } from '@/composables/usePagedList'
import { settings } from '@/config/settings'
import { downloadBlob } from '@/utils/download'
import { Snackbar } from '@/utils/notifications'
import {
  parseSiteResourceQuery,
  serializeSiteResourceQuery,
  siteResourceSortValues,
  type SiteResourceFilterKey,
  type SiteResourceSort,
} from '@/utils/siteResourceSearch'

const props = defineProps<{
  monitoringSiteId: string
  canEdit: boolean
  active: boolean
  showPhotosRequest: number
}>()
const emit = defineEmits<{
  'open-photo': [photo: LinkedResource]
  changed: [photosChanged: boolean]
}>()

const fileUploadEnabled = settings.extensionsConfiguration.fileUploadEnabled
const sourceOptions = [
  { title: 'External link', value: 'link' },
  { title: 'Upload a file', value: 'file' },
]

const sortFields = { name: 'Resource name', type: 'Resource type' } as const
const sortOrders = [
  { label: 'A–Z', value: 'asc', icon: mdiArrowUp },
  { label: 'Z–A', value: 'desc', icon: mdiArrowDown },
] as const
const sourceFilterOptions = [
  { label: 'Uploaded file', value: 'file' },
  { label: 'External link', value: 'link' },
]
const resourceTypes = ref<string[] | null>(null)
const knownResourceTypes = reactive(new Set(['Photo']))
const typeNames = computed(() =>
  [...new Set([...(resourceTypes.value ?? []), ...knownResourceTypes])].sort()
)
const searchQualifiers = computed(() => [
  { key: 'type', label: 'Type', values: typeNames.value },
  {
    key: 'source',
    label: 'Source',
    values: sourceFilterOptions.map(({ value }) => value),
  },
  { key: 'sort', label: 'Sort', values: siteResourceSortValues },
])
const search = ref(props.showPhotosRequest ? 'type:Photo' : '')
const parsedSearch = computed(() =>
  parseSiteResourceQuery(search.value, searchQualifiers.value)
)
const selectedFilters = computed(() => parsedSearch.value.filters)
const activeSort = computed(() => parsedSearch.value.sort ?? 'name-asc')
const sortField = computed<keyof typeof sortFields>(() =>
  activeSort.value.startsWith('type') ? 'type' : 'name'
)
const sortOrder = computed(() =>
  activeSort.value.endsWith('-desc') ? 'desc' : 'asc'
)
const sort = computed(() =>
  sortOrder.value === 'asc' ? sortField.value : (`-${sortField.value}` as const)
)
const hasFilters = computed(
  () =>
    !!parsedSearch.value.text ||
    !!selectedFilters.value.type.length ||
    !!selectedFilters.value.source.length
)

const {
  items: resources,
  total,
  loading,
  error,
  hasMore,
  loadMore,
  reload,
  retry,
} = usePagedList(
  () => ({
    q: parsedSearch.value.text || undefined,
    type: [...selectedFilters.value.type],
    source: selectedFilters.value.source.filter(
      (source): source is 'file' | 'link' =>
        source === 'file' || source === 'link'
    ),
    sortby: sort.value.endsWith('type')
      ? [sort.value, 'name' as const]
      : [sort.value],
  }),
  (query, page) =>
    hs.monitoringSites.getLinkedResources(props.monitoringSiteId, {
      ...query,
      ...page,
    }),
  () => props.active,
  10
)

watch(resources, (items) => {
  for (const { type } of items) knownResourceTypes.add(type)
})

watch(
  () => props.showPhotosRequest,
  (request) => {
    if (!request) return
    search.value = serializeSiteResourceQuery(
      { type: ['Photo'], source: [] },
      '',
      parsedSearch.value.sort
    )
  }
)

function toggleFilter(key: SiteResourceFilterKey, value: string) {
  const { filters, text, sort } = parsedSearch.value
  const matches = (item: string) =>
    item.toLocaleLowerCase() === value.toLocaleLowerCase()
  const selected = filters[key]
  search.value = serializeSiteResourceQuery(
    {
      ...filters,
      [key]: selected.some(matches)
        ? selected.filter((item) => !matches(item))
        : [...selected, value],
    },
    text,
    sort
  )
}

function updateSort(sort: SiteResourceSort) {
  const { filters, text } = parsedSearch.value
  search.value = serializeSiteResourceQuery(filters, text, sort)
}

function urlFilename(url: URL | null) {
  const filename = url?.pathname.split('/').pop() ?? ''
  try {
    return decodeURIComponent(filename)
  } catch {
    return filename
  }
}

const listId = useId()
const showDetails = ref(false)
const rows = computed(() =>
  resources.value.map((resource) => {
    const url = webUrl(resource.link)
    // Older servers return only a URL, so fall back to the site storage path.
    const parentPath = url?.pathname.slice(0, url.pathname.lastIndexOf('/'))
    const isFile = resource.source
      ? resource.source === 'file'
      : !!parentPath &&
        (parentPath.endsWith(`/monitoring-sites/${props.monitoringSiteId}`) ||
          parentPath.endsWith(`/things/${props.monitoringSiteId}`))
    const extension = isFile
      ? url?.pathname.match(/\.([a-z0-9]{1,4})$/i)?.[1].toUpperCase()
      : undefined
    const filename = isFile ? urlFilename(url) : ''
    return { resource, url, isFile, extension, filename }
  })
)

const editorOpen = ref(false)
const deleteOpen = ref(false)
const editingResource = ref<LinkedResource>()
const deletingResource = ref<LinkedResource>()
const name = ref('')
const description = ref('')
const type = ref('')
const source = ref<'link' | 'file'>('link')
const link = ref('')
const file = ref<File | null>(null)
const filterDefinitions = computed(() => {
  const selectedAndKnownTypes = new Map(
    typeNames.value.map((name) => [name.toLocaleLowerCase(), name])
  )
  for (const name of selectedFilters.value.type) {
    if (!selectedAndKnownTypes.has(name.toLocaleLowerCase()))
      selectedAndKnownTypes.set(name.toLocaleLowerCase(), name)
  }
  return [
    {
      key: 'type',
      label: 'Type',
      sectionLabel: 'Resource types',
      options: [...selectedAndKnownTypes.values()]
        .sort()
        .map((name) => ({ label: name, value: name })),
    },
    {
      key: 'source',
      label: 'Source',
      sectionLabel: 'Sources',
      options: sourceFilterOptions,
    },
  ] as const
})
const typeOptions = computed(() =>
  [
    ...new Set([...(resourceTypes.value ?? []), editingResource.value?.type]),
  ].filter((value): value is string => !!value)
)
const saving = ref(false)
const uploadingPhotos = ref(false)
const downloadingId = ref<string | null>(null)
const loadingTypes = ref(false)
const typeLoadError = ref('')
const mutationError = ref('')
const busy = computed(() => saving.value || uploadingPhotos.value)
const canSave = computed(
  () =>
    props.canEdit &&
    !busy.value &&
    !!name.value.trim() &&
    !!type.value &&
    (source.value === 'link'
      ? !!webUrl(link.value.trim())
      : !!editingResource.value || !!file.value)
)

watch(
  () => props.active,
  (active) => {
    if (active && resourceTypes.value === null && !loadingTypes.value)
      void loadTypes()
  },
  { immediate: true }
)

function webUrl(value: string) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url : null
  } catch {
    return null
  }
}

async function loadTypes() {
  loadingTypes.value = true
  typeLoadError.value = ''
  try {
    const response = await hs.linkedResourceTypes.list({ fetch_all: true })
    if (!response.ok) throw new Error(response.message)
    resourceTypes.value = response.data.map(({ name }) => name)
    if (
      editorOpen.value &&
      !editingResource.value &&
      resourceTypes.value.length === 1
    ) {
      type.value = resourceTypes.value[0]
    }
  } catch {
    typeLoadError.value = 'Unable to load resource types.'
  } finally {
    loadingTypes.value = false
  }
}

function openEditor(resource?: LinkedResource, isFile = false) {
  editingResource.value = resource
  name.value = resource?.name ?? ''
  description.value = resource?.description ?? ''
  type.value =
    resource?.type ??
    (typeOptions.value.length === 1 ? typeOptions.value[0] : '')
  source.value = isFile ? 'file' : 'link'
  link.value = isFile ? '' : (resource?.link ?? '')
  file.value = null
  mutationError.value = ''
  editorOpen.value = true
  if (resourceTypes.value === null && !loadingTypes.value) void loadTypes()
}

async function saveResource() {
  if (!canSave.value) return
  saving.value = true
  mutationError.value = ''

  const data = new FormData()
  const resource = editingResource.value
  data.set('name', name.value.trim())
  data.set('type', type.value)
  data.set('description', description.value.trim())
  if (source.value === 'link') data.set('link', link.value.trim())
  else if (file.value) data.set('file', file.value)

  try {
    const response = resource
      ? await hs.monitoringSites.updateLinkedResource(
          props.monitoringSiteId,
          resource.id,
          data
        )
      : await hs.monitoringSites.createLinkedResource(
          props.monitoringSiteId,
          data
        )
    if (!response.ok)
      throw new Error(response.message || 'Unable to save linked resource.')

    editorOpen.value = false
    emit(
      'changed',
      resource?.type === 'Photo' || response.data.type === 'Photo'
    )
    void reload()
  } catch (error) {
    mutationError.value =
      error instanceof Error ? error.message : 'Unable to save linked resource.'
  } finally {
    saving.value = false
  }
}

function openDeleteDialog(resource: LinkedResource) {
  deletingResource.value = resource
  mutationError.value = ''
  deleteOpen.value = true
}

async function deleteResource() {
  const resource = deletingResource.value
  if (!props.canEdit || busy.value || !resource) return
  saving.value = true
  mutationError.value = ''
  try {
    const response = await hs.monitoringSites.deleteLinkedResource(
      props.monitoringSiteId,
      resource.id
    )
    if (!response.ok)
      throw new Error(response.message || 'Unable to delete linked resource.')

    deleteOpen.value = false
    emit('changed', resource.type === 'Photo')
    void reload()
  } catch (error) {
    mutationError.value =
      error instanceof Error
        ? error.message
        : 'Unable to delete linked resource.'
  } finally {
    saving.value = false
  }
}

async function downloadResource(resource: LinkedResource) {
  if (downloadingId.value !== null) return
  downloadingId.value = resource.id
  try {
    // File storage can issue expiring URLs. Read the current URL at download time.
    const response = await hs.monitoringSites.getLinkedResource(
      props.monitoringSiteId,
      resource.id
    )
    const url = response.ok ? webUrl(response.data.link) : null
    if (!url) throw new Error('File URL is unavailable.')

    const fileResponse = await fetch(url)
    if (!fileResponse.ok) throw new Error('File download failed.')

    const filename = urlFilename(url) || resource.name
    downloadBlob(await fileResponse.blob(), filename)
  } catch {
    Snackbar.error(`Unable to download ${resource.name}.`)
  } finally {
    downloadingId.value = null
  }
}

async function uploadDroppedPhotos(event: DragEvent) {
  if (!props.canEdit || !fileUploadEnabled || busy.value) return
  const files = Array.from(event.dataTransfer?.files ?? [])
  const images = files.filter(({ type }) =>
    ['image/jpeg', 'image/png'].includes(type)
  )
  if (images.length < files.length)
    Snackbar.error('Only JPEG and PNG images can be dropped here.')
  if (!images.length) return

  uploadingPhotos.value = true
  try {
    const responses = await Promise.allSettled(
      images.map((image) => {
        const data = new FormData()
        data.set('name', image.name)
        data.set('type', 'Photo')
        data.set('file', image)
        return hs.monitoringSites.createLinkedResource(
          props.monitoringSiteId,
          data
        )
      })
    )
    const added = responses.filter(
      (response) => response.status === 'fulfilled' && response.value.ok
    ).length
    if (added) {
      emit('changed', true)
      void reload()
    }
    if (added < images.length) Snackbar.error('Some photos could not be added.')
  } finally {
    uploadingPhotos.value = false
  }
}
</script>

<style scoped>
.linked-resources-list {
  width: 100%;
  margin-block-start: var(--hs-space-8);
  border-collapse: collapse;
}

.linked-resources-list td {
  padding: 0;
}

.linked-resource-row {
  display: grid;
  grid-template-columns: 2.25rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0 var(--hs-space-12);
  padding: var(--hs-space-6) 0;
}

.linked-resources-list tr + tr .linked-resource-row {
  border-block-start: 1px solid var(--hs-border);
}

.resource-name,
.resource-details {
  min-width: 0;
  overflow-wrap: anywhere;
}

.resource-details {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--hs-space-4);
  grid-column: 2 / -1;
  padding-block-end: var(--hs-space-6);
}

.resource-link {
  text-align: start;
}

.resource-description {
  white-space: pre-wrap;
}

.resource-thumbnail {
  width: 100%;
  aspect-ratio: 1;
  overflow: hidden;
  background: var(--hs-surface-muted);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-sm);
  cursor: zoom-in;
}

.resource-tile {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  width: 100%;
  aspect-ratio: 1;
  color: var(--hs-primary);
  background: color-mix(in srgb, var(--hs-primary) 12%, var(--hs-surface));
  border: 1px solid color-mix(in srgb, var(--hs-primary) 30%, var(--hs-surface));
  border-radius: var(--hs-radius-sm);
}

.resource-tile--link {
  background: var(--hs-surface);
  border-color: var(--hs-primary);
  border-radius: 50%;
}

.resource-extension {
  font-weight: var(--hs-font-weight-bold);
  line-height: 1;
}
</style>
