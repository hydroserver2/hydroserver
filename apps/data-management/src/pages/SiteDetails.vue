<template>
  <div v-if="loaded && authorized" class="site-details-page">
    <v-row
      v-if="monitoringSite"
      class="site-details-header align-center gap-y-[0.35rem]"
    >
      <v-col
        cols="12"
        class="d-flex align-center flex-wrap justify-space-between gap-2 max-[600px]:flex-col max-[600px]:items-start"
      >
        <h1 class="site-details-title hs-heading ma-0">
          {{ monitoringSite.name }}
        </h1>

        <div
          class="flex items-center flex-wrap gap-2 max-[600px]:w-full max-[600px]:flex-col max-[600px]:items-stretch"
        >
          <HydroShareArchivalButton
            v-if="canEditMonitoringSite && hydroShareConnected"
          />

          <v-btn
            v-if="canEditMonitoringSite"
            variant="outlined"
            data-testid="site-access-control-button"
            @click="isAccessControlModalOpen = true"
          >
            Access control
          </v-btn>

          <v-btn
            v-if="canEditMonitoringSite"
            variant="outlined"
            color="secondary"
            data-testid="edit-site-button"
            @click="isRegisterModalOpen = true"
          >
            Edit site information
          </v-btn>

          <v-menu v-if="canEditMonitoringSite" location="bottom end">
            <template #activator="{ props: menuProps }">
              <v-btn
                v-bind="menuProps"
                color="primary"
                :prepend-icon="mdiCloudUploadOutline"
                :append-icon="mdiChevronDown"
                data-testid="stream-data-button"
              >
                Stream data
              </v-btn>
            </template>
            <v-list density="comfortable">
              <v-list-item
                :to="orchestrationIngestionRoute"
                :prepend-icon="mdiCogSyncOutline"
                title="Automated job orchestration"
                subtitle="Schedule recurring imports from a data connection"
              />
              <v-list-item
                :to="{ name: 'StreamingDataLoaderDownload' }"
                :prepend-icon="mdiDownloadBoxOutline"
                title="Streaming Data Loader"
                subtitle="Desktop app that streams local CSV files as they update"
              />
              <v-list-item
                :href="pythonClientGuideUrl"
                target="_blank"
                rel="noopener noreferrer"
                :prepend-icon="mdiLanguagePython"
                title="API via scripts"
                subtitle="Push observations with hydroserverpy or the REST API"
              />
            </v-list>
          </v-menu>

          <v-btn
            v-if="
              hasPermission(
                PermissionResource.MonitoringSite,
                PermissionAction.Delete
              )
            "
            color="red-darken-3"
            data-testid="delete-site-button"
            @click="openDeleteModal"
          >
            Delete site
          </v-btn>
        </div>

        <v-dialog
          v-model="isDeleteModalOpen"
          v-if="monitoringSite"
          :persistent="deletingSite"
          width="40rem"
        >
          <SiteDeleteModal
            :monitoringSite="monitoringSite"
            :deleting="deletingSite"
            :delete-error="deleteError"
            @switch-to-access-control="switchToAccessControlModal"
            @close="isDeleteModalOpen = false"
            @delete="onDeleteMonitoringSite"
          />
        </v-dialog>
        <v-dialog v-model="isAccessControlModalOpen" width="40rem">
          <SiteAccessControl
            @close="isAccessControlModalOpen = false"
            :monitoring-site-id="monitoringSiteId"
          />
        </v-dialog>
        <v-dialog v-model="isRegisterModalOpen" width="80rem">
          <SiteForm
            v-if="monitoringSite && isRegisterModalOpen"
            @close="onSiteFormClosed"
            :monitoring-site-id="monitoringSiteId"
            :workspace-id="monitoringSite.workspaceId"
          />
        </v-dialog>
      </v-col>
    </v-row>

    <div class="site-details-body">
      <div v-if="monitoringSite" class="site-details-layout">
        <section class="site-details-map" aria-label="Site location">
          <div class="h-80 w-full max-[960px]:h-72">
            <OpenLayersMap
              :monitoringSites="[monitoringSite]"
              startInSatellite
              class="h-full w-full"
            >
              <template #overlay>
                <v-card
                  v-if="!isMobile"
                  class="mb-2 ml-2 max-w-[18rem] bg-white/95 px-3 py-2"
                  elevation="4"
                >
                  <div class="hs-text-sm font-weight-medium mb-2">Location</div>
                  <div class="grid gap-1">
                    <div
                      v-for="detail in locationDetails"
                      :key="detail.label"
                      class="flex flex-col"
                    >
                      <span class="hs-text-2xs text-medium-emphasis">
                        {{ detail.label }}
                      </span>
                      <span class="hs-text-sm">{{ detail.value }}</span>
                    </div>
                  </div>
                </v-card>
              </template>
            </OpenLayersMap>
          </div>
          <div v-if="isMobile" class="px-3 py-2">
            <div class="hs-text-sm font-weight-medium mb-2">Location</div>
            <div class="grid gap-1">
              <div
                v-for="detail in locationDetails"
                :key="detail.label"
                class="flex flex-col"
              >
                <span class="hs-text-2xs text-medium-emphasis">
                  {{ detail.label }}
                </span>
                <span class="hs-text-sm">{{ detail.value }}</span>
              </div>
            </div>
          </div>
        </section>

        <aside class="site-details-aside" aria-label="About this site">
          <SitePhotoCarousel
            :photo="galleryPhoto"
            :index="galleryIndex"
            :total="galleryTotal"
            @open="openGalleryPhoto"
            @previous="stepPhotos(gallery, -1)"
            @next="stepPhotos(gallery, 1)"
            @view-all="showAllPhotos"
          />

          <v-card class="site-details-card" flat>
            <h2 class="site-details-card__title hs-text-md">
              Site information
            </h2>
            <dl class="site-details-facts hs-text-sm" data-testid="site-facts">
              <div
                class="site-details-facts__row site-details-facts__row--stacked"
              >
                <dt>Site UUID</dt>
                <dd class="site-details-facts__uuid">
                  <span class="hs-font-data">{{ monitoringSite.id }}</span>
                  <HsCopyButton
                    :value="monitoringSite.id"
                    :label="monitoringSite.name"
                    data-testid="copy-site-id"
                    @copied="Snackbar.success('Site UUID copied to clipboard')"
                    @error="Snackbar.error('Failed to copy site UUID')"
                  />
                </dd>
              </div>
              <div v-if="monitoringSite.code" class="site-details-facts__row">
                <dt>Site code</dt>
                <dd class="hs-font-data">{{ monitoringSite.code }}</dd>
              </div>
              <div v-if="monitoringSite.type" class="site-details-facts__row">
                <dt>Site type</dt>
                <dd>{{ monitoringSite.type }}</dd>
              </div>
              <div class="site-details-facts__row">
                <dt>Privacy</dt>
                <dd>
                  <v-chip
                    size="small"
                    variant="tonal"
                    :color="monitoringSite.isPrivate ? 'error' : 'success'"
                    :prepend-icon="
                      monitoringSite.isPrivate ? mdiLock : mdiLockOpenVariant
                    "
                    data-testid="site-privacy-chip"
                  >
                    {{ monitoringSite.isPrivate ? 'Private' : 'Public' }}
                  </v-chip>
                </dd>
              </div>
            </dl>
            <SiteDescription :text="monitoringSite.description" />
          </v-card>

          <!-- Was above the datastream list; kept in the same warning color. -->
          <v-card
            v-if="monitoringSite.dataDisclaimer"
            class="site-details-card"
            flat
            data-testid="site-data-disclaimer"
          >
            <h2 class="site-details-card__title hs-text-md">Data disclaimer</h2>
            <p class="site-details-disclaimer hs-text-md">
              {{ monitoringSite.dataDisclaimer }}
            </p>
          </v-card>

          <SiteTagList
            class="site-details-tags"
            :tags="monitoringSite.tags"
            :can-edit="canEditMonitoringSite"
            :monitoring-site-id="monitoringSite.id"
            :workspace-id="monitoringSite.workspaceId"
            @updated="onTagsUpdated"
          />
        </aside>

        <v-card class="site-details-tabs" flat>
          <v-tabs
            v-model="activeTab"
            color="primary"
            density="comfortable"
            show-arrows
            class="site-details-tabs__bar"
          >
            <v-tab value="datastreams" data-testid="site-tab-datastreams">
              Datastreams
              <v-chip
                v-if="datastreamCount !== null"
                size="x-small"
                variant="tonal"
                class="ml-2"
              >
                {{ datastreamCount }}
              </v-chip>
            </v-tab>
            <v-tab
              value="linked-resources"
              data-testid="site-tab-linked-resources"
            >
              Linked resources
              <v-chip
                v-if="linkedResourceCount !== null"
                size="x-small"
                variant="tonal"
                class="ml-2"
              >
                {{ linkedResourceCount }}
              </v-chip>
            </v-tab>
            <v-tab value="rating-curves" data-testid="site-tab-rating-curves">
              Rating curves
              <v-chip
                v-if="ratingCurveCount !== null"
                size="x-small"
                variant="tonal"
                class="ml-2"
              >
                {{ ratingCurveCount }}
              </v-chip>
            </v-tab>
          </v-tabs>

          <v-window v-model="activeTab" :touch="false">
            <v-window-item
              value="datastreams"
              :transition="false"
              :reverse-transition="false"
            >
              <div class="site-details-tabs__panel">
                <DatastreamTable
                  v-if="workspace"
                  :workspace="workspace"
                  :target-datastream-id="targetDatastreamId"
                  @datastream-count="datastreamCount = $event"
                />
              </div>
            </v-window-item>
            <v-window-item
              value="linked-resources"
              :transition="false"
              :reverse-transition="false"
            >
              <div class="site-details-tabs__panel">
                <SiteLinkedResourcesPanel
                  :monitoring-site-id="monitoringSiteId"
                  :can-edit="canEditMonitoringSite"
                  :active="activeTab === 'linked-resources'"
                  :show-photos-request="showPhotosRequest"
                  @changed="refreshResourceSummary"
                  @open-photo="openTablePhoto"
                />
              </div>
            </v-window-item>
            <v-window-item
              value="rating-curves"
              :transition="false"
              :reverse-transition="false"
            >
              <div class="site-details-tabs__panel">
                <RatingCurveTable
                  :monitoring-site-id="monitoringSiteId"
                  :workspace-id="monitoringSite.workspaceId"
                  :can-edit="canEditMonitoringSite"
                  @rating-curves-changed="ratingCurveCount = $event.length"
                />
              </div>
            </v-window-item>
          </v-window>
        </v-card>
      </div>
    </div>

    <v-dialog v-model="isPhotoViewerOpen" width="60rem" scrollable>
      <v-card v-if="viewerPhoto">
        <v-card-text
          :key="viewerPhoto.id"
          class="site-photo-viewer__body"
          role="region"
          aria-label="Photo and description"
          tabindex="0"
        >
          <div
            class="flex h-[32rem] w-full items-center justify-center bg-slate-900/90 max-[960px]:h-[24rem] max-[600px]:h-[18rem]"
          >
            <v-img :src="viewerPhoto.link" contain class="h-full w-full" />
          </div>
          <div class="site-photo-viewer__caption">
            <div
              class="site-photo-viewer__caption-header hs-text-sm text-medium-emphasis d-flex justify-space-between"
            >
              <span>{{ viewerPhoto.name }}</span>
              <span v-if="viewerTotal" class="flex-shrink-0">
                {{ viewerIndex + 1 }} of {{ viewerTotal }}
              </span>
            </div>
            <p
              v-if="viewerPhoto.description?.trim()"
              class="site-photo-viewer__description hs-text-sm"
            >
              {{ viewerPhoto.description }}
            </p>
          </div>
        </v-card-text>
        <v-card-actions class="site-photo-viewer__actions flex-wrap">
          <v-btn
            variant="outlined"
            :prepend-icon="mdiChevronLeft"
            :disabled="viewerTotal < 2"
            @click="stepPhotos(viewer, -1)"
          >
            Previous
          </v-btn>
          <v-btn
            variant="outlined"
            :append-icon="mdiChevronRight"
            :disabled="viewerTotal < 2"
            @click="stepPhotos(viewer, 1)"
          >
            Next
          </v-btn>
          <v-spacer />
          <v-btn-cancel @click="isPhotoViewerOpen = false">Close</v-btn-cancel>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
  <v-container v-else-if="loaded && !authorized">
    <h5 class="hs-text-md my-4">
      You are not authorized to view this private site.
    </h5>
  </v-container>
  <FullScreenLoader v-else />
