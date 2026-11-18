<template>
  <v-snackbar
    v-model="sessionExpired"
    :timeout="-1"
    color="surface"
    content-class="qc-toast"
    location="top"
    multi-line
    data-testid="session-expired"
  >
    <template #prepend>
      <span class="qc-toast__stripe bg-warning" />
      <v-icon :icon="mdiAlertOutline" color="warning" size="22" />
    </template>
    Your login expired, so changes can't be saved. Your edits are still here.
    Log in again in a new tab, then try again.
    <template #actions>
      <v-btn-cancel
        data-testid="session-expired-dismiss"
        @click="sessionExpired = false"
      >
        Dismiss
      </v-btn-cancel>
      <v-btn-dialog-action data-testid="session-expired-login" @click="logIn">
        Log in
      </v-btn-dialog-action>
    </template>
  </v-snackbar>
</template>

<script setup lang="ts">
import { mdiAlertOutline } from '@mdi/js'
import { storeToRefs } from 'pinia'
import { useHydroServer } from '@/store/hydroserver'

const { hs, sessionExpired } = storeToRefs(useHydroServer())

// A new tab, so leaving the editor doesn't drop unsaved edits.
function logIn() {
  window.open(hs.value.session.getAccountLoginUrl('/qc/'), '_blank', 'noopener')
}
</script>
