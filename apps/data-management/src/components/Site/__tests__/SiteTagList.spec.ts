import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import vuetify from '@hydroserver/design-system/vue/vuetify'
import { VCombobox } from 'vuetify/components'
import SiteTagList from '../SiteTagList.vue'

const { setTagMock, updateMock, deleteTagMock, getTagKeysMock } = vi.hoisted(
  () => ({
    setTagMock: vi.fn(),
    updateMock: vi.fn(),
    deleteTagMock: vi.fn(),
    getTagKeysMock: vi.fn(),
  })
)

vi.mock('@hydroserver/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hydroserver/client')>()),
  default: {
    monitoringSites: {
      setTag: setTagMock,
      update: updateMock,
      deleteTag: deleteTagMock,
      getTagKeys: getTagKeysMock,
    },
  },
}))

vi.mock('@/utils/notifications', () => ({ Snackbar: { error: vi.fn() } }))

describe('SiteTagList', () => {
  it('shows each tag as a key with its value and links URLs', () => {
    const wrapper = mount(SiteTagList, {
      props: {
        tags: {
          watershed: 'Logan River',
          homepage: 'https://lro.usu.edu',
        },
      },
      global: { plugins: [vuetify] },
    })
    const watershed = wrapper.get('[data-testid="site-tag-watershed"]')
    expect(watershed.get('dt').text()).toBe('watershed')
    expect(watershed.get('dd').text()).toBe('Logan River')
    const link = wrapper.get('[data-testid="site-tag-homepage"] a')
    expect(link.attributes('href')).toBe('https://lro.usu.edu')
    expect(wrapper.find('[data-testid="edit-site-tags-button"]').exists()).toBe(
      false
    )
  })

  it('lists tags alphabetically by key, ignoring case', () => {
    const wrapper = mount(SiteTagList, {
      props: {
        tags: { watershed: 'a', HUC10: 'b', bank: 'c', HUC2: 'd', Access: 'e' },
      },
      global: { plugins: [vuetify] },
    })
    const keys = wrapper.findAll('dt').map((dt) => dt.text())
    expect(keys).toEqual(['Access', 'bank', 'HUC2', 'HUC10', 'watershed'])
  })

  it('hides the filter when there are only a few tags', () => {
    const wrapper = mount(SiteTagList, {
      props: { tags: { watershed: 'Logan River', network: 'LRO' } },
      global: { plugins: [vuetify] },
    })
    expect(wrapper.find('[data-testid="site-tag-filter"]').exists()).toBe(false)
  })

  it('filters long tag lists by key or value, ignoring case', async () => {
    const tags = {
      watershed: 'Logan River',
      network: 'Logan River Observatory',
      datalogger: 'Campbell Scientific CR1000X',
      telemetry: 'Cellular modem',
      power: 'Solar panel and battery',
      access: 'Park at the pull-out by the bridge',
      bank: 'East bank',
    }
    const wrapper = mount(SiteTagList, {
      props: { tags },
      global: { plugins: [vuetify] },
    })
    const input = wrapper.get('[data-testid="site-tag-filter"] input')

    await input.setValue('LOGAN')
    expect(wrapper.findAll('.site-tag-list__item')).toHaveLength(2)
    expect(wrapper.text()).toContain('2 of 7 tags')

    await input.setValue('power')
    const keys = wrapper.findAll('dt').map((dt) => dt.text())
    expect(keys).toEqual(['power'])

    await input.setValue('no such tag')
    expect(wrapper.findAll('.site-tag-list__item')).toHaveLength(0)
    expect(wrapper.text()).toContain('No tags match “no such tag”.')
  })

  it('shows an empty state and the edit button for editors', () => {
    const wrapper = mount(SiteTagList, {
      props: { tags: {}, canEdit: true },
      global: { plugins: [vuetify] },
    })
    expect(wrapper.text()).toContain('No tags yet.')
    expect(wrapper.find('[data-testid="edit-site-tags-button"]').exists()).toBe(
      true
    )
  })
})

