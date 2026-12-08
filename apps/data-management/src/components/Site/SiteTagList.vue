<template>
  <v-card
    ref="card"
    class="site-tag-list"
    :class="{ 'site-tag-list--confirming': !!deletingKey }"
    flat
  >
    <div class="site-tag-list__header">
      <div class="site-tag-list__title-row">
        <h2 class="hs-text-md mb-0">Tags</h2>
        <v-btn
          v-if="canEdit && !managing"
          variant="text"
          size="small"
          color="primary"
          data-testid="edit-site-tags-button"
          @click="managing = true"
        >
          Edit tags
        </v-btn>
        <div v-else-if="managing" class="site-tag-list__actions">
          <v-btn
            variant="outlined"
            color="primary"
            :disabled="saving"
            data-testid="done-site-tags-button"
            @click="stopManaging"
          >
            Done
          </v-btn>
          <v-btn-page-action
            :disabled="saving || formOpen"
            data-testid="add-site-tag-button"
            @click="openForm()"
          >
            Add tag
          </v-btn-page-action>
        </div>
      </div>

      <div v-if="showFilter" class="site-tag-list__filter">
        <HsSearchInput
          v-model="query"
          placeholder="Filter tags"
          aria-label="Filter tags by key or value"
          data-testid="site-tag-filter"
        />
        <p
          v-if="query.trim()"
          class="site-tag-list__match-count hs-text-2xs text-medium-emphasis"
          aria-live="polite"
        >
          {{ filteredEntries.length }} of {{ entries.length }} tags
        </p>
      </div>
    </div>

    <v-form
      v-if="formOpen && !editingKey"
      :ref="setForm"
      class="site-tag-list__form"
      validate-on="submit"
      :disabled="saving"
      data-testid="site-tag-form"
      @submit.prevent="save"
    >
      <div class="site-tag-list__fields">
        <v-combobox
          v-model="key"
          label="Key"
          class="required-label"
          :items="Object.keys(suggestions)"
          :rules="keyRules"
          autofocus
          density="comfortable"
          hide-details="auto"
        />
        <v-combobox
          v-model="value"
          label="Value"
          class="required-label"
          :items="suggestions[key?.trim() ?? ''] ?? []"
          :rules="valueRules"
          density="comfortable"
          hide-details="auto"
        />
      </div>
      <div class="site-tag-list__form-actions">
        <v-btn-cancel :disabled="saving" @click="formOpen = false">
          Cancel
        </v-btn-cancel>
        <v-btn-dialog-action type="submit" :loading="saving">
          Save tag
        </v-btn-dialog-action>
      </div>
    </v-form>

    <dl v-if="filteredEntries.length" class="site-tag-list__items">
      <div
        v-for="[tagKey, tagValue] in filteredEntries"
        :key="tagKey"
        class="site-tag-list__item"
        :data-testid="`site-tag-${tagKey}`"
      >
        <v-form
          v-if="formOpen && editingKey === tagKey"
          :ref="setForm"
          class="site-tag-list__form site-tag-list__form--inline"
          validate-on="submit"
          :disabled="saving"
          data-testid="site-tag-form"
          @submit.prevent="save"
        >
          <div class="site-tag-list__fields">
            <v-text-field
              :model-value="tagKey"
              label="Key"
              readonly
              density="comfortable"
              hide-details
            />
            <v-combobox
              v-model="value"
              label="Value"
              class="required-label"
              :items="suggestions[tagKey] ?? []"
              :rules="valueRules"
              autofocus
              density="comfortable"
              hide-details="auto"
            />
          </div>
          <div class="site-tag-list__form-actions">
            <v-btn-cancel :disabled="saving" @click="formOpen = false">
              Cancel
            </v-btn-cancel>
            <v-btn-dialog-action type="submit" :loading="saving">
              Save tag
            </v-btn-dialog-action>
          </div>
        </v-form>

        <template v-else>
          <div class="site-tag-list__text">
            <dt class="site-tag-list__key hs-font-data hs-text-2xs">
              {{ tagKey }}
            </dt>
            <dd class="site-tag-list__value hs-text-sm">
              <a
                v-if="webUrl(tagValue)"
                :href="tagValue"
                target="_blank"
                rel="noopener noreferrer"
              >
                {{ tagValue }}
              </a>
              <template v-else>{{ tagValue }}</template>
            </dd>
          </div>
          <div v-if="managing" class="d-flex flex-shrink-0 ga-1">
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
              @click="askDelete(tagKey, $event)"
            />
          </div>
        </template>
      </div>
    </dl>
    <p
      v-else-if="entries.length"
      class="site-tag-list__empty hs-text-sm text-medium-emphasis"
    >
      No tags match “{{ query.trim() }}”.
    </p>
    <p
      v-else-if="!formOpen"
      class="site-tag-list__empty hs-text-sm text-medium-emphasis"
    >
      No tags yet.
    </p>

    <!-- Opens over this card, just below the row whose delete was clicked. -->
    <v-dialog
      :model-value="!!deletingKey"
      :persistent="saving"
      :attach="card?.$el"
      contained
      :content-props="{ style: dialogStyle }"
      max-width="20rem"
      @update:model-value="deletingKey = ''"
    >
      <v-card title="Delete tag?">
        <v-card-text>
          Delete <strong>{{ deletingKey }}</strong> from this site?
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn-cancel :disabled="saving" @click="deletingKey = ''">
            Cancel
          </v-btn-cancel>
          <v-btn-destructive
            :loading="saving"
            data-testid="confirm-delete-site-tag"
            @click="remove"
          >
            Delete
          </v-btn-destructive>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-card>