</template>

<script setup lang="ts">
import { onMounted, computed, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useMonitoringSiteStore } from '@/store/monitoringSite'
import { storeToRefs } from 'pinia'
import hs, {
  PermissionAction,
  PermissionResource,
  Workspace,
  LinkedResource,
  type MonitoringSite,
} from '@hydroserver/client'
import router from '@/router/router'
import OpenLayersMap from '@/components/Maps/OpenLayersMap.vue'
import SiteForm from '@/components/Site/SiteForm.vue'
import SiteAccessControl from '@/components/Site/SiteAccessControl.vue'
import DatastreamTable from '@/components/Datastream/DatastreamTable.vue'
import SiteDeleteModal from '@/components/Site/SiteDeleteModal.vue'
import SitePhotoCarousel from '@/components/Site/SitePhotoCarousel.vue'
import SiteLinkedResourcesPanel from '@/components/Site/SiteLinkedResourcesPanel.vue'
import SiteTagList from '@/components/Site/SiteTagList.vue'
import SiteDescription from '@/components/Site/SiteDescription.vue'
import RatingCurveTable from '@/components/Orchestration/data-products/RatingCurveTable.vue'
import {
  HsCopyButton,
  HsFullScreenLoader as FullScreenLoader,
} from '@hydroserver/design-system/vue'
import { Snackbar } from '@/utils/notifications'
import { useWorkspacePermissions } from '@/composables/useWorkspacePermissions'
import { usePhotoPager } from '@/composables/usePhotoPager'
import { useHydroShare } from '@/composables/useHydroShare'
import { useHydroShareStore } from '@/store/hydroShare'
import HydroShareArchivalButton from '@/components/HydroShare/HydroShareArchivalButton.vue'
import {
  mdiChevronLeft,
  mdiChevronRight,
  mdiDownloadBoxOutline,
  mdiCloudUploadOutline,
  mdiChevronDown,
  mdiCogSyncOutline,
  mdiLanguagePython,
  mdiLock,
  mdiLockOpenVariant,
} from '@mdi/js'
import { useDisplay } from 'vuetify/lib/framework.mjs'

