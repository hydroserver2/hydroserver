<template>
  <v-card class="site-form-card">
    <v-card-title class="hs-subheading">
      {{ monitoringSiteId ? 'Edit site' : 'Create site' }}
    </v-card-title>
    <v-form
      class="site-form"
      ref="myForm"
      v-model="valid"
      validate-on="blur"
      @submit.prevent="uploadMonitoringSite"
      enctype="multipart/form-data"
    >
      <div class="site-form-content">
        <slot name="workspace" />
        <div class="flex-shrink-0" style="height: 20rem">
          <OpenLayersMap
            v-if="loaded"
            singleMarkerMode
            :start-in-satellite="!!monitoringSiteId"
            @location-clicked="onMapLocationClicked"
            :monitoringSites="monitoringSiteId ? [monitoringSite] : []"
          />
        </div>
        <v-divider />

        <v-card-text class="text-medium-emphasis d-flex align-center">
          <v-icon :icon="mdiInformation" class="mr-1" />
          <small>
            Click on the map to
            {{ monitoringSiteId ? 'edit' : 'populate' }}
            site location data.
          </small>
        </v-card-text>

        <v-card-text>
          <v-row>
            <v-col cols="12" md="6">
              <h6 class="hs-text-md my-4">Site information</h6>
              <v-row>
                <v-col cols="12"
                  ><v-text-field
                    label="Site code *"
                    v-model="monitoringSite.code"
                    :rules="rules.requiredCode"
                /></v-col>
                <v-col cols="12"
                  ><v-text-field
                    label="Site name *"
                    v-model="monitoringSite.name"
                    :rules="rules.requiredAndMaxLength200"
                /></v-col>
                <v-col cols="12"
                  ><v-textarea
                    label="Site description *"
                    rows="7"
                    v-model="monitoringSite.description"
                    :rules="rules.requiredDescription"
                /></v-col>
                <v-col cols="12">
                  <v-combobox
                    label="Select site type *"
                    :items="vocabularyStore.monitoringSiteTypes"
                    v-model="monitoringSite.type"
                    :rules="rules.required"
                  />
                </v-col>
              </v-row>
            </v-col>
            <v-col cols="12" md="6" class="site-form-location">
              <h6 class="hs-text-md my-4">Site location</h6>
              <v-row>
                <v-col cols="12" sm="6">
                  <v-text-field
                    label="Latitude *"
                    v-model="monitoringSite.latitude"
                    type="number"
                    :rules="[
                      ...rules.requiredNumber,
                      ...rules.maxLength(22),
                      ...rules.greaterThanOrEqualTo(-90),
                      ...rules.lessThanOrEqualTo(90),
                    ]"
                    validate-on="input"
                /></v-col>
                <v-col cols="12" sm="6"
                  ><v-text-field
                    label="Longitude *"
                    v-model="monitoringSite.longitude"
                    type="number"
                    :rules="[
                      ...rules.requiredNumber,
                      ...rules.maxLength(22),
                      ...rules.greaterThanOrEqualTo(-180),
                      ...rules.lessThanOrEqualTo(180),
                    ]"
                    validate-on="input"
                /></v-col>
                <v-col cols="12" sm="6"
                  ><v-text-field
                    label="Elevation (m)"
                    v-model="monitoringSite.elevationM"
                    type="number"
                    :rules="
                      monitoringSite.elevationM === '' ||
                      monitoringSite.elevationM == null
                        ? []
                        : [
                            ...rules.requiredNumber,
                            ...rules.maxLength(22),
                            ...rules.lessThan(1000000),
                            ...rules.greaterThan(-1000000),
                          ]
                    "
                    validate-on="input"
                /></v-col>
                <v-col cols="12" sm="6">
                  <v-text-field
                    label="State/province/region"
                    v-model="monitoringSite.adminArea1"
                    :rules="monitoringSite.adminArea1 ? rules.name : []"
                  />
                </v-col>
                <v-col cols="12" sm="6">
                  <v-text-field
                    label="County/district"
                    v-model="monitoringSite.adminArea2"
                    :rules="monitoringSite.adminArea2 ? rules.name : []"
                  />
                </v-col>
                <v-col cols="12" sm="6">
                  <v-autocomplete
                    label="Country"
                    :items="countries"
                    :item-title="countryTitle"
                    item-value="code"
                    clearable
                    v-model="monitoringSite.country"
                  >
                    <template v-slot:selection="{ item, index }">
                      <span>{{ monitoringSite.country }}</span>
                    </template></v-autocomplete
                  >
                </v-col>
              </v-row>
              <v-row no-gutters class="pt-2">
                <!-- The switch track overhangs its box by 4px; ps-1 lines it up with the fields. -->
                <v-col class="ps-1">
                  <v-switch
                    v-model="includeDataDisclaimer"
                    color="primary"
                    hide-details
                    label="Include a data disclaimer for this site"
                  ></v-switch>
                </v-col>
              </v-row>
              <v-row
                v-if="includeDataDisclaimer"
                no-gutters
                class="site-form-disclaimer"
              >
                <v-col>
                  <v-textarea
                    v-model="monitoringSite.dataDisclaimer"
                    color="primary"
                  ></v-textarea>
                </v-col>
              </v-row>
            </v-col>
          </v-row>
        </v-card-text>
      </div>
      <v-card-actions class="site-form-actions">
        <v-alert
          v-if="saveError"
          type="error"
          variant="tonal"
          density="compact"
          role="alert"
          class="site-form-error"
        >
          {{ saveError }}
        </v-alert>
        <v-spacer></v-spacer>
        <v-btn-cancel :disabled="saving" @click="closeDialog">Cancel</v-btn-cancel>
        <v-btn-dialog-action :loading="saving" @click="uploadMonitoringSite">
          Save
        </v-btn-dialog-action>
      </v-card-actions>
    </v-form>
  </v-card>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref, watch } from 'vue'
