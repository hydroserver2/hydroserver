import { enableAutoUnmount, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it } from 'vitest'
import vuetify from '@hydroserver/design-system/vue/vuetify'
import SitePhotoCarousel from '../SitePhotoCarousel.vue'

enableAutoUnmount(afterEach)

const photo = (id: string, name: string) => ({
  id,
  name,
  type: 'Photo',
  link: `https://example.com/${id}.png`,
})

describe('SitePhotoCarousel', () => {
  it('renders nothing when the site has no photos', () => {
    const wrapper = mount(SitePhotoCarousel, {
      props: { photo: null, index: 0, total: 0 },
      global: { plugins: [vuetify] },
    })
    expect(wrapper.find('.site-photo-carousel').exists()).toBe(false)
  })

  it('shows its place among all photos and asks for the neighbors', async () => {
    const wrapper = mount(SitePhotoCarousel, {
      props: { photo: photo('a', 'Upstream'), index: 10, total: 15 },
      global: { plugins: [vuetify] },
    })
    expect(wrapper.text()).toContain('Upstream')
    expect(wrapper.text()).toContain('11 of 15')

    await wrapper.get('[aria-label="Next photo"]').trigger('click')
    await wrapper.get('[aria-label="Previous photo"]').trigger('click')
    expect(wrapper.emitted('next')).toHaveLength(1)
    expect(wrapper.emitted('previous')).toHaveLength(1)
  })

  it('asks the page to show all photos', async () => {
    const wrapper = mount(SitePhotoCarousel, {
      props: { photo: photo('a', 'Upstream'), index: 0, total: 1 },
      global: { plugins: [vuetify] },
    })
    expect(wrapper.find('[aria-label="Next photo"]').exists()).toBe(false)
    await wrapper
      .get('[data-testid="site-photo-carousel-view-all"]')
      .trigger('click')
    expect(wrapper.emitted('view-all')).toHaveLength(1)
  })
})
