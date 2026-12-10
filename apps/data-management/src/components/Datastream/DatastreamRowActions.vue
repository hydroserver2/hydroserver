<template>
  <div class="datastream-row-actions">
    <v-tooltip
      v-if="
        hasPermission(
          PermissionResource.Datastream,
          PermissionAction.Edit,
          workspace
        )
      "
      bottom
      :open-delay="500"
      content-class="pa-0 ma-0 bg-transparent"
    >
      <template #activator="{ props: tooltipProps }">
        <v-btn-icon
          v-bind="tooltipProps"
          :icon="datastream.isRestricted ? mdiFileRemove : mdiFileEyeOutline"
          size="small"
          :color="datastream.isRestricted ? 'error' : 'success'"
          :data-testid="`data-restriction-toggle-${datastream.id}`"
          :aria-label="`${datastream.isRestricted ? 'Allow' : 'Restrict'} data download`"
          @click="emit('action', 'restrict')"
        />
      </template>
      <VisibilityTooltipCard
        title="Data download is currently"
        :items="[
          {
            label: 'Clicking this will',
            value: datastream.isRestricted
              ? 'Allow guests of your site to download and query data for this datastream.'
              : 'Restrict data download and query for this datastream. Its metadata, observation count, and time range stay public, but only you and collaborators with permission to view observations can get the data.',
          },
        ]"
        :is-visible="!datastream.isRestricted"
        :status-labels="['Allowed', 'Restricted']"
      />
    </v-tooltip>

    <v-tooltip
      v-if="
        hasPermission(
          PermissionResource.Datastream,
          PermissionAction.Edit,
          workspace
        )
      "
      bottom
      :open-delay="500"
      content-class="pa-0 ma-0 bg-transparent"
    >
      <template #activator="{ props: tooltipProps }">
        <v-btn-icon
          v-bind="tooltipProps"
          :icon="datastream.isPrivate ? mdiLock : mdiLockOpenVariant"
          size="small"
          :color="datastream.isPrivate ? 'error' : 'success'"
          :data-testid="`datastream-privacy-toggle-${datastream.id}`"
          :aria-label="`Make datastream ${datastream.isPrivate ? 'public' : 'private'}`"
          @click="emit('action', 'privacy')"
        />
      </template>
      <VisibilityTooltipCard
        title="Datastream is currently"
        :items="[
          {
            label: 'Clicking this will',
            value: datastream.isPrivate
              ? 'Make this datastream and all its metadata and observations publicly visible.'
              : 'Hide this datastream from guests of your site along with all its metadata and observations.',
          },
        ]"
        :is-visible="!datastream.isPrivate"
      />
    </v-tooltip>

    <v-tooltip
      v-if="
        !canViewData
      "
      bottom
      :open-delay="100"
    >
      <template #activator="{ props: tooltipProps }">
        <v-icon
          v-bind="tooltipProps"
          :icon="mdiLock"
          color="error"
        />
      </template>
      <span>
        Data download and query are restricted for this
        datastream.
      </span>
    </v-tooltip>

    <v-menu v-else>
      <template #activator="{ props: menuProps }">
        <v-btn-icon
          v-bind="menuProps"
          :icon="mdiDotsVertical"
          size="small"
          :aria-label="`Actions for ${datastreamName}`"
          :data-testid="`datastream-actions-${datastream.id}`"
        />
      </template>
      <v-list>
        <v-list-item
          v-if="
            !hideEditAndDelete &&
            hasPermission(
              PermissionResource.Datastream,
              PermissionAction.Edit,
              workspace
            )
          "
          :prepend-icon="mdiPencil"
          title="Edit datastream metadata"
          :data-testid="`edit-datastream-${datastream.id}`"
          @click="emit('action', 'edit')"
        />
        <v-list-item
          v-if="
            !hideEditAndDelete &&
            hasPermission(
              PermissionResource.Datastream,
              PermissionAction.Delete,
              workspace
            )
          "
          :prepend-icon="mdiTrashCanOutline"
          title="Delete datastream"
          :data-testid="`delete-datastream-${datastream.id}`"
          @click="emit('action', 'delete')"
        />
        <v-list-item
          v-if="
            hasPermission(
              PermissionResource.Observation,
              PermissionAction.Delete,
              workspace
            )
          "
          :prepend-icon="mdiTrashCanOutline"
          title="Delete data from datastream"
          :data-testid="`delete-datastream-data-${datastream.id}`"
          @click="emit('action', 'delete-data')"
        />
        <v-list-item
          v-if="!isProfile"
          :prepend-icon="mdiChartLine"
          title="Visualize data"
          :data-testid="`visualize-datastream-${datastream.id}`"
          :to="{
            name: 'VisualizeData',
            query: {
              sites: datastream.monitoringSiteId,
              datastreams: datastream.id,
            },
          }"
        />
        <v-list-item
          v-if="canOpenQcEditor"
          :prepend-icon="mdiShieldCheckOutline"
          title="Open in QC editor"
          :data-testid="`qc-edit-datastream-${datastream.id}`"
          :href="qcEditHref"
        />
        <v-list-item
          :prepend-icon="mdiDownload"
          title="Download data"
          :data-testid="`download-datastream-${datastream.id}`"
          @click="emit('action', 'download')"
        />
      </v-list>
    </v-menu>
  </div>
</template>

<script lang="ts">
export type DatastreamAction =
  'restrict' | 'privacy' | 'edit' | 'delete' | 'delete-data' | 'download'
</script>

<script setup lang="ts">
import { computed, toRef } from 'vue'
import {
  PermissionAction,
  PermissionResource,
  type Datastream,
  type Workspace,
} from '@hydroserver/client'
import {
  mdiChartLine,
  mdiDotsVertical,
  mdiDownload,
  mdiFileEyeOutline,
  mdiFileRemove,
  mdiLock,
  mdiLockOpenVariant,
  mdiPencil,
  mdiShieldCheckOutline,
  mdiTrashCanOutline,
} from '@mdi/js'
import VisibilityTooltipCard from '@/components/Datastream/VisibilityTooltipCard.vue'
import { useWorkspacePermissions } from '@/composables/useWorkspacePermissions'
import { buildQcEditUrl } from '@/utils/qcLinks'

const props = defineProps<{
  datastream: Datastream
  workspace: Workspace
  // The details view has its own buttons for these.
  hideEditAndDelete?: boolean
}>()
const emit = defineEmits<{ action: [action: DatastreamAction] }>()

const { hasPermission } = useWorkspacePermissions(toRef(props, 'workspace'))

const datastreamName = computed(
  () => props.datastream.name?.trim() || 'Unnamed datastream'
)
const canObservations = (action: PermissionAction) =>
  hasPermission(PermissionResource.Observation, action, props.workspace)
const canViewData = computed(
  () => !props.datastream.isRestricted || canObservations(PermissionAction.View)
)
// Profile datastreams can't be visualized or quality controlled yet.
const isProfile = computed(() => props.datastream.type === 'profileCoverage')
const canOpenQcEditor = computed(
  () =>
    !isProfile.value &&
    (canObservations(PermissionAction.Edit) ||
      canObservations(PermissionAction.Create))
)
const qcEditHref = computed(() =>
  buildQcEditUrl({
    workspaceId: props.workspace.id,
    datastreamId: props.datastream.id,
  })
)
</script>

<style scoped>
.datastream-row-actions {
  display: flex;
  gap: var(--hs-space-2);
  align-items: center;
}
</style>