import OpenLayersMap from '@/components/Maps/OpenLayersMap.vue'
import { useMonitoringSiteStore } from '@/store/monitoringSite'
import { VForm } from 'vuetify/components'
import { rules } from '@/utils/rules'
import { storeToRefs } from 'pinia'
import countryList from 'country-list'
import { useVocabularyStore } from '@/composables/useVocabulary'
import hs, { MonitoringSite } from '@hydroserver/client'
import { mdiInformation } from '@mdi/js'

const countries = ref<{ name: string; code: string }[]>([])
const countryTitle = (item: { name: string; code: string } | undefined) => {
  if (item && item.code && item.name) return `${item.code} - ${item.name}`
  return ''
}

const { monitoringSite: storedMonitoringSite } = storeToRefs(useMonitoringSiteStore())
const vocabularyStore = useVocabularyStore()

const props = defineProps({
  monitoringSiteId: String,
  workspaceId: { type: String, required: true },
})
const emit = defineEmits(['close', 'site-created'])
let loaded = ref(false)
const valid = ref(false)
const myForm = ref<VForm>()
const monitoringSite = reactive<MonitoringSite>(new MonitoringSite())
const includeDataDisclaimer = ref(monitoringSite.dataDisclaimer !== '')

function cloneMonitoringSite(source?: MonitoringSite) {
  const clonedMonitoringSite = source ? JSON.parse(JSON.stringify(source)) : {}
  Object.assign(monitoringSite, new MonitoringSite(), clonedMonitoringSite)
}

watch(
  () => includeDataDisclaimer.value,
  (newVal) => {
    if (newVal && !monitoringSite.dataDisclaimer) {
      monitoringSite.dataDisclaimer =
        'WARNING: These data may be provisional and subject to revision. The data are released under the condition that the data collectors may not be held liable for any damages resulting from their use.'
    }
  }
)

async function populateMonitoringSite() {
  cloneMonitoringSite(storedMonitoringSite.value)
  if (monitoringSite.latitude && monitoringSite.longitude) loaded.value = true
}

function closeDialog() {
  saveError.value = ''
  if (props.monitoringSiteId) cloneMonitoringSite(storedMonitoringSite.value)
  else cloneMonitoringSite()
  includeDataDisclaimer.value = !!monitoringSite.dataDisclaimer
  emit('close')
}

const saving = ref(false)
const saveError = ref('')

// Stays open when the server refuses, so the user can fix the problem or cancel.
async function uploadMonitoringSite() {
  if (saving.value) return
  await myForm.value?.validate()
  if (!valid.value) return
  if (!includeDataDisclaimer.value) monitoringSite.dataDisclaimer = ''

  monitoringSite.workspaceId = props.workspaceId
  const action = props.monitoringSiteId ? 'update' : 'create'
  saving.value = true
  saveError.value = ''
  try {
    // Tags are edited one at a time on the site page, so the form leaves them out.
    const { tags: _tags, ...siteFields } = monitoringSite
    const response = props.monitoringSiteId
      ? await hs.monitoringSites.update(siteFields)
      : await hs.monitoringSites.create(monitoringSite)
    if (!response.ok) {
      saveError.value = response.message || `Unable to ${action} site.`
      return
    }
    storedMonitoringSite.value = response.data
    if (!props.monitoringSiteId) emit('site-created')
    closeDialog()
  } catch (error) {
    console.error(`Error trying to ${action} site`, error)
    saveError.value = `Unable to ${action} site.`
  } finally {
    saving.value = false
  }
}

function onMapLocationClicked(locationData: MonitoringSite) {
  monitoringSite.latitude = locationData.latitude
  monitoringSite.longitude = locationData.longitude
  monitoringSite.elevationM = locationData.elevationM
  monitoringSite.adminArea1 = locationData.adminArea1
  monitoringSite.adminArea2 = locationData.adminArea2
  monitoringSite.country = locationData.country
}

onMounted(async () => {
  countries.value = countryList.getData()
  if (props.monitoringSiteId) {
    await populateMonitoringSite()
    includeDataDisclaimer.value = !!monitoringSite.dataDisclaimer
  } else {
    cloneMonitoringSite()
    loaded.value = true
  }
})

</script>

<style scoped>
.site-form-card {
  max-height: 100%;
  overflow: hidden !important;
}

.site-form-card > .v-card-title,
.site-form-actions {
  flex-shrink: 0;
}

.site-form {
  display: flex;
  min-height: 0;
  flex-direction: column;
}

.site-form-content {
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

/* Side by side, the disclaimer box stretches to the bottom of the left
   column so the two halves of the form end on the same line. */
@media (min-width: 960px) {
  .site-form-location {
    display: flex;
    flex-direction: column;
  }

  /* v-row grows by default; keep the location fields at their natural
     spacing so only the disclaimer box stretches. */
  .site-form-location > .v-row {
    flex: 0 0 auto;
  }

  .site-form-location > .site-form-disclaimer {
    flex: 1 1 auto;
  }

  .site-form-disclaimer > .v-col {
    display: flex;
    flex-direction: column;
  }

  .site-form-disclaimer :deep(.v-textarea) {
    flex: 1 1 auto;
    grid-template-rows: 1fr auto;
  }

  .site-form-disclaimer :deep(.v-input__control),
  .site-form-disclaimer :deep(.v-field) {
    height: 100%;
  }
}

.site-form-actions {
  border-top: 1px solid var(--hs-border);
  background: var(--hs-surface);
  padding: var(--hs-space-12) var(--hs-space-16);
}

.site-form-error {
  flex: 1 1 auto;
  margin-inline-end: var(--hs-space-8);
}
</style>
