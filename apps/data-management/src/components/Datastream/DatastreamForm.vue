<template>
  <v-card>
    <v-toolbar color="white">
      <v-card-title> {{ isEdit ? 'Edit' : 'Create' }} datastream </v-card-title>
      <v-spacer />
      <v-btn
        v-if="!isEdit"
        color="primary-darken-2"
        class="mr-4"
        variant="outlined"
        rounded="lg"
        @click="showTemplateModal = true"
        :prepend-icon="mdiImport"
        >Load template</v-btn
      >
    </v-toolbar>

    <v-dialog v-model="showTemplateModal" width="75rem">
      <DatastreamSelectorCard
        card-title="Use an existing datastream as a template"
        @selected-datastream="selectedDatastreamID = $event.id"
        @close="showTemplateModal = false"
      />
    </v-dialog>

    <v-divider />

    <v-form
      v-if="datastream"
      @submit.prevent="onSubmit"
      ref="myForm"
      v-model="valid"
      validate-on="input"
    >
      <v-row>
        <v-col cols="12" md="6">
          <v-card-title
            >Linked metadata
            <v-icon
              :icon="mdiHelpCircleOutline"
              size="x-small"
              class="ml-2"
              @click="showLinkedMetadataHelp = !showLinkedMetadataHelp"
            />
          </v-card-title>
          <v-card-text
            v-if="showLinkedMetadataHelp"
            class="text-medium-emphasis"
          >
            <small>
              Select the appropriate metadata to describe the datastream you are
              adding to the monitoring site. If you want to modify the values
              available in the drop down menus below, click the "+" button or
              visit the
              <router-link
                :to="{ path: '/workspaces', query: { section: 'metadata' } }"
              >
                Metadata tab of the Workspaces page.
              </router-link>
              Options in the drop down menus come from both metadata associated
              with the workspace as well as system level metadata managed by the
              system admin.
            </small>
          </v-card-text>

          <v-card-text>
            <v-autocomplete
              v-model="datastream.methodId"
              class="required-label"
              label="Select method"
              :items="methods"
              item-title="name"
              item-value="id"
              :rules="rules.required"
              no-data-text="No available methods"
              :prepend-inner-icon="mdiSignalVariant"
              density="compact"
              rounded="lg"
            >
              <template v-slot:item="{ props, item }">
                <!-- The tooltip sits inside the row: as its wrapper, it would replace
                     the ref the menu needs to measure row heights while scrolling. -->
                <v-list-item
                  v-bind="props"
                  :subtitle="
                    item.workspaceId == null
                      ? 'System variable'
                      : 'Workspace variable'
                  "
                  :class="
                    item.workspaceId == null ? 'bg-grey-lighten-5' : ''
                  "
                >
                  <v-tooltip
                    activator="parent"
                    :open-delay="500"
                    content-class="pa-0 ma-0 bg-transparent"
                  >
                    <InfoCard
                      :title="item.name"
                      :subtitle="{
                        label: 'Method type',
                        value: item.type,
                      }"
                      :items="[
                        { label: 'Description', value: item.description },
                        { label: 'Code', value: item.code },
                        { label: 'Definition', value: item.definition },
                        {
                          label: 'Sensor model manufacturer',
                          value: item.sensorModelManufacturer,
                        },
                        { label: 'Sensor model', value: item.sensorModel },
                        {
                          label: 'Sensor model definition',
                          value: item.sensorModelDefinition,
                        },
                      ]"
                      :isWorkspace="!!item.workspaceId"
                    />
                  </v-tooltip>
                </v-list-item>
              </template>

              <template
                v-slot:append
                v-if="
                  hasPermission(
                    PermissionResource.Method,
                    PermissionAction.Create,
                    workspace
                  )
                "
              >
                <v-icon
                  :icon="mdiPlus"
                  color="secondary-darken-2"
                  @click="showMethodModal = true"
                />
                <v-dialog v-model="showMethodModal" width="30rem">
                  <MethodFormCard
                    v-if="workspace"
                    :workspace-id="workspace.id"
                    @created="handleMetadataUploaded('methodId', $event)"
                    @close="showMethodModal = false"
                  />
                </v-dialog>
              </template>
            </v-autocomplete>

            <v-autocomplete
              v-model="datastream.observedPropertyId"
              label="Select observed property"
              :items="formattedObservedProperties"
              item-title="title"
              item-value="id"
              :rules="rules.required"
              no-data-text="No available properties"
              :prepend-inner-icon="mdiWaterThermometer"
              density="compact"
              rounded="lg"
              class="required-label mt-2"
            >
              <template v-slot:item="{ props, item }">
                <v-list-item
                  v-bind="props"
                  :subtitle="
                    item.workspaceId === null
                      ? 'System variable'
                      : 'Workspace variable'
                  "
                  :class="
                    item.workspaceId === null ? 'bg-grey-lighten-5' : ''
                  "
                >
                  <v-tooltip
                    activator="parent"
                    :open-delay="500"
                    content-class="pa-0 ma-0 bg-transparent"
                  >
                    <InfoCard
                      :title="item.name"
                      :subtitle="{ label: 'Code', value: item.code }"
                      :items="[
                        {
                          label: 'Definition',
                          value: item.definition,
                        },
                        {
                          label: 'Description',
                          value: item.description,
                        },
                        { label: 'Type', value: item.type },
                      ]"
                      :isWorkspace="!!item.workspaceId"
                    />
                  </v-tooltip>
                </v-list-item>
              </template>
              <template
                v-slot:append
                v-if="
                  hasPermission(
                    PermissionResource.ObservedProperty,
                    PermissionAction.Create,
                    workspace
                  )
                "
              >
                <v-icon
                  :icon="mdiPlus"
                  color="secondary-darken-2"
                  @click="showOPModal = true"
                />
                <v-dialog v-model="showOPModal" width="30rem">
                  <ObservedPropertyFormCard
                    v-if="workspace"
                    :workspace-id="workspace.id"
                    @created="
                      handleMetadataUploaded('observedPropertyId', $event)
                    "
                    @close="showOPModal = false"
                  />
                </v-dialog>
              </template>
            </v-autocomplete>

            <v-autocomplete
              v-model="datastream.unitId"
              label="Select unit"
              :items="units"
              item-title="name"
              item-value="id"
              :rules="rules.required"
              no-data-text="No available units"
              :prepend-inner-icon="mdiTapeMeasure"
              density="compact"
              rounded="lg"
              class="required-label mt-2"
            >
              <template #item="{ props, item }">
                <v-list-item
                  v-bind="props"
                  :subtitle="
                    item.workspaceId == null
                      ? 'System unit'
                      : 'Workspace unit'
                  "
                  :class="
                    item.workspaceId == null ? 'bg-grey-lighten-5' : ''
                  "
                >
                  <v-tooltip
                    activator="parent"
                    :open-delay="500"
                    content-class="pa-0 ma-0 bg-transparent"
                  >
                    <InfoCard
                      :title="item.name"
                      :subtitle="{ label: 'Symbol', value: item.symbol }"
                      :items="[
                        { label: 'Definition', value: item.definition },
                        { label: 'Type', value: item.type },
                      ]"
                      :isWorkspace="!!item.workspaceId"
                    />
                  </v-tooltip>
                </v-list-item>
              </template>

              <template
                #append
                v-if="
                  hasPermission(
                    PermissionResource.Unit,
                    PermissionAction.Create,
                    workspace
                  )
                "
              >
                <v-icon
                  :icon="mdiPlus"
                  color="secondary-darken-2"
                  @click="openUnitForm = true"
                />
                <v-dialog v-model="openUnitForm" width="30rem">
                  <UnitFormCard
                    v-if="workspace"
                    :workspace-id="workspace.id"
                    @created="handleMetadataUploaded('unitId', $event)"
                    @close="openUnitForm = false"
                  />
                </v-dialog>
              </template>
            </v-autocomplete>

            <v-autocomplete
              v-model="datastream.processingLevelId"
              label="Select processing level"
              :items="formattedProcessingLevels"
              item-title="title"
              item-value="id"
              :rules="rules.required"
              no-data-text="No available processing level"
              :prepend-inner-icon="mdiCheckCircle"
              density="compact"
              rounded="lg"
              class="required-label mt-2"
            >
              <template #item="{ props, item }">
                <v-list-item
                  v-bind="props"
                  :subtitle="
                    item.workspaceId == null
                      ? 'System level'
                      : 'Workspace level'
                  "
                  :class="
                    item.workspaceId == null ? 'bg-grey-lighten-5' : ''
                  "
                >
                  <v-tooltip
                    activator="parent"
                    :open-delay="500"
                    content-class="pa-0 ma-0 bg-transparent"
                  >
                    <InfoCard
                      :title="item.name"
                      :subtitle="{
                        label: 'Code',
                        value: item.code,
                      }"
                      :items="[
                        { label: 'Description', value: item.description },
                        { label: 'Definition', value: item.definition },
                      ]"
                      :isWorkspace="!!item.workspaceId"
                    />
                  </v-tooltip>
                </v-list-item>
              </template>

              <template
                #append
                v-if="
                  hasPermission(
                    PermissionResource.ProcessingLevel,
                    PermissionAction.Create,
                    workspace
                  )
                "
              >
                <v-icon
                  :icon="mdiPlus"
                  color="secondary-darken-2"
                  @click="showPLModal = true"
                />
                <v-dialog v-model="showPLModal" width="30rem">
                  <ProcessingLevelFormCard
                    v-if="workspace"
                    :workspace-id="workspace.id"
                    @created="
                      handleMetadataUploaded('processingLevelId', $event)
                    "
                    @close="showPLModal = false"
                  />
                </v-dialog>
              </template>
            </v-autocomplete>
          </v-card-text>
        </v-col>

        <v-col cols="12" md="6">
          <v-card-title>Time spacing</v-card-title>
          <v-card-text>
            <v-text-field
              v-model="datastream.timeAggregationInterval"
              class="required-label"
              label="Time aggregation interval"
              :rules="[
                ...rules.requiredNumber,
                () =>
                  datastream.timeAggregationIntervalUnit != null ||
                  'An interval must be selected.',
              ]"
              type="number"
              density="compact"
              rounded="lg"
              :prepend-inner-icon="mdiClockTimeThree"
            />

            <v-col
              cols="12"
              align="center"
              justify="center"
              class="no-wrap pt-0 mb-4"
            >
              <v-btn-toggle
                v-model="datastream.timeAggregationIntervalUnit"
                aria-label="Time aggregation unit"
                :items="timeUnits"
                variant="outlined"
                color="primary"
                density="compact"
                rounded="xl"
                divided
                mandatory
              >
                <v-btn v-for="unit in timeUnits" :value="unit">{{
                  unit
                }}</v-btn>
              </v-btn-toggle>
            </v-col>

            <v-text-field
              ref="intendedTimeSpacingRef"
              v-model="datastream.intendedTimeSpacing"
              label="Intended time spacing"
              :rules="[
                () =>
                  !datastream.intendedTimeSpacing ||
                  datastream.intendedTimeSpacingUnit != null ||
                  'Unit is required when a time spacing value is provided.',
              ]"
              type="number"
              density="compact"
              rounded="lg"
              :prepend-inner-icon="mdiTimer"
            />

            <v-col
              cols="12"
              align="center"
              justify="center"
              class="no-wrap pt-0"
            >
              <v-btn-toggle
                v-model="datastream.intendedTimeSpacingUnit"
                label="Intended time spacing unit"
                :items="timeUnits"
                variant="outlined"
                color="primary"
                density="compact"
                rounded="xl"
                @update:model-value="onSpacingUnitChange"
                divided
              >
                <v-btn v-for="unit in timeUnits" :value="unit">{{
                  unit
                }}</v-btn>
              </v-btn-toggle>
            </v-col>
          </v-card-text>
        </v-col>
      </v-row>

      <v-row>
        <v-col cols="12" md="6">
          <v-card-title>Datastream attributes</v-card-title>
          <v-card-text class="text-medium-emphasis">
            <small>
              For the following items, select an option or type your own. Note:
              the default selections won't be available if there is custom text
              in the field.
            </small>
          </v-card-text>
          <v-card-text class="pb-0">
            <v-combobox
              :items="vocabularyStore.sampledMediums"
              v-model="datastream.sampledMedium"
              class="required-label"
              label="Medium"
              :rules="rules.required"
              density="compact"
              rounded="xl"
              :prepend-inner-icon="mdiAirFilter"
            />

            <v-combobox
              :items="vocabularyStore.datastreamStatuses"
              v-model="datastream.status"
              label="Status"
              density="compact"
              rounded="xl"
              :prepend-inner-icon="mdiListStatus"
            />

            <v-combobox
              :items="vocabularyStore.aggregationStatistics"
              v-model="datastream.aggregationStatistic"
              class="required-label"
              label="Aggregation statistic"
              :rules="rules.requiredAndMaxLength255"
              density="compact"
              rounded="xl"
              :prepend-inner-icon="mdiTableColumn"
            />
          </v-card-text>

          <v-card-text class="text-medium-emphasis pt-2">
            <small>
              When observation data is missing a value, what should the default
              be?
            </small>
          </v-card-text>
          <v-card-text>
            <v-text-field
              v-model="datastream.noDataValue"
              class="required-label"
              label="No data value"
              :rules="rules.required"
              type="number"
              density="compact"
              rounded="lg"
              :prepend-inner-icon="mdiCircleOffOutline"
            />
          </v-card-text>
        </v-col>

        <v-col cols="12" md="6">
          <v-card-title class="d-flex align-center">
            Name and description
            <v-btn-icon
              :icon="mdiHelpCircleOutline"
              size="small"
              class="ml-2"
              title="How to name a datastream"
              aria-label="How to name a datastream"
              :aria-expanded="showNamingHelp"
              @click="showNamingHelp = !showNamingHelp"
            />
          </v-card-title>
          <v-card-text class="text-medium-emphasis">
            <small>
              Enter a name and description for this datastream. You can
              auto-fill the description after completing the rest of the form,
              then edit the generated text.
            </small>
          </v-card-text>

          <v-card-text>
            <v-text-field
              v-model="datastream.name"
              label="Datastream name"
              class="required-label"
              placeholder="Water Temp - 15 min, RAW"
              persistent-placeholder
              :rules="rules.requiredAndMaxLength255"
              density="compact"
              rounded="lg"
            />
            <p v-if="showNamingHelp" class="text-medium-emphasis">
              The name is displayed throughout HydroServer wherever a list of
              datastreams is presented. A good name is short and unique within
              the site. The recommended format is &lt;observed property&gt; -
              &lt;variant information if any&gt;, where the variant information
              provides details that distinguish this datastream from others at
              the same site, such as units, processing level, or time spacing.
              Examples include "Water Temp - 15 min, RAW" and "Discharge - Daily
              Mean". If you only have one Water Temp datastream or one Discharge
              datastream at this site, then no variant information is needed.
            </p>

            <v-textarea
              v-model="datastream.description"
              class="required-label mt-2"
              label="Datastream description"
              :rules="rules.requiredDescription"
              rounded="lg"
            />

            <v-row justify="end">
              <v-col cols="auto">
                <v-spacer />
                <v-btn
                  variant="text"
                  color="grey-darken-4"
                  :disabled="datastream.description === originalDescription"
                  @click="datastream.description = originalDescription"
                >
                  Revert
                </v-btn>
                <v-btn
                  color="primary-darken-2"
                  variant="outlined"
                  rounded="xl"
                  class="ml-2"
                  @click="datastream.description = generateDefaultDescription()"
                  >Auto-fill from form</v-btn
                >
              </v-col>
            </v-row>
          </v-card-text>
        </v-col>
      </v-row>

      <v-divider />

      <v-card-text v-if="saveError" class="pb-0">
        <v-alert type="error" variant="tonal" role="alert">
          {{ saveError }}
        </v-alert>
      </v-card-text>

      <v-card-actions>
        <v-spacer />
        <v-btn-cancel :disabled="saving" @click="emit('close')">
          Cancel
        </v-btn-cancel>
        <v-btn-dialog-action type="submit" class="my-4" :loading="saving"
          >{{ isEdit ? 'Update' : 'Create' }} datastream</v-btn-dialog-action
        >
      </v-card-actions>
    </v-form>
  </v-card>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, toRef } from 'vue'
