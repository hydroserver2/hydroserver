<template>
  <v-card v-if="photo" class="site-photo-carousel" flat>
    <div class="site-photo-carousel__header">
      <h2 class="hs-text-md mb-0">Photos</h2>
      <v-btn
        variant="text"
        size="small"
        color="primary"
        data-testid="site-photo-carousel-view-all"
        @click="emit('view-all')"
      >
        View all {{ total }}
      </v-btn>
    </div>

    <div class="site-photo-carousel__frame">
      <button
        type="button"
        class="site-photo-carousel__image-button"
        :aria-label="`Open photo ${index + 1} of ${total}`"
        @click="emit('open')"
      >
        <v-img :src="photo.link" cover class="h-full w-full" />
      </button>
      <template v-if="total > 1">
        <v-btn-icon
          class="site-photo-carousel__nav site-photo-carousel__nav--prev"
          :icon="mdiChevronLeft"
          aria-label="Previous photo"
          @click="emit('previous')"
        />
        <v-btn-icon
          class="site-photo-carousel__nav site-photo-carousel__nav--next"
          :icon="mdiChevronRight"
          aria-label="Next photo"
          @click="emit('next')"
        />
      </template>
    </div>

    <div class="site-photo-carousel__caption hs-text-sm">
      <span class="site-photo-carousel__name">{{ photo.name }}</span>
      <span class="text-medium-emphasis flex-shrink-0">
        {{ index + 1 }} of {{ total }}
      </span>
    </div>
  </v-card>
</template>

<script setup lang="ts">
import type { LinkedResource } from '@hydroserver/client'
import { mdiChevronLeft, mdiChevronRight } from '@mdi/js'

defineProps<{ photo: LinkedResource | null; index: number; total: number }>()
const emit = defineEmits<{
  open: []
  previous: []
  next: []
  'view-all': []
}>()
</script>

<style scoped>
.site-photo-carousel {
  border: 1px solid var(--hs-border);
  overflow: hidden;
}

.site-photo-carousel__header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--hs-space-10) var(--hs-space-16);
  border-bottom: 1px solid var(--hs-border);
}

.site-photo-carousel__frame {
  position: relative;
  height: 15rem;
  background: var(--hs-surface-muted);
}

.site-photo-carousel__image-button {
  display: block;
  width: 100%;
  height: 100%;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: zoom-in;
}

.site-photo-carousel__nav {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  background: var(--hs-surface);
  box-shadow: var(--hs-shadow-popover);
}

.site-photo-carousel__nav--prev {
  left: var(--hs-space-8);
}

.site-photo-carousel__nav--next {
  right: var(--hs-space-8);
}

.site-photo-carousel__caption {
  display: flex;
  justify-content: space-between;
  gap: var(--hs-space-8);
  padding: var(--hs-space-8) var(--hs-space-16);
}

.site-photo-carousel__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
