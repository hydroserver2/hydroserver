import { mount, flushPromises } from '@vue/test-utils'
import { h } from 'vue'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'
import { VLayout } from 'vuetify/components'
import { HsNavRailButton } from '@hydroserver/design-system/vue'
;(globalThis as any).ResizeObserver ||= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}

const {
  qcDatastream,
  qcDatastreamId,
  resetState,
  clearEditTarget,
  currentView,
  selectedDrawer,
  isDrawerOpen,
  resumeDatastreamId,
  hasUnsavedChanges,
  inProgressSession,
  hasSessionOperations,
  push,
  assign,
  logout,
  showView,
} = vi.hoisted(() => {
  const { ref: r, computed: c } = require('vue') as typeof import('vue')
  const qcDatastreamId = r<string | null>(null)
  const currentView = r('Edit')
  const selectedDrawer = r('Edit')
  const isDrawerOpen = r(true)
  return {
    qcDatastreamId,
    qcDatastream: c(() =>
      qcDatastreamId.value ? { id: qcDatastreamId.value } : null
    ),
    resetState: vi.fn(() => {
      qcDatastreamId.value = null
    }),
    clearEditTarget: vi.fn(async () => {
      qcDatastreamId.value = null
    }),
    currentView,
    selectedDrawer,
    isDrawerOpen,
    resumeDatastreamId: r<string | null>(null),
    hasUnsavedChanges: r(false),
    inProgressSession: r<{ id: string } | null>(null),
    hasSessionOperations: r(false),
    push: vi.fn(async () => {}),
    assign: vi.fn(),
    logout: vi.fn(),
    showView: vi.fn((view: string) => {
      currentView.value = view
      selectedDrawer.value = view
      isDrawerOpen.value = true
    }),
  }
})

vi.mock('@/store/dataVisualization', async () => {
  const { defineStore } = await import('pinia')
  return {
    useDataVisStore: defineStore('dataVisualization', () => ({
      qcDatastream,
      qcDatastreamId,
      resetState,
      setEditTarget: vi.fn(),
      clearEditTarget,
    })),
  }
})

vi.mock('@/store/userInterface', async () => {
  const { defineStore } = await import('pinia')
  return {
    DrawerType: { Edit: 'Edit', Select: 'Select', None: '' },
    useUIStore: defineStore('userInterface', () => ({
      currentView,
      selectedDrawer,
      isDrawerOpen,
      showView,
      onRailItemClicked: vi.fn((title: string) => {
        if (selectedDrawer.value === title) {
          isDrawerOpen.value = !isDrawerOpen.value
        } else showView(title)
      }),
    })),
  }
})

vi.mock('@/store/qcSession', async () => {
  const { defineStore } = await import('pinia')
  const { ref } = await import('vue')
  return {
    useQcSessionStore: defineStore('qcSession', () => ({
      resumeDatastreamId,
      historyId: ref('h-1'),
      sessions: ref([]),
      inProgressSession,
      isReadOnly: ref(false),
      hasSessionOperations,
    })),
  }
})

vi.mock('@/store/hydroserver', async () => {
  const { defineStore } = await import('pinia')
  const { ref } = await import('vue')
  return {
    useHydroServer: defineStore('hydroserver', () => ({
      hs: ref({ session: { logout } }),
    })),
  }
})

vi.mock('@/store/workspaces', async () => {
  const { defineStore } = await import('pinia')
  const { ref } = await import('vue')
  return {
    useWorkspaceStore: defineStore('workspaces', () => ({
      selectedWorkspace: ref(null),
      clearSelection: vi.fn(),
    })),
  }
})

vi.mock('@/store/plotly', () => ({
  usePlotlyStore: () => ({ redraw: vi.fn() }),
}))

vi.mock('@/composables/useEditSession', async () => {
  const { ref } = await import('vue')
  return {
    ResumeSupersededError: class extends Error {},
    useEditSession: () => ({
      hasUnsavedChanges,
      unsavedEditCount: ref(0),
      saveDraft: vi.fn(),
      discardUnsavedEdits: vi.fn(),
      beginEditing: vi.fn(),
      startSession: vi.fn(),
    }),
  }
})

vi.mock('@/router/router', () => ({ default: { push } }))

vi.mock('@uwrl/qc-utils', () => ({
  Snackbar: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}))

vi.mock('@/components/Navigation/SelectDrawer.vue', () => ({
  default: { name: 'SelectDrawer', render: () => null },
}))
vi.mock('@/components/Navigation/PerformanceCalibration.vue', () => ({
  default: { name: 'PerformanceCalibration', render: () => null },
}))
vi.mock('@/components/Navigation/TimeZoneMenu.vue', () => ({
  default: { name: 'TimeZoneMenu', render: () => null },
}))

import NavigationRail from '@/components/Navigation/NavigationRail.vue'
import { useLeaveSession } from '@/composables/useLeaveSession'

type Wrapper = ReturnType<typeof mountRail>

const railButton = (wrapper: Wrapper, label: string) =>
  wrapper
    .findAllComponents(HsNavRailButton)
    .find((b) => b.props('label') === label)!

function mountRail() {
  return mount(
    { render: () => h(VLayout, () => [h(NavigationRail)]) },
    {
      global: {
        plugins: [createTestPinia(), createTestVuetify()],
        stubs: {
          VTooltip: true,
          VDialog: true,
        },
      },
    }
  )
}

