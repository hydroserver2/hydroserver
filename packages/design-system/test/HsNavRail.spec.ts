import { mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { createVuetify } from 'vuetify'
import * as components from 'vuetify/components'
import * as directives from 'vuetify/directives'
import { HsNavRail, HsNavRailButton } from '../vue/index'
import type { HsNavRailItem } from '../vue/types'

const vuetify = createVuetify({ components, directives })
const mountOpts = { global: { plugins: [vuetify] } }

const items: HsNavRailItem[] = [
  { id: 'select', label: 'Select', icon: 'M0 0' },
  { id: 'edit', label: 'Edit', icon: 'M0 0', disabled: true, tooltip: 'Pick data first' },
]

describe('HsNavRail', () => {
  it('emits update:modelValue when an enabled item is clicked', async () => {
    const wrapper = mount(HsNavRail, {
      ...mountOpts,
      props: { items, modelValue: 'edit' },
    })
    await wrapper.findAll('button')[0].trigger('click')
    expect(wrapper.emitted('update:modelValue')).toEqual([['select']])
  })

  it('does not emit for a disabled item and marks it disabled', async () => {
    const wrapper = mount(HsNavRail, {
      ...mountOpts,
      props: { items, modelValue: 'select' },
    })
    const button = wrapper.findAll('button')[1]
    expect(button.attributes('aria-disabled')).toBe('true')
    expect(button.attributes('tabindex')).toBe('-1')
    await button.trigger('click')
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })

  it('marks the active item with aria-current', () => {
    const wrapper = mount(HsNavRail, {
      ...mountOpts,
      props: { items, modelValue: 'select' },
    })
    const buttons = wrapper.findAll('button')
    expect(buttons[0].attributes('aria-current')).toBe('page')
    expect(buttons[1].attributes('aria-current')).toBeUndefined()
  })

  it('renders header and footer slots', () => {
    const wrapper = mount(HsNavRail, {
      ...mountOpts,
      props: { items, modelValue: 'select' },
      slots: {
        header: '<div data-testid="hdr">logo</div>',
        footer: '<div data-testid="ftr">actions</div>',
      },
    })
    expect(wrapper.find('[data-testid="hdr"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="ftr"]').exists()).toBe(true)
  })

  it('renders a badge count and omits a zero badge', () => {
    const wrapper = mount(HsNavRail, {
      ...mountOpts,
      props: {
        items: [
          { id: 'a', label: 'A', icon: 'M0 0', badge: 3 },
          { id: 'b', label: 'B', icon: 'M0 0', badge: 0 },
        ],
        modelValue: 'a',
      },
    })
    const badges = wrapper.findAll('.hs-nav-rail__badge')
    expect(badges).toHaveLength(1)
    expect(badges[0].text()).toBe('3')
  })

  it('shows an item tooltip on hover, including on a disabled item', async () => {
    const wrapper = mount(HsNavRail, {
      ...mountOpts,
      props: { items, modelValue: 'select' },
      attachTo: document.body,
    })
    expect(wrapper.findAll('.v-tooltip')).toHaveLength(0)
    await wrapper.findAll('button')[1].trigger('mouseenter')
    await vi.waitFor(() =>
      expect(document.querySelector('.v-tooltip')?.textContent).toContain(
        'Pick data first'
      )
    )
    wrapper.unmount()
  })
})

describe('HsNavRailButton', () => {
  it('passes attrs to the button and renders the sublabel', () => {
    const wrapper = mount(HsNavRailButton, {
      ...mountOpts,
      props: { icon: 'M0 0', label: 'Time zone', sublabel: 'MST' },
      attrs: { 'data-foo': 'bar' },
    })
    const button = wrapper.get('button')
    expect(button.attributes('data-foo')).toBe('bar')
    expect(wrapper.text()).toContain('MST')
  })

  it('emits click when enabled and not when disabled', async () => {
    const enabled = mount(HsNavRailButton, {
      ...mountOpts,
      props: { icon: 'M0 0', label: 'Log out' },
    })
    await enabled.get('button').trigger('click')
    expect(enabled.emitted('click')).toHaveLength(1)

    const disabled = mount(HsNavRailButton, {
      ...mountOpts,
      props: { icon: 'M0 0', label: 'Edit', disabled: true },
    })
    await disabled.get('button').trigger('click')
    expect(disabled.emitted('click')).toBeUndefined()
  })
})