const pythonClientGuideUrl =
  'https://hydroserver2.github.io/hydroserver/user-guides/how-to/using-the-python-client.html'

const route = useRoute()
const monitoringSiteId = route.params.id.toString()
const targetDatastreamId = computed(() => {
  const param = route.query.datastream
  return Array.isArray(param) ? (param[0] ?? '') : `${param ?? ''}`
})

const siteTabs = ['datastreams', 'linked-resources', 'rating-curves'] as const
type SiteTab = (typeof siteTabs)[number]

// The selected tab lives in the URL (?tab=linked-resources) so views can be
// linked. Switching tabs replaces the URL rather than adding history, so Back
// leaves the page. Old ?tab=photos links still work, and a ?datastream= deep
// link always opens Datastreams.
const activeTab = computed<SiteTab>({
  get() {
    if (targetDatastreamId.value) return 'datastreams'
    const param = route.query.tab
    const value = Array.isArray(param) ? param[0] : param
    if (value === 'photos') return 'linked-resources'
    return siteTabs.includes(value as SiteTab)
      ? (value as SiteTab)
      : 'datastreams'
  },
  set(tab) {
    const { tab: _currentTab, datastream: _datastream, ...query } = route.query
    void router.replace({
      query: tab === 'datastreams' ? query : { ...query, tab },
    })
  },
})
const orchestrationIngestionRoute = computed(() => ({
  name: 'OrchestrationView',
  params: { view: 'ingestion' },
  query: {
    workspace_id: monitoringSite.value?.workspaceId,
    site_id: monitoringSiteId,
  },
}))
const linkedResourceCount = ref<number | null>(null)

