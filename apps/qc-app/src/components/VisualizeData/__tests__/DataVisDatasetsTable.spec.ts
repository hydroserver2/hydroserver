/**
 * Unit tests for DataVisDatasetsTable.vue: the plot checkbox and the row
 * Edit button. A source with managed (QC) datastreams opens a chooser
 * instead of toggling, so the row's checked state speaks for the group.
 */

import { mount, flushPromises } from '@vue/test-utils'
import { computed, reactive, ref, type Component } from 'vue'
import { describe, it, expect, beforeAll, beforeEach, vi } from 'vitest'
import { createTestVuetify } from '@/utils/test/vuetify'
import PlotSourceDialog from '../PlotSourceDialog.vue'
import DatastreamInformationCard from '../DatastreamInformationCard.vue'
import {
  mdiCheckboxBlankOutline,
  mdiCheckboxIntermediate,
  mdiCheckboxMarked,
} from '@mdi/js'
import { parseDatastreamQuery } from '@/utils/datastreamQuery'
;(globalThis as any).ResizeObserver ||= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
;(globalThis as any).visualViewport ||= {
  addEventListener() {},
  removeEventListener() {},
}

const raw = { id: 'src', name: 'Raw', valueCount: 10, thing: { id: 't-1' } }
const lonely = { id: 'solo', name: 'Solo', valueCount: 5, thing: { id: 't-1' } }

const filteredDatastreams = ref<any[]>([raw, lonely])
const plottedDatastreams = ref<any[]>([])
const qcDatastream = ref<any>(null)
const editSourceDatastream = ref<any>(null)
const srcHistories = () =>
  new Map<string, any[]>([
    [
      'src',
      [{ id: 'h-1', managedDatastreamId: 'mgd', sourceDatastreamId: 'src' }],
    ],
  ])
const historiesBySource = ref(srcHistories())

const toggleDatastream = vi.fn().mockResolvedValue(undefined)
const clearPlottedDatastreams = vi.fn().mockResolvedValue(undefined)
const plotSourceSelection = vi.fn().mockResolvedValue(undefined)
const sourceGroupIds = (id: string) => (id === 'src' ? ['src', 'mgd'] : [id])

const catalogDatastreamCount = ref(2)
const datastreamQuery = ref('')
const parsedDatastreamQuery = computed(() =>
  parseDatastreamQuery(datastreamQuery.value, [])
)
const toggleDatastreamFilter = vi.fn()

// reactive() unwraps refs the way a Pinia store does
vi.mock('@/store/dataVisualization', () => ({
  useDataVisStore: () =>
    reactive({
      datastreams: ref([]),
      catalogDatastreams: ref([]),
      searchQualifiers: ref([]),
      monitoringSites: ref([]),
      observedProperties: ref([]),
      processingLevels: ref([]),
      toggleDatastreamFilter,
      matchesSelectedMonitoringSite: () => true,
      matchesSelectedObservedProperty: () => true,
      matchesSelectedProcessingLevel: () => true,
      filteredDatastreams,
      catalogDatastreamCount,
      datastreamQuery,
      parsedDatastreamQuery,
      plottedDatastreams,
      historiesBySource,
      qcDatastream,
      editSourceDatastream,
      toggleDatastream,
      clearPlottedDatastreams,
      sourceGroupIds,
      plotSourceSelection,
    }),
}))

vi.mock('@/store/plotly', () => ({
  usePlotlyStore: () => ({ hiddenTraceIds: ref(new Set()) }),
}))

const canEdit = vi.fn(() => true)
vi.mock('@/composables/useWorkspacePermissions', () => ({
  useWorkspacePermissions: () => ({ canEdit, roleName: () => 'owner' }),
}))

const loadForSource = vi.fn().mockResolvedValue([
  {
    historyId: 'h-1',
    managed: { id: 'mgd', name: 'Raw (QC)', valueCount: 8 },
    sessions: [],
  },
])

vi.mock('@/composables/useManagedDatastreams', () => ({
  useManagedDatastreams: () => ({ loadForSource }),
}))

const closeEditor = vi.fn().mockResolvedValue(true)
vi.mock('@/composables/useEditEntry', () => ({
  useEditEntry: () => ({ closeEditor }),
}))

vi.mock('@/utils/csvExport', () => ({
  downloadDatastreamsCsvZip: vi.fn().mockResolvedValue(undefined),
}))

const snackbarError = vi.hoisted(() => vi.fn())
vi.mock('@uwrl/qc-utils', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>
  return { ...actual, Snackbar: { error: snackbarError, success: vi.fn() } }
})

