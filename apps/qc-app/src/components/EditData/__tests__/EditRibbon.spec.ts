import { mount, flushPromises } from '@vue/test-utils'
import { defineComponent, h, ref } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { VTabs, VTooltip } from 'vuetify/components'
import type { Pinia } from 'pinia'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'

const editLock = ref<'readOnly' | 'preview' | null>(null)
vi.mock('@/composables/useEditLock', () => ({
  useEditLock: () => ({ editLock }),
}))

const selectedOperation = ref<string | null>(null)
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

const selectedData = ref<number[] | null>(null)
const qcDatastream = ref<{
  name: string
  monitoringSite?: { name: string }
} | null>({ name: 'Streamflow (QC)', monitoringSite: { name: 'Test Site' } })
vi.mock('@/store/dataVisualization', () => ({
  useDataVisStore: () => ({ selectedData, qcDatastream }),
}))

vi.mock('@/components/EditData/operations', () => {
  const op = (id: string, group: string, requiresSelection: boolean) => ({
    id,
    title: id,
    description: `${id} description`,
    icon: 'M0 0h24v24H0z',
    group,
    requiresSelection,
    component: { template: '<div data-testid="op-body" />' },
  })
  const ops = [
    op('valueThreshold', 'filter', false),
    op('changeValues', 'edit', true),
    op('deletePoints', 'edit', true),
    op('qualifyingComments', 'add', true),
    op('addPoints', 'add', false),
  ]
  return {
    operationsById: Object.fromEntries(ops.map((o) => [o.id, o])),
    operationsByGroup: {
      filter: ops.filter((o) => o.group === 'filter'),
      edit: ops.filter((o) => o.group === 'edit'),
      add: ops.filter((o) => o.group === 'add'),
    },
    colorForOperation: () => 'primary',
  }
})

import EditRibbon from '@/components/EditData/EditRibbon.vue'
import OperationPanel from '@/components/EditData/OperationPanel.vue'

;(globalThis as any).ResizeObserver ||= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const NEEDS_SELECTION ='Select points on the plot to continue.'

const mountRibbon = (pinia: Pinia = createTestPinia()) =>
  mount(EditRibbon, {
    global: { plugins: [pinia, createTestVuetify()] },
  })

const opButton = (w: ReturnType<typeof mountRibbon>, id: string) =>
  w.find(`[data-testid="op-${id}"]`)

const isDisabled = (w: ReturnType<typeof mountRibbon>, id: string) =>
  opButton(w, id).attributes('disabled') !== undefined

const tooltipFor = (w: ReturnType<typeof mountRibbon>, id: string) =>
  w
    .findAllComponents(VTooltip)
    .find((t) => t.props('text')?.startsWith(`${id} description`))
    ?.props('text')

async function openTab(w: ReturnType<typeof mountRibbon>, group: string) {
  await w.find(`[data-testid="ribbon-tab-${group}"]`).trigger('click')
  await flushPromises()
}

beforeEach(() => {
  editLock.value = null
  selectedOperation.value = null
  selectedData.value = null
  localStorage.clear()
})

