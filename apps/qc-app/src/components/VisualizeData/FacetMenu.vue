<template>
  <v-menu :close-on-content-click="false" location="bottom start">
    <template #activator="{ props: menuProps }">
      <v-btn
        v-bind="menuProps"
        variant="outlined"
        size="small"
        class="facet-menu__activator"
        :prepend-icon="icon"
        append-icon="mdi-menu-down"
      >
        {{ label }}
        <v-chip
          v-if="modelValue.length"
          data-testid="facet-count"
          size="x-small"
          color="primary"
          variant="tonal"
          class="facet-menu__count"
        >
          {{ modelValue.length }}
        </v-chip>
      </v-btn>
    </template>

    <v-card class="facet-menu__card">
      <template v-if="items.length >= 10">
        <div class="facet-menu__search">
          <v-text-field
            data-testid="facet-search"
            :model-value="search"
            clearable
            prepend-inner-icon="mdi-magnify"
            placeholder="Search…"
            hide-details
            density="compact"
            @update:model-value="$emit('update:search', $event ?? '')"
          />
        </div>
        <v-divider />
      </template>

      <v-virtual-scroll
        :items="items"
        :height="items.length < 6 ? 'auto' : 220"
        item-height="28"
      >
        <template #default="{ item }">
          <v-checkbox
            :model-value="isSelected(item)"
            :label="titleOf(item)"
            hide-details
            density="compact"
            color="primary"
            class="facet-menu__checkbox"
            @update:model-value="toggle(item)"
          />
        </template>
      </v-virtual-scroll>

      <template v-if="modelValue.length">
        <v-divider />
        <div class="facet-menu__footer">
          <v-btn size="small" variant="text" @click="clear">Clear</v-btn>
        </div>
      </template>
    </v-card>
  </v-menu>
</template>

<script setup lang="ts">
const props = defineProps<{
  label: string
  icon: string
  items: any[]
  modelValue: any[]
  search: string
  /** Property holding the display label. Omit when items are strings. */
  itemTitle?: string
  /** Property holding identity. Omit when items are strings. */
  itemKey?: string
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', value: any[]): void
  (e: 'update:search', value: string): void
}>()

const titleOf = (item: any) => (props.itemTitle ? item[props.itemTitle] : item)
const keyOf = (item: any) => (props.itemKey ? item[props.itemKey] : item)

const isSelected = (item: any) =>
  props.modelValue.some((selected) => keyOf(selected) === keyOf(item))

const toggle = (item: any) => {
  emit(
    'update:modelValue',
    isSelected(item)
      ? props.modelValue.filter((selected) => keyOf(selected) !== keyOf(item))
      : [...props.modelValue, item]
  )
}

const clear = () => emit('update:modelValue', [])
</script>

<style scoped>
.facet-menu__activator {
  border-radius: var(--hs-radius-sm);
  text-transform: none;
}

.facet-menu__count {
  margin-left: var(--hs-space-6);
}

.facet-menu__card {
  min-width: 260px;
  max-width: 360px;
  border-radius: var(--hs-radius-md);
}

.facet-menu__search {
  padding: var(--hs-space-8);
}

.facet-menu__footer {
  display: flex;
  justify-content: flex-end;
  padding: var(--hs-space-4);
}

.facet-menu__checkbox {
  min-height: 28px;
  padding-inline: var(--hs-space-8);
}

.facet-menu__checkbox :deep(.v-selection-control) {
  min-height: 28px;
}

.facet-menu__checkbox :deep(.v-label) {
  font-size: 0.8125rem;
  line-height: 1.2;
  opacity: 0.92;
}
</style>