import DatastreamSelectorCard from '@/components/Datastream/DatastreamSelectorCard.vue'
import MethodFormCard from '@/components/Metadata/MethodFormCard.vue'
import ObservedPropertyFormCard from '@/components/Metadata/ObservedPropertyFormCard.vue'
import UnitFormCard from '@/components/Metadata/UnitFormCard.vue'
import ProcessingLevelFormCard from '@/components/Metadata/ProcessingLevelFormCard.vue'
import { rules } from '@/utils/rules'
import { Snackbar } from '@/utils/notifications'
import { useMetadata } from '@/composables/useMetadata'
import { VForm } from 'vuetify/components'
import { useWorkspacePermissions } from '@/composables/useWorkspacePermissions'
import { useVocabularyStore } from '@/composables/useVocabulary'
import InfoCard from '../Metadata/InfoCard.vue'
import hs, {
  PermissionAction,
  PermissionResource,
  MonitoringSite,
  Datastream,
  Workspace,
} from '@hydroserver/client'
import {
  mdiAirFilter,
  mdiCheckCircle,
  mdiCircleOffOutline,
  mdiClockTimeThree,
  mdiHelpCircleOutline,
  mdiImport,
  mdiOpenInNew,
  mdiListStatus,
  mdiPlus,
  mdiSignalVariant,
  mdiTableColumn,
  mdiTapeMeasure,
  mdiTimer,
  mdiWaterThermometer,
} from '@mdi/js'

