<template>
  <button
    v-bind="$attrs"
    type="button"
    class="hs-nav-rail__item"
    :class="{ 'hs-nav-rail__item--disabled': disabled }"
    :aria-disabled="disabled ? 'true' : undefined"
    :tabindex="disabled ? -1 : undefined"
    @click="onClick"
  >
    <span
      class="hs-nav-rail__pill"
      :style="active ? { background: activeBackground || defaultBackground } : undefined"
    >
      <v-icon :icon="icon" size="22" :style="active ? activeStyle : undefined" />
      <span v-if="badge" class="hs-nav-rail__badge hs-label">{{ badge }}</span>
    </span>
    <span
      class="hs-nav-rail__label hs-text-2xs"
      :class="{ 'font-weight-semibold': active }"
      :style="active ? activeStyle : undefined"
    >
      {{ label }}
    </span>
    <span v-if="sublabel" class="hs-nav-rail__sublabel hs-text-2xs hs-font-data">
      {{ sublabel }}
    </span>
    <v-tooltip v-if="tooltip" activator="parent" location="right" :open-delay="400">
      {{ tooltip }}
    </v-tooltip>
  </button>
</template>

<script setup lang="ts">
import { computed } from 'vue'

defineOptions({ name: 'HsNavRailButton', inheritAttrs: false })

const props = defineProps<{
  icon: string
  label: string
  sublabel?: string
  badge?: number
  active?: boolean
  disabled?: boolean
  tooltip?: string
  activeColor?: string
  activeBackground?: string
}>()

const emit = defineEmits<{ click: [event: MouseEvent] }>()

const defaultBackground = 'rgba(var(--v-theme-primary), 0.12)'
const activeStyle = computed(() => ({
  color: props.activeColor || 'rgb(var(--v-theme-primary))',
}))

const onClick = (event: MouseEvent) => {
  if (!props.disabled) emit('click', event)
}
</script>

<style scoped>
.hs-nav-rail__item {
  display: flex;
  flex-direction: column;
  gap: var(--hs-space-4);
  align-items: center;
  width: 100%;
  padding: var(--hs-space-8) var(--hs-space-4);
  font-family: inherit;
  cursor: pointer;
  background: transparent;
  border: 0;
}

.hs-nav-rail__item:hover:not(.hs-nav-rail__item--disabled) .hs-nav-rail__pill {
  background: rgba(var(--v-theme-text-primary), 0.05);
}

.hs-nav-rail__item--disabled {
  cursor: not-allowed;
  opacity: 0.5;
}

.hs-nav-rail__pill {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 58px;
  height: 32px;
  border-radius: var(--hs-radius-xl);
  transition: background 0.15s;
}

.hs-nav-rail__badge {
  position: absolute;
  top: 1px;
  right: var(--hs-space-4);
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 16px;
  height: 16px;
  padding: 0 3px;
  color: white;
  line-height: 1;
  background: var(--hs-danger);
  border-radius: var(--hs-radius-pill);
}

.hs-nav-rail__label {
  color: var(--hs-text-secondary);
  line-height: 1.2;
  text-align: center;
}

.hs-nav-rail__sublabel {
  margin-top: calc(-1 * var(--hs-space-4));
  color: var(--hs-text-secondary);
  line-height: 1.2;
  text-align: center;
}

@media (max-width: 700px) {
  .hs-nav-rail__item {
    width: auto;
    min-width: 88px;
  }
}
</style>