type LinkedResourceQuery = NonNullable<
  Parameters<typeof hs.monitoringSites.getLinkedResources>[1]
>
const galleryQuery: LinkedResourceQuery = { type: ['Photo'], sortby: ['name'] }
const fetchPhoto = (
  query: LinkedResourceQuery,
  page: { offset: number; limit: number }
) =>
  hs.monitoringSites.getLinkedResources(monitoringSiteId, { ...query, ...page })
const gallery = usePhotoPager(fetchPhoto, galleryQuery)
const viewer = usePhotoPager(fetchPhoto, galleryQuery)
const {
  photo: galleryPhoto,
  index: galleryIndex,
  total: galleryTotal,
} = gallery
const { photo: viewerPhoto, index: viewerIndex, total: viewerTotal } = viewer

const showPhotosRequest = ref(0)
let resourceSummaryRequest = 0
const workspace = ref<Workspace>()

const {
  isConnectionEnabled: hydroShareEnabled,
  isConnected: hydroShareConnected,
} = useHydroShare()
const { hydroShareArchive } = storeToRefs(useHydroShareStore())

const { hasPermission } = useWorkspacePermissions(workspace)
const loaded = ref(false)
const authorized = ref(true)
const { monitoringSite } = storeToRefs(useMonitoringSiteStore())
const { xs } = useDisplay()
const isMobile = computed(() => xs.value)
const canEditMonitoringSite = computed(() =>
  hasPermission(PermissionResource.MonitoringSite, PermissionAction.Edit)
)