const emit = defineEmits(['close', 'updated', 'created'])

const props = defineProps({
  monitoringSite: { type: Object as () => MonitoringSite, required: true },
  workspace: { type: Object as () => Workspace, required: true },
  datastream: { type: Object as () => Datastream, required: false },
})

const vocabularyStore = useVocabularyStore()

const monitoringSite = ref<MonitoringSite>()
const datastream = ref<Datastream>(new Datastream(props.monitoringSite.id))

const timeUnits = ['seconds', 'minutes', 'hours', 'days']

const openUnitForm = ref(false)
const isEdit = ref(!!props.datastream?.id)
const showTemplateModal = ref(false)
const showMethodModal = ref(false)
const showPLModal = ref(false)
const showOPModal = ref(false)
const showLinkedMetadataHelp = ref(false)
const showNamingHelp = ref(false)

const valid = ref(false)
const myForm = ref<VForm>()
const selectedDatastreamID = ref('')
const intendedTimeSpacingRef = ref<VForm>()

const { hasPermission } = useWorkspacePermissions()

const {
  methods,
  units,
  observedProperties,
  processingLevels,
  formattedObservedProperties,
  formattedProcessingLevels,
  fetchMetadata,
} = useMetadata(toRef(props, 'workspace'))

const handleMetadataUploaded = async (dsKey: string, newId: string) => {
  await fetchMetadata(props.workspace.id)
  ;(datastream.value as any)[dsKey] = newId
}

