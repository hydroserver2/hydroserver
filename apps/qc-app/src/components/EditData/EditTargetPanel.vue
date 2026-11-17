<template>
  <div
    v-if="qcDatastream"
    data-testid="edit-target-panel"
    class="edit-target-panel d-flex flex-column ga-2 pa-3"
  >
    <div class="d-flex flex-column ga-1" style="min-width: 0">
      <div class="d-flex align-center ga-1 text-primary">
        <v-icon :icon="mdiPencil" size="16" />
        <span class="hs-label" data-testid="edit-target-label">Editing</span>
      </div>
      <div
        class="hs-subheading"
        data-testid="edit-target-name"
        :title="qcDatastream.name"
      >
        {{ qcDatastream.name }}
      </div>
      <div
        class="hs-text-sm hs-font-data text-medium-emphasis"
        data-testid="edit-target-window"
      >
        Session {{ sessionWindow }}
      </div>
    </div>

    <div class="d-flex align-center ga-2">
      <v-icon
        :icon="unsavedEditCount ? mdiContentSaveAlertOutline : mdiCheckCircleOutline"
        :color="unsavedEditCount ? 'warning' : 'success'"
        size="16"
      />
      <span class="hs-text-sm" data-testid="edit-target-unsaved">
        <template v-if="unsavedEditCount">
          {{ unsavedEditCount }} unsaved
          edit{{ unsavedEditCount === 1 ? '' : 's' }}
        </template>
        <template v-else>All edits saved</template>
      </span>
    </div>

    <div class="hs-text-sm text-medium-emphasis">
      Plot other datastreams around this session, then open the editor.
    </div>

    <v-btn-page-action
      data-testid="open-editor-btn"
      :prepend-icon="mdiPencil"
      block
      @click="openEditor"
    >
      Open editor
    </v-btn-page-action>
  </div>
</template>

<script setup lang="ts">
import { mdiCheckCircleOutline, mdiContentSaveAlertOutline, mdiPencil } from '@mdi/js'
/**
 * What the Select view says about an open edit session: the managed
 * datastream, its session window, whether anything is unsaved, and the way
 * into the editor. Picking a datastream to edit lands here first, so its
 * context can be set up before editing.
 */

import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useDataVisStore } from '@/store/dataVisualization'
import { useQcSessionStore } from '@/store/qcSession'
import { useEditSession } from '@/composables/useEditSession'
import { useEditEntry } from '@/composables/useEditEntry'
import { formatDateRange } from '@/utils/time'

const { qcDatastream } = storeToRefs(useDataVisStore())
const { inProgressSession, viewedSession } = storeToRefs(useQcSessionStore())
const { unsavedEditCount } = useEditSession()
const { openEditor } = useEditEntry()

// Viewing history overrides the live session, matching the plot's band.
const sessionWindow = computed(() => {
  const session = viewedSession.value ?? inProgressSession.value
  return session
    ? formatDateRange(
        session.phenomenonTimeStart,
        session.phenomenonTimeEnd
      )
    : 'not started'
})
</script>
