<template>
  <v-snackbar
    v-model="snack.visible"
    :timeout="snack.timeout"
    :color="snack.color"
    multi-line
    :location="snack.position"
  >
    <div class="d-flex align-center ga-4 text-white">
      <v-icon color="white" size="45" :icon="icon" />
      <div>
        <h6 class="text-title-large">{{ snack.title }}</h6>
        <div>{{ snack.message }}</div>
      </div>
    </div>
  </v-snackbar>
</template>

<script lang="ts" setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import {
  mdiAlert,
  mdiAlertCircle,
  mdiCheckboxMarkedCircle,
  mdiInformation,
} from '@mdi/js'
import { Snackbar, Snack, SnackColor } from '@uwrl/qc-utils'

const ICONS: Record<SnackColor, string> = {
  [SnackColor.Success]: mdiCheckboxMarkedCircle,
  [SnackColor.Warning]: mdiAlert,
  [SnackColor.Error]: mdiAlertCircle,
  [SnackColor.Info]: mdiInformation,
}

const snack = ref<Snack>(new Snack())
const icon = computed(() => ICONS[snack.value.color])

const showSnack = (newSnack: Snack) => (snack.value = { ...newSnack })
let subscription = Snackbar.snack$.subscribe(showSnack)

onBeforeUnmount(() => subscription.unsubscribe())
</script>
