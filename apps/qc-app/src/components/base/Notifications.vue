<template>
  <v-snackbar
    v-model="snack.visible"
    :timeout="snack.timeout"
    color="surface"
    content-class="qc-toast"
    :location="snack.position"
  >
    <template #prepend>
      <span
        class="qc-toast__stripe"
        :class="`bg-${snack.color}`"
        data-testid="notification-stripe"
      />
      <v-icon
        :icon="icon"
        :color="snack.color"
        size="22"
        data-testid="notification-icon"
      />
    </template>
    <div class="hs-title">{{ snack.title }}</div>
    <div class="hs-text-sm text-medium-emphasis">{{ snack.message }}</div>
  </v-snackbar>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import {
  mdiAlertCircleOutline,
  mdiAlertOutline,
  mdiCheckCircleOutline,
  mdiInformationOutline,
} from '@mdi/js'
import { Snackbar, Snack, SnackColor } from '@uwrl/qc-utils'

const ICONS: Record<SnackColor, string> = {
  [SnackColor.Success]: mdiCheckCircleOutline,
  [SnackColor.Warning]: mdiAlertOutline,
  [SnackColor.Error]: mdiAlertCircleOutline,
  [SnackColor.Info]: mdiInformationOutline,
}

const snack = ref<Snack>(new Snack())
const icon = computed(() => ICONS[snack.value.color])

const showSnack = (newSnack: Snack) => (snack.value = { ...newSnack })
let subscription = Snackbar.snack$.subscribe(showSnack)

onBeforeUnmount(() => subscription.unsubscribe())
</script>
