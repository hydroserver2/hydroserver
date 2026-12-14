<template>
  <div class="ts-progress d-flex flex-column align-center justify-center pa-6 text-center">
    <template v-if="error">
      <v-icon :icon="mdiAlertCircleOutline" color="error" size="48" class="mb-3" />
      <div class="text-title-medium font-weight-bold mb-1">Could not load the data</div>
      <div class="text-body-medium text-medium-emphasis mb-4">{{ error }}</div>
      <v-btn color="primary" variant="flat" @click="$emit('retry')">Retry</v-btn>
    </template>
    <template v-else>
      <div class="text-title-medium font-weight-bold mb-3">{{ message }}</div>
      <v-progress-linear
        class="ts-progress__bar"
        color="primary"
        height="6"
        rounded
        :indeterminate="percent === null"
        :model-value="percent ?? 0"
      />
      <div v-if="hint" class="text-body-small text-medium-emphasis mt-2">{{ hint }}</div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { mdiAlertCircleOutline } from '@mdi/js'
import type { PrepareProgress } from './types'
import { formatBytes, formatCount, formatElapsed } from './format'

const props = defineProps<{
  progress: PrepareProgress | null
  loading?: { label: string; index: number; total: number } | null
  error?: string | null
}>()
defineEmits<{ retry: [] }>()

const now = ref(Date.now())
const timer = setInterval(() => (now.value = Date.now()), 1000)
onBeforeUnmount(() => clearInterval(timer))

const message = computed(() => {
  if (props.loading) {
    const { label, index, total } = props.loading
    return `Loading the last year of data: ${label} (${index} of ${total})`
  }
  const p = props.progress
  switch (p?.stage) {
    case 'copying':
      return p.bytesTotal
        ? `Copying the data file from storage: ${formatBytes(p.bytesDone ?? 0)} of ${formatBytes(p.bytesTotal)}`
        : 'Copying the data file from storage…'
    case 'indexing':
      return p.valueCount
        ? `Indexing ${formatCount(p.valueCount)} values. This happens once per file.`
        : 'Indexing values. This happens once per file.'
    case 'reading':
      return 'Reading series…'
    case 'ready':
      return 'Loading series…'
    default:
      return 'Preparing the data file…'
  }
})

const hint = computed(() => {
  const p = props.progress
  if (!props.loading && p?.stage === 'indexing' && p.startedAt) {
    return `${formatElapsed(now.value - p.startedAt)} elapsed`
  }
  return ''
})

const percent = computed<number | null>(() => {
  if (props.loading) return (100 * (props.loading.index - 1)) / props.loading.total
  const p = props.progress
  if (p?.stage === 'copying' && p.bytesTotal) return (100 * (p.bytesDone ?? 0)) / p.bytesTotal
  return null
})
</script>

<style scoped>
.ts-progress {
  flex: 1 1 auto;
  min-height: 320px;
}
.ts-progress__bar {
  max-width: 420px;
}
</style>