describe('NavigationRail view switching', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    qcDatastreamId.value = 'm-1'
    resumeDatastreamId.value = 'm-1'
    currentView.value = 'Edit'
    selectedDrawer.value = 'Edit'
    hasUnsavedChanges.value = true
  })

  it('Select keeps the session, even with unsaved edits', async () => {
    const wrapper = mountRail()
    await railButton(wrapper, 'Select').trigger('click')
    await flushPromises()

    expect(currentView.value).toBe('Select')
    expect(qcDatastreamId.value).toBe('m-1')
    expect(resumeDatastreamId.value).toBe('m-1')
    expect(clearEditTarget).not.toHaveBeenCalled()
    expect(wrapper.find('.v-dialog').exists()).toBe(false)
    wrapper.unmount()
  })

  it('Edit returns to the editor from the Select view', async () => {
    currentView.value = 'Select'
    selectedDrawer.value = 'Select'
    const wrapper = mountRail()
    const editRail = railButton(wrapper, 'Edit')
    expect(editRail.attributes('aria-disabled')).toBeUndefined()
    await editRail.trigger('click')
    await flushPromises()

    expect(currentView.value).toBe('Edit')
    expect(qcDatastreamId.value).toBe('m-1')
    wrapper.unmount()
  })

  it('Edit stays disabled with no edit target', async () => {
    qcDatastreamId.value = null
    currentView.value = 'Select'
    selectedDrawer.value = 'Select'
    const wrapper = mountRail()
    const editRail = railButton(wrapper, 'Edit')
    expect(editRail.attributes('aria-disabled')).toBe('true')
    await editRail.trigger('click')
    await flushPromises()

    expect(currentView.value).toBe('Select')
    wrapper.unmount()
  })
})

describe('NavigationRail items', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    currentView.value = 'Select'
    selectedDrawer.value = 'Select'
  })

  it('offers Select and Edit with Select active', () => {
    qcDatastreamId.value = 'm-1'
    const wrapper = mountRail()
    expect(railButton(wrapper, 'Select').props('active')).toBe(true)
    expect(railButton(wrapper, 'Edit').props('active')).toBe(false)
    wrapper.unmount()
  })

  it('Edit points back to the editor when there is an edit target', () => {
    qcDatastreamId.value = 'm-1'
    const wrapper = mountRail()
    const edit = railButton(wrapper, 'Edit')
    expect(edit.props('disabled')).toBeFalsy()
    expect(edit.props('tooltip')).toBe('Back to the editor')
    wrapper.unmount()
  })

  it('Edit explains how to enable it when there is no edit target', () => {
    qcDatastreamId.value = null
    const wrapper = mountRail()
    const edit = railButton(wrapper, 'Edit')
    expect(edit.props('disabled')).toBe(true)
    expect(edit.props('tooltip')).toBe('Edit a datastream from its row first.')
    wrapper.unmount()
  })

  it('Workspaces asks to select one when none is selected', () => {
    const wrapper = mountRail()
    expect(railButton(wrapper, 'Workspaces').props('tooltip')).toBe(
      'Select a workspace'
    )
    wrapper.unmount()
  })
})

describe('NavigationRail leaving the editor', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    qcDatastreamId.value = 'm-1'
    resumeDatastreamId.value = 'm-1'
    currentView.value = 'Edit'
    selectedDrawer.value = 'Edit'
    hasUnsavedChanges.value = false
    inProgressSession.value = null
    hasSessionOperations.value = false
    vi.stubGlobal('location', { ...window.location, assign })
  })

  it('Home clears the resume pointer before reloading', async () => {
    const wrapper = mountRail()
    await wrapper.find('button[aria-label="Home"]').trigger('click')
    await flushPromises()

    expect(resumeDatastreamId.value).toBeNull()
    expect(qcDatastreamId.value).toBeNull()
    expect(currentView.value).toBe('Select')
    expect(assign).toHaveBeenCalledWith('/')
    wrapper.unmount()
  })

  it('logging out ends the session first', async () => {
    const wrapper = mountRail()
    await wrapper.find('[data-testid="nav-rail-logout"]').trigger('click')
    await flushPromises()

    expect(resumeDatastreamId.value).toBeNull()
    expect(qcDatastreamId.value).toBeNull()
    // Logging out redirects; the session ends before it does.
    expect(logout).toHaveBeenCalledWith('/browse')
    wrapper.unmount()
  })

  // The router guard runs the leave flow for in-app navigation, so the rail
  // only navigates.
  it('switching workspace navigates and leaves the session to the guard', async () => {
    const wrapper = mountRail()
    await wrapper.find('[data-testid="nav-rail-workspaces"]').trigger('click')
    await flushPromises()

    expect(push).toHaveBeenCalledWith({
      name: 'Workspaces',
      query: { switch: '1' },
    })
    expect(clearEditTarget).not.toHaveBeenCalled()
    expect(resumeDatastreamId.value).toBe('m-1')
    wrapper.unmount()
  })

  it('asks about unsaved edits and stays put when the user cancels', async () => {
    hasUnsavedChanges.value = true
    inProgressSession.value = { id: 'qcs-1' }
    const wrapper = mountRail()
    await wrapper.find('button[aria-label="Home"]').trigger('click')
    await flushPromises()

    const { leavePrompt, cancelLeave } = useLeaveSession()
    expect(leavePrompt.value?.kind).toBe('unsaved')
    expect(assign).not.toHaveBeenCalled()

    cancelLeave()
    await flushPromises()

    expect(assign).not.toHaveBeenCalled()
    expect(qcDatastreamId.value).toBe('m-1')
    expect(resumeDatastreamId.value).toBe('m-1')
    wrapper.unmount()
  })
})