const isRegisterModalOpen = ref(false)
const isDeleteModalOpen = ref(false)
const deletingSite = ref(false)
const deleteError = ref('')
const isAccessControlModalOpen = ref(false)
// Fetched on load so the tab chip shows on every tab; DatastreamTable keeps it
// current as datastreams are added or removed. null hides the chip until known.
const datastreamCount = ref<number | null>(null)
const ratingCurveCount = ref<number | null>(null)
const isPhotoViewerOpen = ref(false)

const locationDetails = computed(() => {
  const location = monitoringSite.value
  if (!location) return []

  return [
    {
      label: 'Latitude',
      value: formatCoordinate(location.latitude),
    },
    {
      label: 'Longitude',
      value: formatCoordinate(location.longitude),
    },
    {
      label: 'State/province',
      value: formatLocationValue(location.adminArea1),
    },
    {
      label: 'County/district',
      value: formatLocationValue(location.adminArea2),
    },
    {
      label: 'Country',
      value: formatLocationValue(location.country),
    },
  ]
})

function openDeleteModal() {
  deleteError.value = ''
  isDeleteModalOpen.value = true
}

function switchToAccessControlModal() {
  isDeleteModalOpen.value = false
  isAccessControlModalOpen.value = true
}

async function refreshResourceSummary(photosChanged = true) {
  if (photosChanged) void gallery.refresh()
  const request = ++resourceSummaryRequest
  const res = await hs.monitoringSites
    .getLinkedResources(monitoringSiteId, { limit: 0 })
    .catch(() => null)
  const count = res?.ok ? res.meta?.numberMatched : undefined
  if (request === resourceSummaryRequest && typeof count === 'number')
    linkedResourceCount.value = count
}

function showAllPhotos() {
  showPhotosRequest.value++
  activeTab.value = 'linked-resources'
}

// limit=0 asks only for the total (meta.numberMatched), not the rows.
async function loadDatastreamCount() {
  const res = await hs.datastreams.list({
    monitoringSiteId: [monitoringSiteId],
    limit: 0,
  })
  const count = res.ok ? res.meta?.numberMatched : undefined
  // The table may have reported first; its count is just as current.
  if (typeof count === 'number' && datastreamCount.value === null) {
    datastreamCount.value = count
  }
}

