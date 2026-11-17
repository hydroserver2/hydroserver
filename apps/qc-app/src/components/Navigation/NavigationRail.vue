<template>
  <v-navigation-drawer
    permanent
    :location="narrow ? 'top' : 'left'"
    :width="narrow ? RAIL_ROW_HEIGHT : RAIL_WIDTH"
    class="nav-rail"
  >
    <HsNavRail
      :items="items"
      :model-value="currentView"
      aria-label="Views"
      data-testid="nav-rail"
      @update:model-value="onMainRailItemClicked"
    >
      <template #header>
        <button
          class="home-icon-btn"
          :class="{ 'home-icon-btn--narrow': narrow }"
          aria-label="Home"
          data-testid="nav-rail-home"
          @click="goHome"
        >
          <v-img
            :src="HydroServerIcon"
            width="30"
            height="30"
            alt="HydroServer Icon"
          />
        </button>
      </template>

      <template #footer>
        <TimeZoneMenu />
        <PerformanceCalibration />
        <HsNavRailButton
          :icon="mdiBriefcaseOutline"
          label="Workspaces"
          :tooltip="workspaceTooltip"
          data-testid="nav-rail-workspaces"
          @click="onSwitchWorkspace"
        />
        <HsNavRailButton
          :icon="mdiLogout"
          label="Log out"
          tooltip="Log out"
          data-testid="nav-rail-logout"
          @click="onLogout"
        />
      </template>
    </HsNavRail>
  </v-navigation-drawer>

  <SelectDrawer v-if="isDrawerOpen && selectedDrawer === DrawerType.Select" />
</template>

<script setup lang="ts">
import { mdiBriefcaseOutline, mdiCursorDefaultClickOutline, mdiLogout, mdiPencil } from '@mdi/js'
import { computed } from 'vue'
import { useDisplay } from 'vuetify'
import {
  HS_NAV_RAIL_NARROW_MAX_WIDTH,
  HsNavRail,
  HsNavRailButton,
} from '@hydroserver/design-system/vue'
import HydroServerIcon from '@/assets/icon-color-thick.svg'
import SelectDrawer from '@/components/Navigation/SelectDrawer.vue'
import PerformanceCalibration from '@/components/Navigation/PerformanceCalibration.vue'
import TimeZoneMenu from '@/components/Navigation/TimeZoneMenu.vue'
import { useUIStore, DrawerType } from '@/store/userInterface'
import { Snackbar } from '@uwrl/qc-utils'
import { storeToRefs } from 'pinia'
import { useDataVisStore } from '@/store/dataVisualization'
import router from '@/router/router'
import { useHydroServer } from '@/store/hydroserver'
import { useWorkspaceStore } from '@/store/workspaces'
import { useEditEntry } from '@/composables/useEditEntry'

const RAIL_WIDTH = 88
const RAIL_ROW_HEIGHT = 92
const { width: viewportWidth } = useDisplay()
const narrow = computed(() => viewportWidth.value <= HS_NAV_RAIL_NARROW_MAX_WIDTH)

const { onRailItemClicked } = useUIStore()
const { selectedDrawer, isDrawerOpen, currentView } = storeToRefs(useUIStore())
const { resetState } = useDataVisStore()
const { qcDatastream } = storeToRefs(useDataVisStore())
const { hs } = storeToRefs(useHydroServer())
const workspaceStore = useWorkspaceStore()
const { selectedWorkspace } = storeToRefs(workspaceStore)
const { closeEditor } = useEditEntry()

// Home and log out reload the page, so they end the session themselves.
async function goHome() {
  if (!(await closeEditor())) return
  resetState()
  window.location.assign('/')
}

const items = computed(() => [
  { id: DrawerType.Select, label: 'Select', icon: mdiCursorDefaultClickOutline },
  {
    id: DrawerType.Edit,
    label: 'Edit',
    icon: mdiPencil,
    disabled: !qcDatastream.value,
    tooltip: qcDatastream.value
      ? 'Back to the editor'
      : 'Edit a datastream from its row first.',
  },
])

const workspaceTooltip = computed(() =>
  selectedWorkspace.value
    ? `Workspace: ${selectedWorkspace.value.name} · click to switch`
    : 'Select a workspace',
)

// Switching views never ends the session, so neither item prompts: Select
// keeps the editor's target, session and unsaved edits alive behind it, and
// Edit brings them back.
function onMainRailItemClicked(id: string) {
  onRailItemClicked(id as DrawerType)
}

async function onLogout() {
  if (!(await closeEditor())) return
  workspaceStore.clearSelection()
  Snackbar.info('You have logged out')
  await hs.value.session.logout('/browse')
}

async function onSwitchWorkspace() {
  // In-app navigation goes through the router's leave guard, which asks and
  // tears the session down once the navigation is on its way.
  // `switch=1` prevents the Workspaces picker from auto-redirecting back.
  await router.push({ name: 'Workspaces', query: { switch: '1' } })
}
</script>

<style scoped>
.nav-rail {
  background: transparent;
  border-right: 0;
}

.nav-rail :deep(.v-navigation-drawer__content) {
  overflow: hidden;
}

.nav-rail :deep(.hs-nav-rail) {
  height: 100%;
}

.home-icon-btn {
  width: 48px;
  height: 48px;
  margin: 0 0 var(--hs-space-8);
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-lg);
  background: rgb(var(--v-theme-surface));
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 0.15s, transform 0.15s;
}

.home-icon-btn--narrow {
  margin: 0;
}

.home-icon-btn:hover {
  background: rgba(var(--v-theme-primary), 0.06);
}

.home-icon-btn:active {
  transform: translateY(1px);
}
</style>
