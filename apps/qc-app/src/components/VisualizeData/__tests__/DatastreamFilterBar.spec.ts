import { mount, flushPromises } from '@vue/test-utils'
import { computed, nextTick, reactive, ref } from 'vue'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { createTestVuetify } from '@/utils/test/vuetify'
import {
  parseDatastreamQuery,
  toggleQueryFilter,
} from '@/utils/datastreamQuery'
;(globalThis as any).ResizeObserver ||= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
;(globalThis as any).visualViewport ||= {
  addEventListener() {},
  removeEventListener() {},
}

const siteA = { id: 's-a', code: 'ALPHA', name: 'Alpha Creek' }
const siteB = { id: 's-b', code: 'BETA', name: 'Beta River' }
const temp = { id: 'op-t', name: 'Temperature' }
const flow = { id: 'op-f', name: 'Streamflow' }
const raw = { id: 'pl-r', name: 'Raw' }

// Alpha measures temperature and streamflow; Beta only streamflow.
const catalog = [
  {
    id: 'd1',
    monitoringSite: siteA,
    observedProperty: temp,
    processingLevel: raw,
  },
  {
    id: 'd2',
    monitoringSite: siteA,
    observedProperty: flow,
    processingLevel: raw,
  },
  {
    id: 'd3',
    monitoringSite: siteB,
    observedProperty: flow,
    processingLevel: raw,
  },
]

const datastreams = ref<any[]>(catalog)
const monitoringSites = ref<any[]>([siteA, siteB])
const observedProperties = ref<any[]>([temp, flow])
const processingLevels = ref<any[]>([raw])
const datastreamQuery = ref('')
const parsedDatastreamQuery = computed(() =>
  parseDatastreamQuery(datastreamQuery.value)
)
const toggleDatastreamFilter = vi.fn((key: any, value: string) => {
  datastreamQuery.value = toggleQueryFilter(datastreamQuery.value, key, value)
})

const filters = () => parsedDatastreamQuery.value.filters
vi.mock('@/store/dataVisualization', () => ({
  // reactive() unwraps refs the way a Pinia store does
  useDataVisStore: () =>
    reactive({
      datastreams,
      monitoringSites,
      observedProperties,
      processingLevels,
      parsedDatastreamQuery,
      toggleDatastreamFilter,
      matchesSelectedMonitoringSite: (ds: any) =>
        !filters().site.length ||
        filters().site.includes(ds.monitoringSite.code),
      matchesSelectedObservedProperty: (ds: any) =>
        !filters()['observed-property'].length ||
        filters()['observed-property'].includes(ds.observedProperty.name),
      matchesSelectedProcessingLevel: (ds: any) =>
        !filters()['processing-level'].length ||
        filters()['processing-level'].includes(ds.processingLevel.name),
    }),
}))

import DatastreamFilterBar from '../DatastreamFilterBar.vue'

const mountBar = async (props: Record<string, unknown> = {}) => {
  const wrapper = mount(DatastreamFilterBar, {
    props,
    global: { plugins: [createTestVuetify()] },
    attachTo: document.body,
  })
  await flushPromises()
  return wrapper
}

const openMenu = async (wrapper: any, key: string) => {
  await wrapper.get(`[data-testid="filter-${key}"]`).trigger('click')
  await flushPromises()
  await nextTick()
}

const menuText = () =>
  document.body.querySelector('.hs-table-filter-menu')?.textContent ?? ''
const options = () =>
  [...document.body.querySelectorAll('.hs-table-filter-menu__option')].map(
    (o) => o.textContent?.trim()
  )

beforeEach(() => {
  datastreamQuery.value = ''
  datastreams.value = catalog
  toggleDatastreamFilter.mockClear()
})

afterEach(() => {
  document.body.innerHTML = ''
})

describe('DatastreamFilterBar', () => {
  it('renders the Filter label, three menus and the Plotted only toggle', async () => {
    const wrapper = await mountBar()
    const text = wrapper.text()
    expect(text).toContain('Filter')
    for (const label of [
      'Site',
      'Observed property',
      'Processing level',
      'Plotted only',
    ]) {
      expect(text).toContain(label)
    }
    expect(wrapper.find('[data-testid="filter-site-count"]').exists()).toBe(
      false
    )
  })

  it('lists sites as "CODE · Name" and toggles through the store by code', async () => {
    const wrapper = await mountBar()
    await openMenu(wrapper, 'site')
    expect(menuText()).toContain('Filter by site')
    expect(options()).toEqual(['ALPHA · Alpha Creek', 'BETA · Beta River'])

    const option = [
      ...document.body.querySelectorAll('.hs-table-filter-menu__option'),
    ][0]
    ;(option as HTMLElement).click()
    await flushPromises()

    expect(toggleDatastreamFilter).toHaveBeenCalledWith('site', 'ALPHA')
    expect(wrapper.get('[data-testid="filter-site-count"]').text()).toBe('1')
  })

  it('narrows observed properties to those at the selected site', async () => {
    datastreamQuery.value = 'site:BETA'
    const wrapper = await mountBar()
    await openMenu(wrapper, 'observed-property')
    expect(options()).toEqual(['Streamflow'])
  })

  it('keeps a site selected when the chosen property is not measured there', async () => {
    datastreamQuery.value = 'site:BETA observed-property:Temperature'
    const wrapper = await mountBar()

    expect(wrapper.get('[data-testid="filter-site-count"]').text()).toBe('1')
    expect(
      wrapper.get('[data-testid="filter-observed-property-count"]').text()
    ).toBe('1')

    await openMenu(wrapper, 'site')
    expect(menuText()).toContain('Selected sites')
    expect(options()).toContain('BETA')
  })

  it('counts typed values that match no catalog entry', async () => {
    datastreamQuery.value = 'site:ZZ'
    const wrapper = await mountBar()
    expect(wrapper.get('[data-testid="filter-site-count"]').text()).toBe('1')

    await openMenu(wrapper, 'site')
    expect(options()).toContain('ZZ')
  })

  it('toggling a site keeps an unmatched typed site in the query', async () => {
    datastreamQuery.value = 'site:ZZ'
    const wrapper = await mountBar()
    await openMenu(wrapper, 'site')
    ;(
      [...document.body.querySelectorAll('.hs-table-filter-menu__option')].find(
        (o) => o.textContent?.includes('ALPHA')
      ) as HTMLElement
    ).click()
    await flushPromises()
    expect(filters().site).toEqual(['ZZ', 'ALPHA'])
    expect(wrapper.get('[data-testid="filter-site-count"]').text()).toBe('2')
  })

  it('toggles Plotted only through v-model:plottedOnly', async () => {
    const onUpdate = vi.fn()
    const wrapper = await mountBar({
      plottedOnly: false,
      'onUpdate:plottedOnly': onUpdate,
    })
    const toggle = wrapper.get('[data-testid="plotted-only-toggle"]')
    expect(toggle.attributes('aria-pressed')).toBe('false')
    await toggle.trigger('click')
    expect(onUpdate).toHaveBeenCalledWith(true)
  })
})
