import { mount } from '@vue/test-utils'
import { ref } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'

const beginDate = ref(new Date('2024-03-01T00:00:00Z'))
const endDate = ref(new Date('2024-06-15T00:00:00Z'))
const selectedDateBtnId = ref(0)
const dateOptions = ref([
  { id: 0, label: '1w', title: 'Last week' },
  { id: 1, label: '1m', title: 'Last month' },
  { id: 2, label: '6m', title: 'Last 6 months' },
  { id: 4, label: '1y', title: 'Last year' },
  { id: 3, label: 'YTD', title: 'Year to date' },
  { id: 5, label: 'All', title: 'All time' },
])

const setDateRange = vi.fn()
const onDateBtnClick = vi.fn()

vi.mock('@/store/dataVisualization', () => ({
  useDataVisStore: () => ({
    beginDate,
    endDate,
    selectedDateBtnId,
    dateOptions,
    setDateRange,
    onDateBtnClick,
  }),
}))

vi.mock('@/components/VisualizeData/DatePickerField.vue', () => ({
  default: {
    name: 'DatePickerField',
    props: ['modelValue', 'placeholder'],
    emits: ['update:modelValue'],
    template: '<div class="date-picker-stub" :data-placeholder="placeholder" />',
  },
}))

import DataVisTimeFilters from '@/components/VisualizeData/DataVisTimeFilters.vue'

// v-menu teleports its content out of the wrapper, so render both slots inline.
const menuStub = {
  template:
    '<div class="menu-stub"><slot name="activator" :props="{}" /><slot /></div>',
}

function createWrapper() {
  return mount(DataVisTimeFilters, {
    global: {
      plugins: [createTestPinia(), createTestVuetify()],
      stubs: { 'v-menu': menuStub },
    },
  })
}

describe('DataVisTimeFilters.vue', () => {
  beforeEach(() => {
    selectedDateBtnId.value = 0
    vi.clearAllMocks()
  })

  it('renders one button per preset', () => {
    const wrapper = createWrapper()
    const labels = wrapper
      .findAll('[data-testid^="time-preset-"]')
      .map((b) => b.text())
    expect(labels).toEqual(['1w', '1m', '6m', '1y', 'YTD', 'All'])
  })

  it('calls onDateBtnClick with the preset id when a preset is clicked', async () => {
    const wrapper = createWrapper()
    await wrapper.find('[data-testid="time-preset-5"]').trigger('click')
    expect(onDateBtnClick).toHaveBeenCalledWith(5)
  })

  it('labels the range button "Custom range" while a preset is active', () => {
    const wrapper = createWrapper()
    expect(wrapper.find('[data-testid="time-custom-range"]').text()).toContain(
      'Custom range'
    )
  })

  it('labels the range button with the loaded window when the range is manual', () => {
    selectedDateBtnId.value = -1
    const wrapper = createWrapper()
    const text = wrapper.find('[data-testid="time-custom-range"]').text()
    expect(text).toContain('Mar 1, 2024')
    expect(text).toContain('Jun 15, 2024')
  })

  it('renders From and To pickers in the range menu', () => {
    const wrapper = createWrapper()
    const pickers = wrapper.findAll('.date-picker-stub')
    expect(pickers.length).toBe(2)
    expect(pickers[0].attributes('data-placeholder')).toBe('Start date')
    expect(pickers[1].attributes('data-placeholder')).toBe('End date')
  })

  it('sets the begin date when the From picker emits', async () => {
    const wrapper = createWrapper()
    const next = new Date('2024-01-01T00:00:00Z')
    await wrapper
      .findAllComponents({ name: 'DatePickerField' })[0]
      .vm.$emit('update:modelValue', next)
    expect(setDateRange).toHaveBeenCalledWith({ begin: next })
  })

  it('sets the end date when the To picker emits', async () => {
    const wrapper = createWrapper()
    const next = new Date('2024-12-31T00:00:00Z')
    await wrapper
      .findAllComponents({ name: 'DatePickerField' })[1]
      .vm.$emit('update:modelValue', next)
    expect(setDateRange).toHaveBeenCalledWith({ end: next })
  })
})