</template>

<script setup lang="ts">
import { computed, ref, type ComponentPublicInstance } from 'vue'
import hs, {
  type ApiResponse,
  type MonitoringSite,
  type Tags,
} from '@hydroserver/client'
import { HsSearchInput } from '@hydroserver/design-system/vue'
import { mdiPencil, mdiTrashCanOutline } from '@mdi/js'
import type { VForm } from 'vuetify/components'
import { webUrl } from '@/utils/linkedResources'
import { Snackbar } from '@/utils/notifications'

// A handful of tags is easy to scan; past this, show a filter box.
const FILTER_THRESHOLD = 6

const props = defineProps<{
  tags?: Tags | null
  canEdit?: boolean
  monitoringSiteId?: string
  workspaceId?: string
}>()
const emit = defineEmits<{ updated: [monitoringSite: MonitoringSite] }>()

const query = ref('')

// Alphabetical by key, ignoring case; numbers sort naturally (HUC2 < HUC10).
const entries = computed(() =>
  Object.entries(props.tags ?? {})
    .map(([key, value]) => [key, String(value ?? '')] as const)
    .sort(([a], [b]) =>
      a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })
    )
)

const showFilter = computed(() => entries.value.length > FILTER_THRESHOLD)

// Matches the key or the value, ignoring case.
const filteredEntries = computed(() => {
  const needle = query.value.trim().toLowerCase()
  if (!needle) return entries.value
  return entries.value.filter(
    ([key, value]) =>
      key.toLowerCase().includes(needle) || value.toLowerCase().includes(needle)
  )
})

// Edit tags switches the card into manage mode: each row gets edit and delete
// buttons, and each tag saves on its own, like the datastream tags tab.
const managing = ref(false)
const card = ref<ComponentPublicInstance>()
const dialogTop = ref(0)

// Rough height of the delete confirmation, used to keep it inside the card.
const DIALOG_HEIGHT_PX = 180
const DIALOG_GAP_PX = 8

// The tag list can be long, so place the confirmation by the row the user
// clicked rather than in the middle of the card, where it may be off screen.
const dialogStyle = computed(() => ({
  alignSelf: 'flex-start',
  marginTop: `${dialogTop.value}px`,
  marginBottom: '0',
}))

function askDelete(tagKey: string, event: MouseEvent) {
  const cardEl = card.value?.$el as HTMLElement | undefined
  const row = (event.currentTarget as HTMLElement | null)?.closest(
    '.site-tag-list__item'
  )
  if (cardEl && row) {
    const cardBox = cardEl.getBoundingClientRect()
    const rowBox = row.getBoundingClientRect()
    // Below the row when it fits, otherwise above it, so the row stays visible.
    const below = rowBox.bottom - cardBox.top + DIALOG_GAP_PX
    const above = rowBox.top - cardBox.top - DIALOG_HEIGHT_PX - DIALOG_GAP_PX
    const fitsBelow =
      below + DIALOG_HEIGHT_PX + DIALOG_GAP_PX <= cardEl.scrollHeight
    dialogTop.value = Math.max(DIALOG_GAP_PX, fitsBelow ? below : above)
  }
  deletingKey.value = tagKey
}
const form = ref<VForm>()
// Only one form is open at a time; the edit form sits inside the v-for, so a
// function ref keeps this a single form rather than an array.
function setForm(el: unknown) {
  form.value = (el as VForm | null) ?? undefined
}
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
    !Object.hasOwn(props.tags ?? {}, input?.trim() ?? '') ||
    'This site already has that key.',
]
const valueRules = [
  (input: string | null) => !!input?.trim() || 'Enter a value.',
]

