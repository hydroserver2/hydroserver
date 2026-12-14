import { LogicalOperation, Operator, TimeUnit } from '@uwrl/qc-utils'
import { defineStore } from 'pinia'
import { computed, ref, shallowRef, watch } from 'vue'
import { useDataVisStore } from '@/store/dataVisualization'
import { useOperationParamsStore } from '@/store/operationParams'

/**
 * Map the datastream's `intendedTimeSpacingUnit` (plural English words
 * stored on the server) to the `TimeUnit` enum key used by the gap /
 * fill / shift selectors in this app (`SECOND`, `MINUTE`, `HOUR`,
 * `DAY`). Returns `null` for unrecognised or missing units so callers
 * can leave the user's previous default untouched.
 */
export const timeSpacingUnitToTimeUnitKey = (
  unit: string | null | undefined
): string | null => {
  switch (unit) {
    case 'seconds':
      return 'SECOND'
    case 'minutes':
      return 'MINUTE'
    case 'hours':
      return 'HOUR'
    case 'days':
      return 'DAY'
    default:
      return null
  }
}

export enum InterpolationMethods {
  LINEAR = 'LINEAR',
}

export enum DriftCorrectionMethods {
  LINEAR = 'LINEAR',
}

export enum DrawerType {
  Edit = 'Edit',
  Select = 'Select',
  None = '',
}

export type View = DrawerType.Edit | DrawerType.Select