beforeEach(() => {
  vi.clearAllMocks()
  canEdit.mockReturnValue(true)
  filteredDatastreams.value = [raw, lonely]
  historiesBySource.value = srcHistories()
  plottedDatastreams.value = []
  qcDatastream.value = null
  editSourceDatastream.value = null
  datastreamQuery.value = ''
  catalogDatastreamCount.value = 2
})

// Imported after the mocks, which use the variables above. Once, so the
// first test doesn't pay for compiling the component.
let DataVisDatasetsTable: Component
beforeAll(async () => {
  DataVisDatasetsTable = (await import('../DataVisDatasetsTable.vue')).default
}, 60_000)

const mountTable = async () => {
  const wrapper = mount(DataVisDatasetsTable, {
    global: {
      plugins: [createTestVuetify()],
      stubs: { DatastreamInformationCard: true },
    },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

const checkbox = (wrapper: any, id: string) =>
  wrapper.find(`[data-testid="plot-checkbox-${id}"]`)

describe('DataVisDatasetsTable plot checkbox', () => {
  it('toggles directly when the source has no managed datastreams', async () => {
    const wrapper = await mountTable()
    await checkbox(wrapper, 'solo').trigger('click')
    await flushPromises()

    expect(toggleDatastream).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'solo' })
    )
    expect(wrapper.findComponent(PlotSourceDialog).exists()).toBe(false)
  })

  it('opens the chooser when the source has managed datastreams', async () => {
    const wrapper = await mountTable()
    await checkbox(wrapper, 'src').trigger('click')
    await flushPromises()

    expect(toggleDatastream).not.toHaveBeenCalled()
    expect(loadForSource).toHaveBeenCalledWith('src')
    expect(wrapper.findComponent(PlotSourceDialog).exists()).toBe(true)
  })

  it('reports a chooser failure and still offers the raw option', async () => {
    loadForSource.mockRejectedValueOnce(new Error('boom'))
    const wrapper = await mountTable()
    await checkbox(wrapper, 'src').trigger('click')
    await flushPromises()

    expect(snackbarError).toHaveBeenCalledWith('boom')
    const dialog = wrapper.findComponent(PlotSourceDialog)
    expect(dialog.exists()).toBe(true)
    expect(dialog.props('options')).toEqual([])
  })

  it('ignores a chooser load that finishes after another source was opened', async () => {
    const other = {
      id: 'src2',
      name: 'Other',
      valueCount: 3,
      thing: { id: 't-1' },
    }
    filteredDatastreams.value = [raw, lonely, other]
    historiesBySource.value.set('src2', [
      { id: 'h-2', managedDatastreamId: 'mgd2', sourceDatastreamId: 'src2' },
    ])
    let finishFirst!: (options: unknown[]) => void
    loadForSource
      .mockImplementationOnce(
        () => new Promise((resolve) => (finishFirst = resolve))
      )
      .mockImplementationOnce(() => new Promise(() => {}))
    const wrapper = await mountTable()

    await checkbox(wrapper, 'src').trigger('click')
    await flushPromises()
    wrapper.findComponent(PlotSourceDialog).vm.$emit('cancel')
    await flushPromises()
    await checkbox(wrapper, 'src2').trigger('click')
    await flushPromises()
    finishFirst([{ historyId: 'h-1', managed: { id: 'mgd' }, sessions: [] }])
    await flushPromises()

    const dialog = wrapper.findComponent(PlotSourceDialog)
    expect(dialog.props('source').id).toBe('src2')
    expect(dialog.props('options')).toEqual([])
    expect(dialog.props('loading')).toBe(true)
  })

  it('applies the chooser selection through the batched store action', async () => {
    const wrapper = await mountTable()
    await checkbox(wrapper, 'src').trigger('click')
    await flushPromises()

    wrapper.findComponent(PlotSourceDialog).vm.$emit('apply', ['mgd'])
    await flushPromises()

    expect(plotSourceSelection).toHaveBeenCalledWith('src', ['mgd'])
  })

  // The fifth plot slot belongs to the datastream being edited.
  it('stops at four checked datastreams', async () => {
    plottedDatastreams.value = [
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
      { id: 'd' },
    ]
    const wrapper = await mountTable()

    await checkbox(wrapper, 'solo').trigger('click')
    await flushPromises()
    expect(toggleDatastream).not.toHaveBeenCalled()
  })

  // History comparison lines ride along in the plotted list but take no slot.
  it('leaves comparison lines out of the plot limit', async () => {
    plottedDatastreams.value = [
      { id: 'a' },
      { id: 'b' },
      { id: 'c' },
      { id: 'snap:s-1:0' },
      { id: 'snap:s-1:1' },
    ]
    const wrapper = await mountTable()
    expect(wrapper.text()).toMatch(/3 \/ \d+ plotted/)

    await checkbox(wrapper, 'solo').trigger('click')
    await flushPromises()
    expect(toggleDatastream).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'solo' })
    )
  })

  it('leaves comparison lines out of the chooser slots', async () => {
    plottedDatastreams.value = [
      { id: 'a' },
      { id: 'snap:s-1:0' },
      { id: 'snap:s-1:1' },
    ]
    const wrapper = await mountTable()
    await checkbox(wrapper, 'src').trigger('click')
    await flushPromises()

    expect(wrapper.findComponent(PlotSourceDialog).props('slotsLeft')).toBe(3)
  })

  it('shows a checked box when the raw datastream is plotted', async () => {
    plottedDatastreams.value = [raw]
    const wrapper = await mountTable()
    expect(checkbox(wrapper, 'src').html()).toContain(mdiCheckboxMarked)
  })

  // The row must not claim the raw line is plotted when only a QC version is.
  it('shows an indeterminate box when only a managed datastream is plotted', async () => {
    plottedDatastreams.value = [{ id: 'mgd', name: 'Raw (QC)' }]
    const wrapper = await mountTable()
    const html = checkbox(wrapper, 'src').html()
    expect(html).toContain(mdiCheckboxIntermediate)
    expect(checkbox(wrapper, 'src').attributes('aria-pressed')).toBe('true')
  })

  it('shows an empty box when nothing from the group is plotted', async () => {
    const wrapper = await mountTable()
    expect(checkbox(wrapper, 'src').html()).toContain(mdiCheckboxBlankOutline)
  })
})

