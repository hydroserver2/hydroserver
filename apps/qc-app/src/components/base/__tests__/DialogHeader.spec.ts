import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import { mdiFlagOutline } from '@mdi/js'
import { createTestVuetify } from '@/utils/test/vuetify'
import DialogHeader from '@/components/base/DialogHeader.vue'

const mountHeader = (props: Record<string, unknown>, slots = {}) =>
  mount(DialogHeader, {
    props: { icon: mdiFlagOutline, ...props },
    slots,
    global: { plugins: [createTestVuetify()] },
  })

describe('DialogHeader', () => {
  it('renders the title as a heading with a muted subtitle', () => {
    const w = mountHeader({ title: 'New qualifier', subtitle: 'Shared' })
    expect(w.find('.hs-heading').text()).toBe('New qualifier')
    const subtitle = w.find('.dialog-header__subtitle')
    expect(subtitle.text()).toBe('Shared')
    expect(subtitle.classes()).toContain('text-medium-emphasis')
  })

  it('shows the icon in a tonal avatar in the given color', () => {
    const avatar = mountHeader({ title: 'Delete?', color: 'error' }).find(
      '.v-avatar'
    )
    expect(avatar.classes()).toContain('v-avatar--variant-tonal')
    expect(avatar.classes()).toContain('text-error')
    expect(avatar.find('path').attributes('d')).toBe(mdiFlagOutline)
  })

  it('defaults to the primary color', () => {
    expect(mountHeader({ title: 'T' }).find('.v-avatar').classes()).toContain(
      'text-primary'
    )
  })

  it('takes the title and subtitle from slots', () => {
    const w = mountHeader(
      {},
      { title: 'Plot "Flow"', subtitle: '3 edits', default: '<span class="extra">chips</span>' }
    )
    expect(w.find('.hs-heading').text()).toBe('Plot "Flow"')
    expect(w.find('.dialog-header__subtitle').text()).toBe('3 edits')
    expect(w.find('.extra').text()).toBe('chips')
  })

  it('leaves out the subtitle and overline when not given', () => {
    const w = mountHeader({ title: 'T' })
    expect(w.find('.dialog-header__subtitle').exists()).toBe(false)
    expect(w.find('.dialog-header__overline').exists()).toBe(false)
  })

  it('renders an overline above the title and an append slot', () => {
    const w = mountHeader(
      { title: 'Flow', overline: 'Datastream Information' },
      { append: '<button>Download CSV</button>' }
    )
    expect(w.find('.dialog-header__overline').text()).toBe(
      'Datastream Information'
    )
    expect(w.find('button').text()).toBe('Download CSV')
  })

  it('has no close button', () => {
    expect(mountHeader({ title: 'T' }).find('button').exists()).toBe(false)
  })
})