const originalDescription = ref('')

const generateDefaultDescription = () => {
  const OP = observedProperties.value.find(
    (pl) => pl.id === datastream.value.observedPropertyId
  )?.name
  const PL = processingLevels.value.find(
    (pl) => pl.id === datastream.value.processingLevelId
  )?.name
  const methodName = methods.value.find(
    (pl) => pl.id === datastream.value.methodId
  )?.name
  const unitName = units.value.find(
    (pl) => pl.id === datastream.value.unitId
  )?.name
  return `A datastream of ${OP} at ${monitoringSite.value?.name} with processing level ${PL} and sampled medium ${datastream.value.sampledMedium} created using a method with name ${methodName} having units of ${unitName}`
}

watch(selectedDatastreamID, async () => {
  try {
    const fetchedDS = await hs.datastreams.getItem(selectedDatastreamID.value)
    if (!fetchedDS) return
    Object.assign(datastream.value, {
      ...datastream.value,
      methodId: fetchedDS.methodId,
      observedPropertyId: fetchedDS.observedPropertyId,
      processingLevelId: fetchedDS.processingLevelId,
      unitId: fetchedDS.unitId,
      timeAggregationIntervalUnit: fetchedDS.timeAggregationIntervalUnit,
      intendedTimeSpacingUnit: fetchedDS.intendedTimeSpacingUnit,
      name: fetchedDS.name,
      description: fetchedDS.description,
      sampledMedium: fetchedDS.sampledMedium,
      noDataValue: fetchedDS.noDataValue,
      aggregationStatistic: fetchedDS.aggregationStatistic,
      status: fetchedDS.status,
      timeAggregationInterval: fetchedDS.timeAggregationInterval,
      intendedTimeSpacing: fetchedDS.intendedTimeSpacing,
    })
  } catch (error) {
    console.error('Error loading datastream template', error)
  }
  await myForm.value?.validate()
})