describe('DataVisDatasetsTable edit button', () => {
  const editButton = (wrapper: any, id: string) =>
    wrapper.find(`[data-testid="edit-datastream-${id}"]`)

  it('emits edit with the row datastream when its Edit button is clicked', async () => {
    const wrapper = await mountTable()
    await editButton(wrapper, 'solo').trigger('click')

    const emitted = wrapper.emitted('edit') as any[][]
    expect(emitted).toHaveLength(1)
    expect(emitted[0]![0].id).toBe('solo')
  })

  it('does not plot the row or open its details when Edit is clicked', async () => {
    const wrapper = await mountTable()
    await editButton(wrapper, 'solo').trigger('click')
    await flushPromises()

    expect(toggleDatastream).not.toHaveBeenCalled()
    expect(loadForSource).not.toHaveBeenCalled()
    expect(wrapper.findComponent(DatastreamInformationCard).exists()).toBe(
      false
    )
  })

  // Control for the test above: a plain row click does open the details.
  it('opens the details when the row itself is clicked', async () => {
    const wrapper = await mountTable()
    await wrapper.find('.name-cell').trigger('click')
    await flushPromises()

    expect(wrapper.findComponent(DatastreamInformationCard).exists()).toBe(true)
  })

  it('disables Edit without workspace edit rights', async () => {
    canEdit.mockReturnValue(false)
    const wrapper = await mountTable()

    expect(editButton(wrapper, 'solo').attributes('disabled')).toBeDefined()
  })

  // A disabled v-btn has `pointer-events: none`, so real clicks land on its
  // tooltip wrapper. jsdom skips that CSS, hence the click on the wrapper.
  it('does not open details when a disabled Edit wrapper is clicked', async () => {
    canEdit.mockReturnValue(false)
    const wrapper = await mountTable()
    const tooltipWrapper = editButton(wrapper, 'solo').element.parentElement!
    tooltipWrapper.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    await flushPromises()

    expect(wrapper.emitted('edit')).toBeUndefined()
    expect(wrapper.findComponent(DatastreamInformationCard).exists()).toBe(
      false
    )
  })
})

describe('DataVisDatasetsTable editing indicator', () => {
  const rowOf = (wrapper: any, id: string) =>
    wrapper.find(`[data-testid="plot-checkbox-${id}"]`).element.closest('tr')

  it('marks the source row of the datastream being edited', async () => {
    qcDatastream.value = { id: 'mgd', name: 'Raw (QC)' }
    editSourceDatastream.value = raw
    const wrapper = await mountTable()

    const chips = wrapper.findAll('[data-testid="editing-chip"]')
    expect(chips).toHaveLength(1)
    expect(chips[0].attributes('title')).toBe('Editing Raw (QC)')
    expect(rowOf(wrapper, 'src').classList).toContain(
      'datasets-table__row--editing'
    )
    expect(rowOf(wrapper, 'solo').classList).not.toContain(
      'datasets-table__row--editing'
    )
  })

  it('swaps Edit for Close on the edited row, which ends the session', async () => {
    qcDatastream.value = { id: 'mgd', name: 'Raw (QC)' }
    editSourceDatastream.value = raw
    const wrapper = await mountTable()

    expect(wrapper.find('[data-testid="edit-datastream-src"]').exists()).toBe(
      false
    )
    expect(wrapper.find('[data-testid="edit-datastream-solo"]').exists()).toBe(
      true
    )
    await wrapper.find('[data-testid="close-datastream-src"]').trigger('click')
    expect(closeEditor).toHaveBeenCalledTimes(1)
  })

  it('marks nothing when not editing', async () => {
    const wrapper = await mountTable()
    expect(wrapper.findAll('[data-testid="editing-chip"]')).toHaveLength(0)
  })
})

