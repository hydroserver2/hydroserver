<template>
  <div class="hs-table-tools site-table-header">
    <div class="site-table-header__primary">
      <div class="site-table-header__heading">
        <h2 :id="headingId" class="hs-subheading">{{ title }}</h2>
        <span v-if="count !== null" class="hs-text-sm text-medium-emphasis">
          {{ count }} available
        </span>
      </div>
      <slot name="actions" />
    </div>
    <div class="site-table-header__search">
      <slot name="search" />
    </div>
  </div>

  <div class="site-table-header__controls">
    <div class="site-table-header__filters">
      <slot name="filters" />
    </div>
    <slot name="sort" />
  </div>
</template>

<script setup lang="ts">
defineProps<{ headingId: string; title: string; count: number | null }>()
</script>

<style scoped>
.site-table-header {
  flex-wrap: wrap;
  align-items: flex-end;
  margin-top: 0;
}

.site-table-header__primary,
.site-table-header__heading,
.site-table-header__controls,
.site-table-header__filters {
  display: flex;
  align-items: center;
}

.site-table-header__primary {
  flex: 1 1 100%;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: var(--hs-space-12);
}

.site-table-header__heading {
  flex-wrap: wrap;
  align-items: baseline;
  gap: var(--hs-space-8);
}

.site-table-header__heading h2 {
  margin: 0;
}

.site-table-header > .site-table-header__search {
  flex: 1 0 100%;
  width: 100%;
  margin-inline-start: 0;
}

.site-table-header__search :deep(.hs-search),
.site-table-header__search :deep(.hs-query-search) {
  max-width: none;
}

.site-table-header__controls {
  justify-content: space-between;
  gap: var(--hs-space-8);
  padding: var(--hs-space-6) var(--hs-space-8);
  background: var(--hs-surface-muted);
  border-radius: var(--hs-radius-md);
}

.site-table-header__filters {
  flex-wrap: wrap;
  gap: var(--hs-space-4);
}

.site-table-header__controls :deep(.site-table-header__filter-button),
.site-table-header__controls :deep(.site-table-header__sort-button) {
  color: var(--hs-text-primary);
  text-transform: none;
}

.site-table-header__controls :deep(.site-table-header__filter-button--active) {
  color: rgb(var(--v-theme-primary)) !important;
}

.site-table-header__controls :deep(.site-table-header__filter-count) {
  min-width: var(--hs-space-16);
  margin-inline-start: var(--hs-space-2);
  padding-inline: var(--hs-space-4);
  color: rgb(var(--v-theme-on-primary));
  font-size: var(--hs-font-2xs);
  line-height: var(--hs-space-16);
  text-align: center;
  background: rgb(var(--v-theme-primary));
  border-radius: var(--hs-radius-pill);
}

@media (max-width: 40rem) {
  .site-table-header__primary {
    width: 100%;
    flex-basis: auto;
  }

  .site-table-header__controls {
    flex-wrap: wrap;
  }
}
</style>
