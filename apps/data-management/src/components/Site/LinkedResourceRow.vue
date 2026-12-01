<template>
  <div class="linked-resource-row">
    <button
      v-if="resource.type === 'Photo' && url"
      type="button"
      class="resource-thumbnail"
      :aria-label="`Preview ${resource.name}`"
      @click="emit('preview')"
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
        @click="emit('download')"
      />
      <template v-if="canEdit">
        <v-btn-icon
          :icon="mdiPencil"
          size="small"
          class="hs-table-icon-action"
          :title="`Edit ${resource.name}`"
          :aria-label="`Edit ${resource.name}`"
          :disabled="busy"
          @click="emit('edit', $event)"
        />
        <v-btn-icon
          :icon="mdiTrashCanOutline"
          size="small"
          class="hs-table-icon-action hs-table-icon-action--danger"
          :title="`Delete ${resource.name}`"
          :aria-label="`Delete ${resource.name}`"
          :disabled="busy"
          @click="emit('delete')"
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
        @click="emit('download')"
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
</template>

<script setup lang="ts">
import { computed } from 'vue'
import {
  mdiDownload,
  mdiFileDocument,
  mdiOpenInNew,
  mdiPencil,
  mdiTrashCanOutline,
  mdiWeb,
} from '@mdi/js'
import type { LinkedResourceView } from '@/utils/linkedResources'

const props = defineProps<{
  view: LinkedResourceView
  canEdit: boolean
  showDetails: boolean
  busy: boolean
  downloadingId: string | null
}>()
const emit = defineEmits<{
  preview: []
  download: []
  edit: [event: MouseEvent]
  delete: []
}>()

const resource = computed(() => props.view.resource)
const url = computed(() => props.view.url)
const isFile = computed(() => props.view.isFile)
const extension = computed(() => props.view.extension)
const filename = computed(() => props.view.filename)
</script>

<style scoped>
.linked-resource-row {
  display: grid;
  grid-template-columns: 2.25rem minmax(0, 1fr) auto;
  align-items: center;
  gap: 0 var(--hs-space-12);
  padding: var(--hs-space-6) 0;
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