describe('DataVisDatasetsTable filter bar', () => {
  const rowIds = (wrapper: any) =>
    wrapper
      .findAll('[data-testid^="plot-checkbox-"]')
      .map((b: any) =>
        b.attributes('data-testid').replace('plot-checkbox-', '')
      )

  it('shows every row until Plotted only is turned on', async () => {
    plottedDatastreams.value = [raw]
    const wrapper = await mountTable()
    expect(rowIds(wrapper)).toEqual(['src', 'solo'])

    await wrapper.get('[data-testid="plotted-only-toggle"]').trigger('click')
    await flushPromises()
    expect(rowIds(wrapper)).toEqual(['src'])

    await wrapper.get('[data-testid="plotted-only-toggle"]').trigger('click')
    await flushPromises()
    expect(rowIds(wrapper)).toEqual(['src', 'solo'])
  })

  it('Plotted only keeps a source whose managed version is plotted', async () => {
    plottedDatastreams.value = [{ id: 'mgd' }]
    const wrapper = await mountTable()
    await wrapper.get('[data-testid="plotted-only-toggle"]').trigger('click')
    await flushPromises()
    expect(rowIds(wrapper)).toEqual(['src'])
  })

  it('writes what is typed in the search straight into the query', async () => {
    datastreamQuery.value = ''
    const wrapper = await mountTable()
    const input = wrapper.get('.hs-query-search__input')
    await input.setValue('site:STRM-E2E flow')
    expect(datastreamQuery.value).toBe('site:STRM-E2E flow')
  })
})

describe('DataVisDatasetsTable header and empty state', () => {
  it('reads plotted datastreams against the plot cap', async () => {
    plottedDatastreams.value = [raw, lonely]
    const wrapper = await mountTable()
    expect(wrapper.text()).toContain('2 / 4 plotted')
  })

  it('keeps the cap when a filter hides rows', async () => {
    plottedDatastreams.value = [raw, lonely, { id: 'c' }]
    filteredDatastreams.value = [raw]
    const wrapper = await mountTable()
    expect(wrapper.text()).toContain('3 / 4 plotted')
  })

  it('badges a row with the count of its quality-controlled versions', async () => {
    const wrapper = await mountTable()
    const badge = wrapper.get('.managed-count')
    expect(badge.text()).toBe('1 QC')
    expect(badge.attributes('title')).toBe(
      '1 managed (QC) datastream from this source'
    )
  })

  it('explains an empty result and lets Clear search empty the query', async () => {
    filteredDatastreams.value = []
    datastreamQuery.value = 'conductivity'
    const wrapper = await mountTable()
    expect(wrapper.text()).toContain('No datastreams match')

    await wrapper.get('[data-testid="clear-search"]').trigger('click')
    expect(datastreamQuery.value).toBe('')
  })

  it('offers no Clear search when the query is empty', async () => {
    filteredDatastreams.value = []
    datastreamQuery.value = ''
    const wrapper = await mountTable()
    expect(wrapper.text()).toContain('No datastreams match')
    expect(wrapper.find('[data-testid="clear-search"]').exists()).toBe(false)
  })

  it('points at the filters and offers Clear search when a typed filter empties the table', async () => {
    filteredDatastreams.value = []
    datastreamQuery.value = 'site:NOPE'
    const wrapper = await mountTable()
    expect(wrapper.text()).toContain('Adjust the filters')

    await wrapper.get('[data-testid="clear-search"]').trigger('click')
    expect(datastreamQuery.value).toBe('')
  })

  it('keeps the empty catalog message when the workspace has no datastreams', async () => {
    filteredDatastreams.value = []
    catalogDatastreamCount.value = 0
    const wrapper = await mountTable()
    expect(wrapper.text()).toContain('No datastreams to show')
    expect(wrapper.text()).not.toContain('No datastreams match')
    expect(wrapper.text()).not.toContain('filter')
    expect(wrapper.find('[data-testid="clear-search"]').exists()).toBe(false)
  })
})
