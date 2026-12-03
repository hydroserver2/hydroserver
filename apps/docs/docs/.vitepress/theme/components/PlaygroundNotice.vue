<script setup lang="ts">
// Notice that the playground has moved to HydroServer v2, turned on per page
// with frontmatter:
//   playgroundNotice: true
// Every page that mentions playground.hydroserver.org should set it.
import { computed } from "vue";
import { useData } from "vitepress";

const { frontmatter, page } = useData();

const show = computed(() => frontmatter.value.playgroundNotice === true);

// These v1 docs are built with base /v1/, while the v2 docs are served at the
// site root. These links are plain absolute paths (not withBase) and bypass
// the SPA router (target="_self" forces a full page load).
const v2Root = "/";
const v2PageUrl = computed(() => {
  const path = page.value.relativePath
    .replace(/(^|\/)index\.md$/, "$1")
    .replace(/\.md$/, ".html");
  return v2Root + path;
});
</script>

<template>
  <div v-if="show" class="playground-notice">
    <p class="playground-notice-title">The playground now runs HydroServer v2</p>
    <p>
      <a href="https://playground.hydroserver.org">playground.hydroserver.org</a>
      has been upgraded to HydroServer v2, so the v1 steps and examples on this
      page may no longer work there. To use the playground, follow the
      <a :href="v2PageUrl" target="_self">v2 version of this page</a> or see
      the <a :href="v2Root" target="_self">current docs</a>.
    </p>
  </div>
</template>

<style scoped>
.playground-notice {
  margin-bottom: 24px;
  border: 1px solid var(--vp-custom-block-warning-border);
  border-radius: 8px;
  padding: 12px 16px;
  font-size: var(--vp-custom-block-font-size);
  line-height: 24px;
  color: var(--vp-custom-block-warning-text);
  background-color: var(--vp-custom-block-warning-bg);
}

.playground-notice p {
  margin: 0;
}

.playground-notice p + p {
  margin-top: 4px;
}

.playground-notice-title {
  font-weight: 600;
}

.playground-notice a {
  color: var(--vp-custom-block-warning-text);
  font-weight: 500;
  text-decoration: underline;
  text-underline-offset: 2px;
  transition: opacity 0.25s;
}

.playground-notice a:hover {
  opacity: 0.75;
}
</style>