function onSpacingUnitChange() {
  intendedTimeSpacingRef.value?.validate()
}

const saving = ref(false)
const saveError = ref('')

// Stays open when the server refuses, so the user can fix the problem or cancel.
async function onSubmit() {
  if (saving.value) return
  await myForm.value?.validate()
  if (!valid.value) return
  datastream.value.monitoringSiteId = props.monitoringSite.id
  const action = isEdit.value ? 'update' : 'create'
  saving.value = true
  saveError.value = ''
  try {
    const response = isEdit.value
      ? await hs.datastreams.update(datastream.value)
      : await hs.datastreams.create(datastream.value)
    if (!response.ok) {
      saveError.value = response.message || `Unable to ${action} datastream.`
      return
    }
    if (isEdit.value) emit('updated', datastream.value)
    else emit('created')
    emit('close')
  } catch (error) {
    console.error(`Error trying to ${action} datastream`, error)
    saveError.value = `Unable to ${action} datastream.`
  } finally {
    saving.value = false
  }
}

onMounted(async () => {
  try {
    if (isEdit.value) {
      datastream.value = props.datastream!
      originalDescription.value = datastream.value.description
    }
    monitoringSite.value = props.monitoringSite
  } catch (error) {
    Snackbar.error('Unable to fetch data from the API.')
    console.error('Error fetching datastream data from DB.', error)
  }
})
</script>
