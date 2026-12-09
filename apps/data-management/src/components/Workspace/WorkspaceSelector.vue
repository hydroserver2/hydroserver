<template>
  <HsTableFilterMenu
    title="Select a workspace"
    label="Workspace"
    section-label="Other workspaces"
    search-placeholder="Search workspaces"
    :empty-text="
      selectedWorkspace ? 'No other workspaces found' : 'No workspaces found'
    "
    :options="workspaceOptions"
    :selected="selectedWorkspace ? [selectedWorkspace.id] : []"
    single-select
    @toggle="setSelectedWorkspaceById"
  >
    <template #activator="{ props: menuProps }">
      <v-btn
        v-bind="menuProps"
        data-testid="workspace-selector"
        variant="text"
        density="comfortable"
        :append-icon="mdiChevronDown"
        :title="selectedWorkspace?.name"
        class="workspace-selector"
      >
        <span class="text-truncate">
          <template v-if="selectedWorkspace">
            <span class="text-medium-emphasis">Selected workspace:</span>
            {{ selectedWorkspace.name }}
          </template>
          <template v-else>Select a workspace</template>
        </span>
      </v-btn>
    </template>
  </HsTableFilterMenu>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { storeToRefs } from 'pinia'
import { mdiChevronDown } from '@mdi/js'
import { HsTableFilterMenu } from '@hydroserver/design-system/vue'
import { useWorkspacePermissions } from '@/composables/useWorkspacePermissions'
import { useWorkspaceStore } from '@/store/workspaces'

const workspaceStore = useWorkspaceStore()
const { setSelectedWorkspaceById } = workspaceStore
const { selectedWorkspace, workspaces } = storeToRefs(workspaceStore)
const { getUserRoleName } = useWorkspacePermissions()

const workspaceOptions = computed(() =>
  workspaces.value.map((workspace) => {
    const role = getUserRoleName(workspace)
    return {
      value: workspace.id,
      label: workspace.name,
      subtitle: role ? `Your role: ${role}` : undefined,
    }
  })
)
</script>

<style scoped>
.workspace-selector {
  max-width: min(100%, calc(100vw - var(--hs-space-32)));
  flex-shrink: 1;
}

.workspace-selector :deep(.v-btn__content) {
  min-width: 0;
}
</style>