function openForm(tagKey = '') {
  editingKey.value = tagKey
  key.value = tagKey
  value.value = tagKey ? String(props.tags?.[tagKey] ?? '') : ''
  formOpen.value = true
  if (!suggestionsLoaded) void loadSuggestions()
}

function stopManaging() {
  formOpen.value = false
  managing.value = false
}

// Suggestions are a convenience: typing a new key or value still works without them.
async function loadSuggestions() {
  suggestionsLoaded = true
  const response = await hs.monitoringSites
    .getTagKeys({ workspaceId: props.workspaceId })
    .catch(() => null)
  if (response?.ok) suggestions.value = response.data
  else suggestionsLoaded = false
}

async function persist(request: () => Promise<ApiResponse<MonitoringSite>>) {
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
  if (saving.value || !props.monitoringSiteId) return
  if (!(await form.value?.validate())?.valid) return
  const tagKey = editingKey.value || key.value!.trim()
  const tagValue = value.value!.trim()
  const id = props.monitoringSiteId
  if (await persist(() => hs.monitoringSites.setTag(id, tagKey, tagValue)))
    formOpen.value = false
}

async function remove() {
  const tagKey = deletingKey.value
  if (saving.value || !tagKey || !props.monitoringSiteId) return
  const id = props.monitoringSiteId
  if (await persist(() => hs.monitoringSites.deleteTag(id, tagKey))) {
    deletingKey.value = ''
    if (editingKey.value === tagKey) formOpen.value = false
  }
}
</script>

<style scoped>
.site-tag-list {
  border: 1px solid var(--hs-border);
}

/* Room for the delete confirmation, which opens inside this card. */
.site-tag-list--confirming {
  min-height: 14rem;
}

.site-tag-list__header {
  padding: var(--hs-space-10) var(--hs-space-16);
  border-bottom: 1px solid var(--hs-border);
}

.site-tag-list__title-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.site-tag-list__actions {
  display: flex;
  gap: var(--hs-space-4);
}

.site-tag-list__filter {
  padding: var(--hs-space-8) 0 var(--hs-space-2);
}

.site-tag-list__match-count {
  margin: var(--hs-space-6) 0 0;
}

.site-tag-list__form {
  margin: var(--hs-space-12) var(--hs-space-16);
  padding: var(--hs-space-16) var(--hs-space-12) var(--hs-space-12);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-md);
}

.site-tag-list__form--inline {
  flex: 1;
  min-width: 0;
  margin: 0;
}

.site-tag-list__fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr));
  gap: var(--hs-space-12);
}

.site-tag-list__form-actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--hs-space-8);
  margin-top: var(--hs-space-12);
}

.site-tag-list__items {
  margin: 0;
}

.site-tag-list__item {
  display: flex;
  align-items: center;
  gap: var(--hs-space-12);
  padding: var(--hs-space-10) var(--hs-space-16);
  border-bottom: 1px solid var(--hs-border);
}

.site-tag-list__item:last-child {
  border-bottom: 0;
}

.site-tag-list__text {
  flex: 1;
  min-width: 0;
}

.site-tag-list__key {
  display: inline-block;
  max-width: 100%;
  padding: 0 var(--hs-space-6);
  border-radius: var(--hs-radius-sm);
  background: var(--hs-surface-muted);
  color: var(--hs-primary);
  overflow-wrap: anywhere;
}

.site-tag-list__value {
  margin: var(--hs-space-4) 0 0;
  overflow-wrap: anywhere;
}

.site-tag-list__empty {
  margin: 0;
  padding: var(--hs-space-12) var(--hs-space-16);
}
</style>