async function loadRatingCurveCount() {
  const res = await hs.ratingCurves.listForMonitoringSite(monitoringSiteId, {
    limit: 0,
  })
  const count = res.ok ? res.meta?.numberMatched : undefined
  if (typeof count === 'number' && ratingCurveCount.value === null) {
    ratingCurveCount.value = count
  }
}

// Each tag saves on its own; keep the rest of the loaded site as it is.
function onTagsUpdated(updated: MonitoringSite) {
  if (monitoringSite.value) monitoringSite.value.tags = updated.tags ?? {}
}

function onSiteFormClosed() {
  isRegisterModalOpen.value = false
}

async function stepPhotos(pager: typeof gallery, delta: number) {
  await pager.step(delta)
  if (pager.error.value) Snackbar.error('Unable to load photo.')
}

function openGalleryPhoto() {
  if (!gallery.photo.value) return
  void viewer.open(
    galleryQuery,
    gallery.index.value,
    gallery.photo.value,
    gallery.total.value
  )
  isPhotoViewerOpen.value = true
}

function openTablePhoto(
  photo: LinkedResource,
  position: number,
  query: LinkedResourceQuery,
  count?: number
) {
  void viewer.open(query, position, photo, count)
  isPhotoViewerOpen.value = true
}

function formatCoordinate(value?: number | string | null) {
  if (value === null || value === undefined || value === '') return '-'
  if (typeof value === 'number') return value.toFixed(6)
  return value.toString()
}

function formatLocationValue(value?: string | number | null) {
  if (value === null || value === undefined || value === '') return '-'
  return value.toString()
}

async function onDeleteMonitoringSite() {
  if (deletingSite.value) return

  const fallbackError = 'Unable to delete the site. Please try again.'
  deletingSite.value = true
  deleteError.value = ''
  try {
    const response = await hs.monitoringSites.delete(monitoringSiteId)
    if (!response.ok) {
      deleteError.value = response.message || fallbackError
      return
    }
  } catch (error) {
    console.error('Error deleting monitoringSite', error)
    deleteError.value = fallbackError
    return
  } finally {
    deletingSite.value = false
  }

  isDeleteModalOpen.value = false
  await router.push('/browse')
}

onMounted(async () => {
  void loadRatingCurveCount().catch((error) =>
    console.error('Error fetching rating curves from DB', error)
  )
  void refreshResourceSummary()
  // The Datastreams tab reports its own count with its first page.
  if (activeTab.value !== 'datastreams')
    void loadDatastreamCount().catch((error) =>
      console.error('Error fetching datastream count', error)
    )

  const monitoringSiteResponse = await hs.monitoringSites
    .getItem(monitoringSiteId, {
      properties: [
        'id',
        'workspaceId',
        'name',
        'description',
        'type',
        'code',
        'tags',
        'latitude',
        'longitude',
        'elevationM',
        'elevationDatum',
        'adminArea1',
        'adminArea2',
        'country',
        'isPrivate',
        'dataDisclaimer',
      ].join(','),
    })
    .catch((error: any) => {
      if (parseInt(error.status) === 403) authorized.value = false
      else console.error('Error fetching monitoringSite', error)

      return null
    })

  monitoringSite.value = monitoringSiteResponse ?? undefined
  try {
    workspace.value =
      (await hs.workspaces.getItem(monitoringSite.value!.workspaceId)) ??
      undefined
  } catch (error) {
    console.error('Error fetching workspace', error)
  }
  hydroShareArchive.value = null
  loaded.value = true
})
</script>

<style scoped>
/* Like Workspaces and Job Orchestration: the page fills the space under the
   navbar and only the body scrolls, so the navbar and title stay full width
   above the scroll bar. */
.site-details-page {
  --site-details-page-gutter: var(--hs-space-24);
  display: flex;
  flex-direction: column;
  height: calc(100dvh - var(--v-layout-top, 0px) - var(--v-layout-bottom, 0px));
  overflow: hidden;
}

.site-details-header {
  /* .v-row defaults to flex: 1 1 auto, which would split the height with the body. */
  flex: 0 0 auto;
  margin: 0;
  padding: var(--hs-space-16) var(--site-details-page-gutter);
  background: var(--hs-surface);
  border-bottom: 1px solid var(--hs-border);
}

