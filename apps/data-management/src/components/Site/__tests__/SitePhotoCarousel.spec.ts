import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import vuetify from '@hydroserver/design-system/vue/vuetify'
import SitePhotoCarousel from '../SitePhotoCarousel.vue'

const photo = (id: string, name: string) => ({
  id,
  name,
  type: 'Photo',
  link: `https://example.com/${id}.png`,
})

describe('SitePhotoCarousel', () => {
  it('renders nothing when the site has no photos', () => {
    const wrapper = mount(SitePhotoCarousel, {
      props: { photos: [] },
      global: { plugins: [vuetify] },
    })
    expect(wrapper.find('.site-photo-carousel').exists()).toBe(false)
  })

  it('steps through photos and wraps around', async () => {
    const wrapper = mount(SitePhotoCarousel, {
      props: { photos: [photo('a', 'Upstream'), photo('b', 'Downstream')] },
      global: { plugins: [vuetify] },
    })
    expect(wrapper.text()).toContain('Upstream')
    expect(wrapper.text()).toContain('1 of 2')

    await wrapper.get('[aria-label="Next photo"]').trigger('click')
    expect(wrapper.text()).toContain('Downstream')
    expect(wrapper.text()).toContain('2 of 2')

    await wrapper.get('[aria-label="Next photo"]').trigger('click')
    expect(wrapper.text()).toContain('1 of 2')

    await wrapper.get('[aria-label="Previous photo"]').trigger('click')
    expect(wrapper.text()).toContain('2 of 2')
  })

  it('asks the page to show every photo', async () => {
    const wrapper = mount(SitePhotoCarousel, {
      props: { photos: [photo('a', 'Upstream')] },
      global: { plugins: [vuetify] },
    })
    expect(wrapper.find('[aria-label="Next photo"]').exists()).toBe(false)
    await wrapper
      .get('[data-testid="site-photo-carousel-view-all"]')
      .trigger('click')
    expect(wrapper.emitted('view-all')).toHaveLength(1)
  })
})