export const useUIStore = defineStore('userInterface', () => {
  // Navigation Drawer
  const selectedDrawer = ref<DrawerType>(DrawerType.Select)
  const isDrawerOpen = ref(true)

  // View
  const currentView = ref<View>(DrawerType.Select)

  // Operation panel: which operation's details are shown in the right
  // sidebar below the edit history. `null` means no panel is open.
  const selectedOperation = ref<string | null>(null)

  // Selection view content
  const cardHeight = ref(40)
  const tableHeight = ref(35)

  /** Switch layouts. Neither view owns the edit session, so this only moves
   *  the chrome: the target, its session and its working copy stay put. */
  const showView = (view: View) => {
    currentView.value = view
    selectedDrawer.value = view
    isDrawerOpen.value = true
  }

  const onRailItemClicked = (title: DrawerType) => {
    if (selectedDrawer.value === title) isDrawerOpen.value = !isDrawerOpen.value
    else if (title !== DrawerType.None) showView(title)
  }

  /** True while the plot is the Select view's read-only preview. An edit
   *  target keeps the full plot in both views, so the user always sees the
   *  session band, the overview strip and the Context range control.
   *
   *  The data-vis store is read lazily: building the plot's first options
   *  instantiates this store from inside that one's own setup, so
   *  `storeToRefs` would hand back an empty object there. Nothing is being
   *  edited that early anyway.
   */
  /** Show the overview strip outside the editor (the embedded viewer). */
  const overviewInPreview = ref(false)

  const isPlotPreview = computed(
    () =>
      currentView.value === DrawerType.Select &&
      !useDataVisStore().qcDatastreamId
  )

  // Change Values
  const operators = [...Object.keys(Operator)]
  const selectedOperator = ref(0)
  const operationValue = ref(0.1)

  // GAP ANALYSYS
  const interpolateValues = ref(false)
  const selectedInterpolationMethod = ref(InterpolationMethods.LINEAR)
  const gapUnits = ref([...Object.keys(TimeUnit)])
  const selectedGapUnit = ref(gapUnits.value[1])
  const gapAmount = ref(15)

  // FILL
  const fillUnits = ref([...Object.keys(TimeUnit)])
  const selectedFillUnit = ref(fillUnits.value[1])
  const fillAmount = ref(15)
  // Sentinel written into filled datetimes when `interpolateValues` is
  // off. Default tracks the QC datastream's declared `noDataValue` (see
  // the watcher below) so users don't have to re-type it each session.
  const noDataValue = ref(-9999)

  // Seed gap / fill defaults when the QC datastream changes. Preference
  // order:
  //   1. Per-datastream persisted values (user's last commit for this
  //      series), so reopening a panel feels continuous.
  //   2. Datastream's declared `intendedTimeSpacing` /
  //      `intendedTimeSpacingUnit` / `noDataValue`, a reasonable
  //      starting point for first-time use.
  //   3. Current ref values, keeping whatever the user had if the
  //      datastream lacks metadata.
  // A null change (unset) is skipped so closing and reopening the QC
  // drawer without a datastream loaded doesn't clobber form state.
  // Read through a getter for the same reason as `isPlotPreview` above.
  watch(
    () => useDataVisStore().qcDatastream,
    (ds) => {
      if (!ds) return
      const persisted = useOperationParamsStore().load(ds.id)

      const spacing = Number(
        (ds as { intendedTimeSpacing?: number }).intendedTimeSpacing
      )
      const unitKey = timeSpacingUnitToTimeUnitKey(
        (ds as { intendedTimeSpacingUnit?: string | null })
          .intendedTimeSpacingUnit
      )
      const cadenceKnown =
        Number.isFinite(spacing) && spacing > 0 && unitKey != null

      gapAmount.value =
        persisted?.gapAmount ?? (cadenceKnown ? spacing : gapAmount.value)
      selectedGapUnit.value =
        persisted?.gapUnit ?? (cadenceKnown ? unitKey! : selectedGapUnit.value)
      fillAmount.value =
        persisted?.fillAmount ?? (cadenceKnown ? spacing : fillAmount.value)
      selectedFillUnit.value =
        persisted?.fillUnit ??
        (cadenceKnown ? unitKey! : selectedFillUnit.value)

      const nd = Number((ds as { noDataValue?: number }).noDataValue)
      noDataValue.value =
        persisted?.noDataValue ??
        (Number.isFinite(nd) ? nd : noDataValue.value)
    },
    { immediate: true }
  )

  // DRIFT CORRECTION
  const selectedDriftCorrectionMethod = ref(DriftCorrectionMethods.LINEAR)
  const driftGapWidth = ref(1)

  // SHIFT VALUES
  const shiftUnits = ref([...Object.keys(TimeUnit)])
  const selectedShiftUnit = ref(shiftUnits.value[1])
  const shiftAmount = ref(15)

  // RATE OF CHANGE
  const logicalComparators = [
    ...Object.keys(LogicalOperation).map((key) => ({
      value: key,
      // @ts-ignore
      title: LogicalOperation[key],
    })),
  ]
  const selectedRateOfChangeComparator = ref(logicalComparators[2])
  const rateOfChangeValue = ref(0)

  // CHANGE
  const selectedChangeComparator = ref(logicalComparators[2])
  const changeValue = ref(0)

  // FILTER RANGE
  // Toggle for the shared "filter window" UX. When `filterRangeActive`
  // is true the editor shows a `FilterRangePanel` above the operation
  // panel (with date pickers + plot overlay) and every filter
  // operation reads `filterRangeFromTs` / `filterRangeToTs` to
  // restrict its scan to that window. When false, filter operations
  // run over the full datastream as before.
  //
  // The panel itself owns the picker state; these refs are the public
  // contract every filter component reads from. `null` ts means
  // "unset" (the panel hasn't seeded values yet, e.g. before mount).
  const filterRangeActive = ref(false)
  const filterRangeFromTs = ref<number | null>(null)
  const filterRangeToTs = ref<number | null>(null)

  // FILTER WITHIN SELECTION (`useFilterWithinSelection`)
  const filterWithinSelection = ref(false)
  const filterWithinBase = shallowRef<number[] | null>(null)
  const filterWithinApplying = ref(false)

  return {
    selectedDrawer,
    isDrawerOpen,
    currentView,
    isPlotPreview,
    overviewInPreview,
    selectedOperation,
    cardHeight,
    tableHeight,
    onRailItemClicked,
    showView,
    shiftUnits,
    selectedShiftUnit,
    shiftAmount,
    selectedInterpolationMethod,
    driftGapWidth,
    selectedDriftCorrectionMethod,
    operators,
    selectedOperator,
    operationValue,
    interpolateValues,
    selectedGapUnit,
    gapAmount,
    gapUnits,
    selectedFillUnit,
    fillAmount,
    fillUnits,
    noDataValue,
    logicalComparators,
    selectedRateOfChangeComparator,
    rateOfChangeValue,
    selectedChangeComparator,
    changeValue,
    filterRangeActive,
    filterRangeFromTs,
    filterRangeToTs,
    filterWithinSelection,
    filterWithinBase,
    filterWithinApplying,
  }
}, {
  // Persist only the user-toggleable preference. The from/to of the
  // active filter window are panel state and reseed from data bounds
  // on each mount; restoring stale ms across sessions would point at
  // a window that no longer overlaps the current datastream's data.
  // `:v1` suffix matches the `qc-utils:calibration:v1` template so we
  // can invalidate the persisted value by bumping the version.
  persist: {
    key: 'qc:userInterface:v1',
    pick: ['filterRangeActive'],
  },
})