describe('SiteTagList editing', () => {
  const tags = { watershed: 'Logan River', network: 'LRO' }

  const mounted: ReturnType<typeof mount>[] = []

  beforeEach(() => {
    // Vuetify's combobox and dialog measure themselves; jsdom has no layout.
    vi.stubGlobal('visualViewport', {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    setTagMock.mockReset()
    updateMock.mockReset()
    deleteTagMock.mockReset()
    getTagKeysMock.mockReset()
    getTagKeysMock.mockResolvedValue({ ok: true, data: {} })
  })

  afterEach(() => {
    mounted.splice(0).forEach((wrapper) => wrapper.unmount())
    vi.unstubAllGlobals()
    document.body.innerHTML = ''
  })

  function mountEditable() {
    const wrapper = mount(SiteTagList, {
      props: {
        tags,
        canEdit: true,
        monitoringSiteId: 'site-1',
        workspaceId: 'ws-1',
      },
      global: { plugins: [vuetify] },
      attachTo: document.body,
    })
    mounted.push(wrapper)
    return wrapper
  }

  it('shows row actions only after Edit tags, and hides them on Done', async () => {
    const wrapper = mountEditable()
    expect(wrapper.find('[aria-label="Edit tag watershed"]').exists()).toBe(
      false
    )

    await wrapper.get('[data-testid="edit-site-tags-button"]').trigger('click')
    expect(wrapper.find('[aria-label="Edit tag watershed"]').exists()).toBe(
      true
    )
    expect(wrapper.find('[aria-label="Delete tag network"]').exists()).toBe(
      true
    )

    await wrapper.get('[data-testid="done-site-tags-button"]').trigger('click')
    expect(wrapper.find('[aria-label="Edit tag watershed"]').exists()).toBe(
      false
    )
  })

  it('saves one edited tag and reports the updated site', async () => {
    const updated = { id: 'site-1', tags: { ...tags, watershed: 'Bear River' } }
    setTagMock.mockResolvedValue({ ok: true, data: updated })
    const wrapper = mountEditable()

    await wrapper.get('[data-testid="edit-site-tags-button"]').trigger('click')
    await wrapper.get('[aria-label="Edit tag watershed"]').trigger('click')
    const form = wrapper.get('[data-testid="site-tag-form"]')
    const inputs = form.findAll('input')
    expect((inputs[0].element as HTMLInputElement).value).toBe('watershed')
    await inputs[1].setValue('Bear River')
    await form.trigger('submit')
    await flushPromises()

    expect(setTagMock).toHaveBeenCalledWith('site-1', 'watershed', 'Bear River')
    expect(wrapper.emitted('updated')).toEqual([[updated]])
    expect(wrapper.find('[data-testid="site-tag-form"]').exists()).toBe(false)
  })

  it('offers sorted workspace keys and values and saves an edited key', async () => {
    getTagKeysMock.mockResolvedValue({
      ok: true,
      data: {
        watershed: ['West', 'central', 'East'],
        network: ['LRO'],
        Basin: ['upper', 'Lower'],
      },
    })
    const updated = { id: 'site-1', tags: { network: 'LRO', Basin: 'Lower' } }
    updateMock.mockResolvedValue({ ok: true, data: updated })
    const wrapper = mountEditable()

    await wrapper.get('[data-testid="edit-site-tags-button"]').trigger('click')
    await wrapper.get('[aria-label="Edit tag watershed"]').trigger('click')
    await flushPromises()

    const form = wrapper.get('[data-testid="site-tag-form"]')
    const [keyField, valueField] = form.findAllComponents(VCombobox)
    expect(getTagKeysMock).toHaveBeenCalledWith({ workspaceId: 'ws-1' })
    expect(keyField.props('items')).toEqual(['Basin', 'network', 'watershed'])
    expect(valueField.props('items')).toEqual(['central', 'East', 'West'])

    await keyField.get('input').setValue('network')
    await form.trigger('submit')
    await flushPromises()
    expect(updateMock).not.toHaveBeenCalled()
    expect(form.text()).toContain('This site already has that key.')

    await keyField.get('input').setValue('Basin')
    expect(valueField.props('items')).toEqual(['Lower', 'upper'])
    await valueField.get('input').setValue('Lower')
    await form.trigger('submit')
    await flushPromises()

    expect(updateMock).toHaveBeenCalledWith(
      { id: 'site-1', tags: { Basin: 'Lower' } },
      { id: 'site-1', tags: { watershed: 'Logan River' } }
    )
    expect(wrapper.emitted('updated')).toEqual([[updated]])
  })

  it('will not add a key the site already has', async () => {
    const wrapper = mountEditable()

    await wrapper.get('[data-testid="edit-site-tags-button"]').trigger('click')
    await wrapper.get('[data-testid="add-site-tag-button"]').trigger('click')
    const form = wrapper.get('[data-testid="site-tag-form"]')
    const inputs = form.findAll('input')
    await inputs[0].setValue('network')
    await inputs[1].setValue('Something else')
    await form.trigger('submit')
    await flushPromises()

    expect(setTagMock).not.toHaveBeenCalled()
    expect(wrapper.text()).toContain('This site already has that key.')
  })

  it('deletes a tag after confirmation', async () => {
    const updated = { id: 'site-1', tags: { watershed: 'Logan River' } }
    deleteTagMock.mockResolvedValue({ ok: true, data: updated })
    const wrapper = mountEditable()

    await wrapper.get('[data-testid="edit-site-tags-button"]').trigger('click')
    await wrapper.get('[aria-label="Delete tag network"]').trigger('click')
    await flushPromises()
    const confirm = document.body.querySelector(
      '[data-testid="confirm-delete-site-tag"]'
    ) as HTMLButtonElement
    expect(confirm).not.toBeNull()
    confirm.click()
    await flushPromises()

    expect(deleteTagMock).toHaveBeenCalledWith('site-1', 'network')
    expect(wrapper.emitted('updated')).toEqual([[updated]])
  })
})