.site-details-header > .v-col {
  padding: 0;
}

.site-details-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
}

/* Basis 0 so the stacked phone header (flex-direction: column) doesn't turn
   the basis into a fixed height; min-width makes the buttons wrap on desktop. */
.site-details-title {
  flex: 1 1 0%;
  min-width: min(100%, 20rem);
  overflow-wrap: anywhere;
}

.site-details-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--hs-space-16);
  margin: var(--hs-space-16) var(--site-details-page-gutter);
}

@media (width < 960px) {
  .site-details-layout {
    reading-flow: grid-rows;
  }

  .site-details-aside {
    display: contents;
  }

  .site-details-tags {
    order: 1;
  }
}

/* Desktop keeps the site context together in the left column. */
@media (min-width: 960px) {
  .site-details-layout {
    grid-template-columns: minmax(18rem, 22rem) minmax(0, 1fr);
    grid-template-rows: auto 1fr;
    grid-template-areas:
      'aside map'
      'aside tabs';
    gap: var(--hs-space-16) var(--hs-space-24);
  }

  .site-details-aside {
    grid-area: aside;
    align-self: start;
    display: flex;
    flex-direction: column;
    gap: var(--hs-space-16);
    min-width: 0;
  }

  .site-details-map {
    grid-area: map;
  }

  .site-details-tabs {
    grid-area: tabs;
  }
}

.site-details-map {
  min-width: 0;
  overflow: hidden;
  border: 1px solid var(--hs-border);
  border-radius: var(--hs-radius-md);
}

.site-details-tabs {
  align-self: start;
  min-width: 0;
  border: 1px solid var(--hs-border);
}

.site-details-tabs__bar {
  border-bottom: 1px solid var(--hs-border);
}

.site-details-tabs__panel {
  padding: var(--hs-space-16);
}

.site-details-card {
  border: 1px solid var(--hs-border);
}

.site-details-card__title {
  margin: 0;
  padding: var(--hs-space-10) var(--hs-space-16);
  border-bottom: 1px solid var(--hs-border);
}

.site-details-disclaimer {
  margin: 0;
  padding: var(--hs-space-12) var(--hs-space-16);
  color: var(--hs-error);
  white-space: pre-line;
  overflow-wrap: anywhere;
}

.site-photo-viewer__body {
  padding: 0;
}

.site-photo-viewer__caption {
  padding: var(--hs-space-16);
}

.site-photo-viewer__caption-header {
  gap: var(--hs-space-16);
}

.site-photo-viewer__description {
  margin: var(--hs-space-4) 0 0;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.site-photo-viewer__actions {
  gap: var(--hs-space-8);
  padding: var(--hs-space-4) var(--hs-space-16) var(--hs-space-16);
}

/* Label/value rows; the UUID gets its own full-width line so it never wraps. */
.site-details-facts {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--hs-space-8) var(--hs-space-16);
  margin: 0;
  padding: var(--hs-space-12) var(--hs-space-16);
  border-bottom: 1px solid var(--hs-border);
}

.site-details-facts__row {
  display: contents;
}

.site-details-facts__row dt {
  color: var(--hs-text-secondary);
}

.site-details-facts__row dd {
  margin: 0;
  min-width: 0;
  overflow-wrap: anywhere;
}

.site-details-facts__row--stacked dt,
.site-details-facts__row--stacked dd {
  grid-column: 1 / -1;
}

.site-details-facts__row--stacked dd {
  margin-top: calc(-1 * var(--hs-space-8));
}

.site-details-facts__uuid {
  display: flex;
  align-items: center;
  gap: var(--hs-space-4);
}

/* Phones keep normal page scrolling: a pinned header would take too much of
   the small screen. */
@media (max-width: 700px) {
  .site-details-page {
    --site-details-page-gutter: var(--hs-space-16);
    height: auto;
    overflow: visible;
  }

  .site-details-header {
    padding-block: var(--hs-space-12);
  }

  .site-details-body {
    overflow: visible;
  }
}
</style>
