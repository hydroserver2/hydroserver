import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'
import FacetMenu from '@/components/VisualizeData/FacetMenu.vue'

// v-menu teleports its content out of the wrapper, so render both slots inline.
const menuStub = {
  template:
    '<div class="menu-stub"><slot name="activator" :props="{}" /><slot /></div>',
}

const virtualScrollStub = {
  props: ['items'],
  template:
    '<div><template v-for="(item, i) in items" :key="i"><slot :item="item" /></template></div>',
}

function createWrapper(props: Record<string, any> = {}) {
  return mount(FacetMenu, {
    props: {
      label: 'Sites',
      icon: 'mdi-map-marker-outline',
      items: ['Alpha', 'Beta'],
      modelValue: [],
      search: '',
      ...props,
    },
    global: {
      plugins: [createTestPinia(), createTestVuetify()],
      stubs: { 'v-menu': menuStub, 'v-virtual-scroll': virtualScrollStub },
    },
  })
}

describe('FacetMenu.vue', () => {
  it('renders the label on the activator', () => {
    const wrapper = createWrapper()
    expect(wrapper.text()).toContain('Sites')
  })

  it('renders no count chip when nothing is selected', () => {
    const wrapper = createWrapper()
    expect(wrapper.find('[data-testid="facet-count"]').exists()).toBe(false)
  })

  it('renders the selection count when items are selected', () => {
    const wrapper = createWrapper({ modelValue: ['Alpha', 'Beta'] })
    expect(wrapper.find('[data-testid="facet-count"]').text()).toBe('2')
  })

  it('renders one row per item using itemTitle for objects', () => {
    const wrapper = createWrapper({
      items: [
        { id: 'a', name: 'Alpha' },
        { id: 'b', name: 'Beta' },
      ],
      itemTitle: 'name',
      itemKey: 'id',
    })
    expect(wrapper.text()).toContain('Alpha')
    expect(wrapper.text()).toContain('Beta')
  })

  it('emits update:modelValue with the item added when a row is checked', async () => {
    const wrapper = createWrapper()
    await wrapper.findAll('input[type="checkbox"]')[0].setValue(true)
    expect(wrapper.emitted('update:modelValue')![0]).toEqual([['Alpha']])
  })

  it('emits update:modelValue with the item removed when a checked row is unchecked', async () => {
    const wrapper = createWrapper({ modelValue: ['Alpha', 'Beta'] })
    await wrapper.findAll('input[type="checkbox"]')[0].setValue(false)
    expect(wrapper.emitted('update:modelValue')![0]).toEqual([['Beta']])
  })

  it('compares object items by itemKey when toggling', async () => {
    const wrapper = createWrapper({
      items: [
        { id: 'a', name: 'Alpha' },
        { id: 'b', name: 'Beta' },
      ],
      itemTitle: 'name',
      itemKey: 'id',
      modelValue: [{ id: 'a', name: 'Alpha' }],
    })
    await wrapper.findAll('input[type="checkbox"]')[0].setValue(false)
    expect(wrapper.emitted('update:modelValue')![0]).toEqual([[]])
  })

  it('hides the search field when the facet has fewer than 10 items', () => {
    const wrapper = createWrapper()
    expect(wrapper.find('[data-testid="facet-search"]').exists()).toBe(false)
  })

  it('shows the search field when the facet has 10 or more items', () => {
    const items = Array.from({ length: 10 }, (_, i) => `Item ${i}`)
    const wrapper = createWrapper({ items })
    expect(wrapper.find('[data-testid="facet-search"]').exists()).toBe(true)
  })

  it('emits update:search when the search field changes', async () => {
    const items = Array.from({ length: 10 }, (_, i) => `Item ${i}`)
    const wrapper = createWrapper({ items })
    await wrapper.find('[data-testid="facet-search"] input').setValue('Item 3')
    expect(wrapper.emitted('update:search')!.at(-1)).toEqual(['Item 3'])
  })

  it('renders no Clear button when nothing is selected', () => {
    const wrapper = createWrapper()
    const clear = wrapper.findAll('button').find((b) => b.text() === 'Clear')
    expect(clear).toBeUndefined()
  })

  it('emits an empty selection when Clear is clicked', async () => {
    const wrapper = createWrapper({ modelValue: ['Alpha'] })
    const clear = wrapper.findAll('button').find((b) => b.text() === 'Clear')
    await clear!.trigger('click')
    expect(wrapper.emitted('update:modelValue')![0]).toEqual([[]])
  })
})
