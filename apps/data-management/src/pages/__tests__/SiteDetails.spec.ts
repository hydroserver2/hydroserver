import { DOMWrapper, flushPromises, mount } from '@vue/test-utils'
import { createPinia } from 'pinia'
import { describe, expect, it, vi } from 'vitest'
import type { MonitoringSite } from '@hydroserver/client'
import vuetify from '@hydroserver/design-system/vue/vuetify'
import router from '@/router/router'
import { useUserStore } from '@/store/user'
import SiteDetails from '../SiteDetails.vue'

const deleteSite = vi.hoisted(() => vi.fn())
const site = {
  id: 'site-1',
  name: 'Test Site',
  workspaceId: 'workspace-1',
} satisfies Partial<MonitoringSite>

vi.mock('@hydroserver/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@hydroserver/client')>()),
  default: {
    monitoringSites: {
      getItem: async () => site,
      getLinkedResources: async () => ({ ok: true, data: [] }),
      delete: deleteSite,
    },
    workspaces: { getItem: async () => ({ id: site.workspaceId }) },
    ratingCurves: {
      listForMonitoringSite: async () => ({ ok: true, data: [] }),
    },
  },
}))

vi.mock('@/router/router', async () => {
  const { createMemoryHistory, createRouter } =
    await vi.importActual<typeof import('vue-router')>('vue-router')
  const placeholder = { template: '<div />' }
  return {
    default: createRouter({
      history: createMemoryHistory(),
      routes: [
        { path: '/sites/:id', component: placeholder },
        { path: '/browse', component: placeholder },
      ],
    }),
  }
})

describe('Site Details deletion', () => {
  it('shows a rejected deletion in the open dialog and navigates after a successful retry', async () => {
    const error = 'This site cannot be deleted while an import is active.'
    const pinia = createPinia()
    useUserStore(pinia).user.isSuperuser = true
    deleteSite
      .mockResolvedValueOnce({ ok: false, status: 409, message: error })
      .mockResolvedValueOnce({ ok: true, status: 204, data: null })

    await router.push(`/sites/${site.id}`)
    const navigate = vi.spyOn(router, 'push')
    vi.stubGlobal('visualViewport', undefined)
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
    )
    const wrapper = mount(SiteDetails, {
      attachTo: document.body,
      global: {
        plugins: [pinia, router, vuetify],
        stubs: {
          DatastreamTable: true,
          OpenLayersMap: true,
          SiteDescription: true,
          SitePhotoCarousel: true,
          SiteTagList: true,
          VMenu: true,
        },
      },
    })

    try {
      await flushPromises()
      await wrapper.get('[data-testid="delete-site-button"]').trigger('click')
      const dialog = new DOMWrapper(document.body).get('[role="dialog"]')
      await dialog.get('input').setValue(site.name)
      const confirm = dialog
        .findAll('button')
        .find((button) => button.text() === 'Delete')!
      await confirm.trigger('click')
      await flushPromises()

      expect(deleteSite).toHaveBeenCalledExactlyOnceWith(site.id)
      expect(navigate).not.toHaveBeenCalled()
      expect(router.currentRoute.value.path).toBe(`/sites/${site.id}`)
      expect(dialog.isVisible()).toBe(true)
      const alert = dialog.get('.v-alert[role="alert"]')
      expect(alert.isVisible()).toBe(true)
      expect(alert.text()).toBe(error)

      await confirm.trigger('click')
      await flushPromises()

      expect(deleteSite).toHaveBeenCalledTimes(2)
      expect(navigate).toHaveBeenCalledExactlyOnceWith('/browse')
      await vi.waitFor(() => {
        expect(router.currentRoute.value.path).toBe('/browse')
      })
    } finally {
      wrapper.unmount()
      navigate.mockRestore()
      vi.unstubAllGlobals()
    }
  })
})
