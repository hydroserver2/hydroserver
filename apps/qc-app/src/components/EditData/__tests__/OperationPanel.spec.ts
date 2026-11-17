import { mount, flushPromises } from '@vue/test-utils'
import { ref } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createTestPinia } from '@/utils/test/pinia'
import { mdiEqual, mdiPencil } from '@mdi/js'
import { createTestVuetify } from '@/utils/test/vuetify'

const editLock = ref<'readOnly' | 'preview' | null>(null)
vi.mock('@/composables/useEditLock', () => ({
  useEditLock: () => ({ editLock }),
}))

const selectedOperation = ref<string | null>('changeValues')
const filterRangeActive = ref(false)
const filterWithinSelection = ref(false)
const filterWithinBase = ref<number[] | null>(null)
const filterWithinApplying = ref(false)
vi.mock('@/store/userInterface', () => ({
  useUIStore: () => ({
    selectedOperation,
    filterRangeActive,
    filterWithinSelection,
    filterWithinBase,
    filterWithinApplying,
  }),
}))

const selectedData = ref<number[] | null>([1, 2])
vi.mock('@/store/dataVisualization', () => ({
  useDataVisStore: () => ({ selectedData }),
}))

vi.mock('../operations', () => ({
  operationsById: {
    changeValues: {
      id: 'changeValues',
      title: 'Change values',
      description: '',
      icon: mdiPencil,
      group: 'edit',
      requiresSelection: true,
      component: { template: '<div data-testid="op-body" />' },
    },
    persistence: {
      id: 'persistence',
      title: 'Persistence',
      description: '',
      icon: mdiEqual,
      group: 'filter',
      component: { template: '<div data-testid="op-body" />' },
    },
  },
  colorForOperation: () => 'primary',
}))

import OperationPanel from '@/components/EditData/OperationPanel.vue'

const mountPanel = () =>
  mount(OperationPanel, {
    global: { plugins: [createTestPinia(), createTestVuetify()] },
  })

beforeEach(() => {
  editLock.value = null
  selectedOperation.value = 'changeValues'
  selectedData.value = [1, 2]
  filterWithinSelection.value = false
  filterWithinBase.value = null
})

describe('OperationPanel edit lock', () => {
  it('renders the operation when unlocked', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="op-body"]').exists()).toBe(true)
  })

  it('renders the operation icon as an svg path', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('.operation-panel__header svg path').attributes('d')).toBe(mdiPencil)
  })

  it('blocks the operation on a committed session', async () => {
    editLock.value = 'readOnly'
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="operation-read-only-blocked"]').exists()).toBe(true)
    expect(w.find('[data-testid="op-body"]').exists()).toBe(false)
  })

  it('blocks the operation while previewing', async () => {
    editLock.value = 'preview'
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="operation-preview-blocked"]').exists()).toBe(true)
    expect(w.find('[data-testid="op-body"]').exists()).toBe(false)
  })
})

describe('OperationPanel within selection', () => {
  it('offers to search only the selected points on a filter', async () => {
    selectedOperation.value = 'persistence'
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="filter-within-section"]').text()).toContain(
      'Search only the 2 selected points'
    )
    await w.find('[data-testid="filter-within-switch"] input').setValue(true)
    expect(filterWithinSelection.value).toBe(true)
    expect(filterWithinBase.value).toEqual([1, 2])
  })

  it('leaves it out with nothing selected', async () => {
    selectedOperation.value = 'persistence'
    selectedData.value = []
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="filter-within-section"]').exists()).toBe(false)
  })

  it('leaves it out of edits', async () => {
    const w = mountPanel()
    await flushPromises()
    expect(w.find('[data-testid="filter-within-section"]').exists()).toBe(false)
  })

  it('turns off when the panel closes', async () => {
    selectedOperation.value = 'persistence'
    const w = mountPanel()
    await flushPromises()
    await w.find('[data-testid="filter-within-switch"] input').setValue(true)
    w.unmount()
    expect(filterWithinSelection.value).toBe(false)
    expect(filterWithinBase.value).toBeNull()
  })
})
