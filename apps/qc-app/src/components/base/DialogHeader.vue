<template>
  <div class="dialog-header d-flex align-start">
    <v-avatar :color="color" variant="tonal" size="40" class="flex-shrink-0">
      <v-icon :icon="icon" size="22" />
    </v-avatar>
    <div class="dialog-header__text flex-grow-1">
      <div
        v-if="overline"
        class="dialog-header__overline hs-label text-medium-emphasis"
      >
        {{ overline }}
      </div>
      <div v-if="title || $slots.title" class="hs-heading">
        <slot name="title">{{ title }}</slot>
      </div>
      <div
        v-if="subtitle || $slots.subtitle"
        class="dialog-header__subtitle hs-text-sm text-medium-emphasis"
      >
        <slot name="subtitle">{{ subtitle }}</slot>
      </div>
      <slot />
    </div>
    <slot name="append" />
  </div>
</template>

<script setup lang="ts">
/** Shared header for QC dialogs: tonal icon avatar, title and subtitle. */

withDefaults(
  defineProps<{
    icon: string
    color?: string
    title?: string
    subtitle?: string
    overline?: string
  }>(),
  { color: 'primary', title: undefined, subtitle: undefined, overline: undefined }
)
</script>

<style scoped>
.dialog-header {
  gap: var(--hs-space-12);
  padding: var(--hs-space-20) var(--hs-space-24) var(--hs-space-8);
}

.dialog-header__text {
  min-width: 0;
}

.dialog-header__overline {
  margin-bottom: var(--hs-space-2);
}

.dialog-header__subtitle {
  margin-top: var(--hs-space-2);
}
</style>
