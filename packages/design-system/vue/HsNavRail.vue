<template>
  <nav class="hs-nav-rail" :aria-label="ariaLabel">
    <slot name="header" />
    <HsNavRailButton
      v-for="item in items"
      :key="item.id"
      :icon="item.icon"
      :label="item.label"
      :badge="item.badge"
      :active="modelValue === item.id"
      :disabled="item.disabled"
      :tooltip="item.tooltip"
      :active-color="item.activeColor"
      :active-background="item.activeBackground"
      :aria-current="modelValue === item.id ? 'page' : undefined"
      @click="emit('update:modelValue', item.id)"
    />
    <div v-if="$slots.footer" class="hs-nav-rail__footer">
      <slot name="footer" />
    </div>
  </nav>
</template>

<script setup lang="ts">
import HsNavRailButton from './HsNavRailButton.vue'
import type { HsNavRailItem } from './types'

defineOptions({ name: 'HsNavRail' })

withDefaults(
  defineProps<{
    items: HsNavRailItem[]
    modelValue: string
    ariaLabel?: string
  }>(),
  { ariaLabel: 'Sections' }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()
</script>

<style scoped>
.hs-nav-rail {
  display: flex;
  flex-shrink: 0;
  flex-direction: column;
  align-items: center;
  width: 88px;
  padding: var(--hs-space-16) 0;
  background: var(--hs-surface-muted);
  border-right: 1px solid var(--hs-border);
}

.hs-nav-rail__footer {
  display: flex;
  flex-direction: column;
  align-items: center;
  width: 100%;
  margin-top: auto;
}

@media (max-width: 700px) {
  .hs-nav-rail {
    flex-direction: row;
    width: 100%;
    height: 92px;
    padding: var(--hs-space-4) var(--hs-space-8);
    overflow-x: auto;
    border-right: 0;
    border-bottom: 1px solid var(--hs-border);
  }

  .hs-nav-rail__footer {
    flex-direction: row;
    width: auto;
    margin-top: 0;
    margin-left: auto;
  }
}
</style>
