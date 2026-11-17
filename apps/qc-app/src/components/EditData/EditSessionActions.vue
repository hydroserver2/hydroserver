<template>
  <!-- Save, Discard and Commit stay while a session is in progress, disabled
       when a committed one is on screen. New session would resume the
       in-progress session and drop its unsaved edits, so it waits until none
       is open. -->
  <template v-if="inProgress">
    <v-btn-dialog-action
      data-testid="exit-save-btn"
      :prepend-icon="mdiContentSaveOutline"
      :disabled="saveDisabled"
      :loading="isSaving"
      @click="emit('save')"
    >
      Save
    </v-btn-dialog-action>
    <v-btn-destructive
      data-testid="exit-discard-btn"
      :prepend-icon="mdiBackupRestore"
      :disabled="discardDisabled"
      :loading="isDiscarding"
      title="Drop every edit made since the last save"
      @click="emit('discard')"
    >
      Discard
    </v-btn-destructive>
    <v-btn-page-action
      data-testid="exit-commit-btn"
      :prepend-icon="mdiCloudCheckOutline"
      :disabled="commitDisabled"
      :loading="isCommitting"
      :title="commitTitle"
      @click="emit('commit')"
    >
      Commit
    </v-btn-page-action>
  </template>
  <template v-else>
    <v-btn-page-action
      data-testid="exit-new-session-btn"
      :prepend-icon="mdiPlus"
      :disabled="!canStartSession"
      :title="newSessionTitle"
      @click="emit('new-session')"
    >
      New session
    </v-btn-page-action>
    <v-spacer />
    <v-btn-cancel
      data-testid="exit-close-btn"
      :prepend-icon="mdiClose"
      @click="emit('close')"
    >
      Close
    </v-btn-cancel>
  </template>
</template>

<script setup lang="ts">
import {
  mdiBackupRestore,
  mdiClose,
  mdiCloudCheckOutline,
  mdiContentSaveOutline,
  mdiPlus,
} from '@mdi/js'

defineProps<{
  inProgress: boolean
  saveDisabled?: boolean
  discardDisabled?: boolean
  commitDisabled?: boolean
  commitTitle?: string
  isSaving?: boolean
  isDiscarding?: boolean
  isCommitting?: boolean
  canStartSession?: boolean
  newSessionTitle?: string
}>()

const emit = defineEmits<{
  (e: 'save'): void
  (e: 'discard'): void
  (e: 'commit'): void
  (e: 'new-session'): void
  (e: 'close'): void
}>()
</script>