describe('EditRibbon', () => {
  it('shows one tab per operation group, in group order', async () => {
    const w = mountRibbon()
    await flushPromises()
    const tabs = w.findAll('[role="tab"]').map((t) => t.text())
    expect(tabs).toEqual(['Filter data', 'Edit data', 'Add data'])
  })

  it('names the datastream and site being edited', async () => {
    const w = mountRibbon()
    await flushPromises()
    const target = w.find('[data-testid="ribbon-edit-target"]').text()
    expect(target).toContain('Editing')
    expect(target).toContain('Streamflow (QC)')
    expect(target).toContain('Test Site')
  })

  it('shows the active tab operations and switches tabs', async () => {
    const w = mountRibbon()
    await flushPromises()
    expect(opButton(w, 'valueThreshold').exists()).toBe(true)
    expect(opButton(w, 'changeValues').exists()).toBe(false)
    await openTab(w, 'add')
    expect(opButton(w, 'qualifyingComments').exists()).toBe(true)
    expect(opButton(w, 'addPoints').exists()).toBe(true)
  })

  it('disables Edit data operations until points are selected', async () => {
    const w = mountRibbon()
    await openTab(w, 'edit')
    expect(isDisabled(w, 'changeValues')).toBe(true)
    expect(isDisabled(w, 'deletePoints')).toBe(true)
    expect(tooltipFor(w, 'changeValues')).toContain(NEEDS_SELECTION)

    selectedData.value = [1]
    await flushPromises()
    expect(isDisabled(w, 'changeValues')).toBe(false)
    expect(tooltipFor(w, 'changeValues')).not.toContain(NEEDS_SELECTION)
  })

  it('toggles the operation and marks it pressed', async () => {
    const w = mountRibbon()
    await flushPromises()
    await opButton(w, 'valueThreshold').trigger('click')
    expect(selectedOperation.value).toBe('valueThreshold')
    expect(opButton(w, 'valueThreshold').attributes('aria-pressed')).toBe('true')
    await opButton(w, 'valueThreshold').trigger('click')
    expect(selectedOperation.value).toBeNull()
    expect(opButton(w, 'valueThreshold').attributes('aria-pressed')).toBe('false')
  })

  it('selects the tab of an operation opened elsewhere', async () => {
    const w = mountRibbon()
    await flushPromises()
    selectedOperation.value = 'addPoints'
    await flushPromises()
    expect(
      w.find('[data-testid="ribbon-tab-add"]').attributes('aria-selected')
    ).toBe('true')
    expect(opButton(w, 'addPoints').exists()).toBe(true)
  })

  it('greys out an open edit and leaves its form in the cannot-run state when the selection clears', async () => {
    selectedData.value = [1, 2]
    const Host = defineComponent({
      setup: () => () => h('div', [h(EditRibbon), h(OperationPanel)]),
    })
    const w = mount(Host, {
      global: { plugins: [createTestPinia(), createTestVuetify()] },
    })
    await openTab(w as unknown as ReturnType<typeof mountRibbon>, 'edit')
    await w.find('[data-testid="op-changeValues"]').trigger('click')
    await flushPromises()
    expect(selectedOperation.value).toBe('changeValues')
    expect(w.find('[data-testid="op-body"]').exists()).toBe(true)

    selectedData.value = []
    await flushPromises()
    expect(
      w.find('[data-testid="op-changeValues"]').attributes('disabled')
    ).toBeDefined()
    expect(selectedOperation.value).toBe('changeValues')
    expect(
      w.find('[data-testid="operation-needs-selection"]').text()
    ).toContain(NEEDS_SELECTION)
    expect(w.find('[data-testid="op-body"]').exists()).toBe(false)
  })

  it('blocks every operation by mouse and keyboard on a committed session', async () => {
    editLock.value = 'readOnly'
    selectedData.value = [1]
    const w = mountRibbon()
    await flushPromises()
    expect(w.find('[data-testid="edit-ribbon-read-only"]').text()).toContain(
      'Viewing a committed session. Operations are unavailable until you return to the current session or start a new one.'
    )
    for (const group of ['filter', 'edit', 'add']) {
      await openTab(w, group)
      const buttons = w.findAll('[data-testid^="op-"]')
      expect(buttons.length).toBeGreaterThan(0)
      for (const b of buttons) {
        expect(b.attributes('disabled')).toBeDefined()
        await b.trigger('click')
        await b.trigger('keydown', { key: 'Enter' })
        await b.trigger('keyup', { key: 'Enter' })
      }
    }
    expect(selectedOperation.value).toBeNull()
  })

  it('tags a committed session as viewing', async () => {
    const w = mountRibbon()
    await flushPromises()
    const tag = () =>
      w.find('[data-testid="ribbon-edit-target"] .v-chip').text()
    expect(tag()).toBe('Editing')
    editLock.value = 'readOnly'
    await flushPromises()
    expect(tag()).toBe('Viewing')
  })

  it('keeps the lock message when collapsed on a committed session', async () => {
    editLock.value = 'readOnly'
    const w = mountRibbon()
    await flushPromises()
    await w.find('[data-testid="ribbon-collapse-btn"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="ribbon-operations"]').exists()).toBe(false)
    expect(w.find('[data-testid="edit-ribbon-read-only"]').exists()).toBe(true)
  })

  it('expands when the tab changes without a click', async () => {
    const w = mountRibbon()
    await flushPromises()
    await w.find('[data-testid="ribbon-collapse-btn"]').trigger('click')
    await flushPromises()
    w.findComponent(VTabs).vm.$emit('update:modelValue', 'edit')
    await flushPromises()
    expect(
      w.find('[data-testid="ribbon-tab-edit"]').attributes('aria-selected')
    ).toBe('true')
    expect(w.find('[data-testid="ribbon-operations"]').exists()).toBe(true)
  })

  it('collapses to its tabs and stays collapsed after a remount', async () => {
    const pinia = createTestPinia()
    const w = mountRibbon(pinia)
    await flushPromises()
    expect(w.find('[data-testid="ribbon-operations"]').exists()).toBe(true)
    await w.find('[data-testid="ribbon-collapse-btn"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="ribbon-operations"]').exists()).toBe(false)
    expect(w.findAll('[role="tab"]')).toHaveLength(3)
    w.unmount()

    const again = mountRibbon(pinia)
    await flushPromises()
    expect(again.find('[data-testid="ribbon-operations"]').exists()).toBe(false)
  })
})
