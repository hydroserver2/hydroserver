<template>
  <v-container class="py-8" style="max-width: 720px">
    <div class="d-flex align-center mb-6">
      <v-icon :icon="mdiViewGridOutline" color="primary" size="28" class="mr-3" />
      <div>
        <h1 class="text-headline-medium mb-1">Select a workspace</h1>
        <p class="text-body-medium text-medium-emphasis mb-0">
          Pick the workspace you'd like to work in. Only workspaces you
          own or have been given a role on are listed.
        </p>
      </div>
    </div>

    <v-alert
      v-if="selectedWorkspace?.name"
      data-testid="workspace-current-hint"
      type="info"
      variant="tonal"
      density="compact"
      class="mb-4"
    >
      You're working in <strong>{{ selectedWorkspace.name }}</strong>.
      Continue, or pick another workspace.
    </v-alert>

    <v-card v-if="isLoading" class="pa-6 text-center">
      <v-progress-circular indeterminate color="primary" size="32" />
      <div class="text-body-small text-medium-emphasis mt-3">
        Loading workspaces…
      </div>
    </v-card>

    <v-card
      v-else-if="!availableWorkspaces.length"
      class="pa-6 text-center"
    >
      <v-icon :icon="mdiAlertOutline" color="warning" size="32" class="mb-2" />
      <div class="text-body-medium">
        You don't have access to any workspaces yet. Ask a workspace
        owner to add you as a collaborator, then reload this page.
      </div>
    </v-card>

    <v-list v-else class="rounded-lg elevation-1 pa-0" density="comfortable">
      <template v-for="(ws, idx) in availableWorkspaces" :key="ws.id">
        <v-list-item
          :title="ws.name"
          :active="isCurrent(ws)"
          :class="{ 'workspace-picker__item--current': isCurrent(ws) }"
          @click="onPick(ws.id)"
        >
          <template #prepend>
            <v-icon
              :icon="
                ws.isPrivate ? mdiLockOutline : mdiEarth
              "
              :color="isCurrent(ws) ? 'primary' : undefined"
            />
          </template>

          <template #subtitle>
            <span v-if="ws.owner?.name" class="text-body-small">
              Owned by {{ ws.owner.name }}
            </span>
          </template>

          <template #append>
            <div class="d-flex align-center ga-3">
              <v-tooltip
                location="top"
                :text="
                  canEdit(ws)
                    ? `You can edit data in this workspace (role: ${roleName(ws)})`
                    : `Read-only access (role: ${roleName(ws)})`
                "
              >
                <template #activator="{ props: tp }">
                  <v-chip
                    v-bind="tp"
                    :data-testid="`workspace-role-${ws.id}`"
                    size="x-small"
                    variant="tonal"
                    :color="canEdit(ws) ? 'primary' : 'grey-darken-1'"
                    :prepend-icon="canEdit(ws) ? mdiPencil : mdiEyeOutline"
                  >
                    {{ roleName(ws) }}
                  </v-chip>
                </template>
              </v-tooltip>
              <v-tooltip
                location="top"
                :text="datastreamCountTooltip(ws.id)"
              >
                <template #activator="{ props: tp }">
                  <v-chip
                    v-bind="tp"
                    size="x-small"
                    variant="tonal"
                    :color="
                      !datastreamCountsLoading && datastreamCount(ws.id) > 0
                        ? 'primary'
                        : 'grey-darken-1'
                    "
                    :prepend-icon="mdiChartTimelineVariant"
                  >
                    <template v-if="datastreamCountsLoading">…</template>
                    <template v-else>
                      {{ datastreamCount(ws.id).toLocaleString() }}
                    </template>
                  </v-chip>
                </template>
              </v-tooltip>
              <v-tooltip
                location="top"
                :text="qualifierCountTooltip(ws.id)"
              >
                <template #activator="{ props: tp }">
                  <v-chip
                    v-bind="tp"
                    size="x-small"
                    variant="tonal"
                    :color="
                      !qualifierCountsLoading && qualifierCount(ws.id) > 0
                        ? 'primary'
                        : 'grey-darken-1'
                    "
                    :prepend-icon="mdiFlagOutline"
                  >
                    <template v-if="qualifierCountsLoading">…</template>
                    <template v-else>
                      {{ qualifierCount(ws.id).toLocaleString() }}
                    </template>
                  </v-chip>
                </template>
              </v-tooltip>
              <v-btn
                :data-testid="`workspace-pick-${ws.id}`"
                size="small"
                variant="flat"
                color="primary"
                :append-icon="isCurrent(ws) ? mdiArrowRight : undefined"
                @click.stop="onPick(ws.id)"
              >
                {{ isCurrent(ws) ? 'Continue' : 'Select' }}
              </v-btn>
            </div>
          </template>
        </v-list-item>
        <v-divider v-if="idx < availableWorkspaces.length - 1" />
      </template>
    </v-list>
  </v-container>
</template>

<script setup lang="ts">
import {
  mdiAlertOutline,
  mdiArrowRight,
  mdiChartTimelineVariant,
  mdiEarth,
  mdiEyeOutline,
  mdiFlagOutline,
  mdiLockOutline,
  mdiPencil,
  mdiViewGridOutline,
} from '@mdi/js'
import { onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { useRouter, useRoute } from 'vue-router'
import { Datastream, ResultQualifier, type Workspace } from '@hydroserver/client'
import { useWorkspaceStore } from '@/store/workspaces'
import { useHydroServer } from '@/store/hydroserver'
import { useWorkspacePermissions } from '@/composables/useWorkspacePermissions'
import { nextLocation } from '@/router/nextLocation'

const router = useRouter()
const route = useRoute()
const store = useWorkspaceStore()
const { availableWorkspaces, selectedWorkspace, isLoading } = storeToRefs(store)
const { hs } = storeToRefs(useHydroServer())
const { roleName, canEdit } = useWorkspacePermissions()

const isCurrent = (ws: Workspace) => selectedWorkspace.value?.id === ws.id

// One unscoped listing bucketed by workspaceId is cheaper than N
// scoped listings: server RBAC already filters to visible datastreams.
const datastreamCounts = ref<Record<string, number>>({})
const datastreamCountsLoading = ref(true)

const datastreamCount = (workspaceId: string) =>
  datastreamCounts.value[workspaceId] ?? 0

const datastreamCountTooltip = (workspaceId: string) => {
  if (datastreamCountsLoading.value) return 'Counting datastreams…'
  const n = datastreamCount(workspaceId)
  return `${n.toLocaleString()} datastream${n === 1 ? '' : 's'} in this workspace`
}

const qualifierCounts = ref<Record<string, number>>({})
const qualifierCountsLoading = ref(true)

const qualifierCount = (workspaceId: string) =>
  qualifierCounts.value[workspaceId] ?? 0

const qualifierCountTooltip = (workspaceId: string) => {
  if (qualifierCountsLoading.value) return 'Counting qualifiers…'
  const n = qualifierCount(workspaceId)
  return `${n.toLocaleString()} result qualifier${n === 1 ? '' : 's'} defined in this workspace`
}

async function loadQualifierCounts() {
  qualifierCountsLoading.value = true
  try {
    const response = await hs.value.resultQualifiers.list({
      fetch_all: true,
    })
    const list = (response.ok ? response.data : []) as ResultQualifier[]
    const counts: Record<string, number> = {}
    for (const q of list) {
      const wsId = q.workspaceId
      if (!wsId) continue
      counts[wsId] = (counts[wsId] ?? 0) + 1
    }
    qualifierCounts.value = counts
  } catch (e) {
    console.error('Failed to load qualifier counts:', e)
    qualifierCounts.value = {}
  } finally {
    qualifierCountsLoading.value = false
  }
}

async function loadDatastreamCounts() {
  datastreamCountsLoading.value = true
  try {
    const response = await hs.value.datastreams.list({
      // Count only datastreams the QC app can open.
      type: ['timeSeriesCoverage'],
      fetch_all: true,
    })
    const list = (response.ok ? response.data : []) as Datastream[]
    const counts: Record<string, number> = {}
    for (const ds of list) {
      const wsId = ds.workspaceId
      if (!wsId) continue
      counts[wsId] = (counts[wsId] ?? 0) + 1
    }
    datastreamCounts.value = counts
  } catch (e) {
    console.error('Failed to load datastream counts:', e)
    datastreamCounts.value = {}
  } finally {
    datastreamCountsLoading.value = false
  }
}

onMounted(async () => {
  // Always refresh: server-side role changes should show up without a
  // hard reload. The "skip picker when a selection exists" redirect
  // lives in `router/guards.ts` so it fires before mount (otherwise
  // the picker flashes briefly on reload).
  await store.loadWorkspaces()

  void loadDatastreamCounts()
  void loadQualifierCounts()
})

function onPick(id: string) {
  if (!store.selectWorkspace(id)) return
  router.push(nextLocation(route.query.next))
}
</script>

<style scoped>
/* Vuetify's default `:active` v-list-item tint is too subtle on a long
   list. Strengthen with a primary-tinted background and left accent bar. */
.workspace-picker__item--current {
  background-color: rgba(var(--v-theme-primary), 0.1);
  position: relative;
}

.workspace-picker__item--current::before {
  content: '';
  position: absolute;
  left: 0;
  top: 0;
  bottom: 0;
  width: 3px;
  background-color: rgb(var(--v-theme-primary));
}
</style>
