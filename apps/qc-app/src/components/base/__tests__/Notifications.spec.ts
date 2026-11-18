import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Snackbar } from '@uwrl/qc-utils'
import { createTestVuetify } from '@/utils/test/vuetify'
import Notifications from '@/components/base/Notifications.vue'

// Vuetify's overlay positioning reads it; jsdom doesn't provide one.
vi.stubGlobal(
  'visualViewport',
  Object.assign(new EventTarget(), { width: 1024, height: 768, scale: 1 })
)

const showSuccess = async () => {
  const w = mount(Notifications, {
    attachTo: document.body,
    global: { plugins: [createTestVuetify()] },
  })
  Snackbar.success('Draft saved.')
  await flushPromises()
  return w
}

beforeEach(() => {
  document.body.innerHTML = ''
})

describe('Notifications', () => {
  it('renders a success snack as a surface card with a success stripe', async () => {
    const w = await showSuccess()
    const card = document.querySelector<HTMLElement>('.v-snackbar__wrapper')!

    expect(card.classList).toContain('bg-surface')
    expect(card.classList).not.toContain('bg-success')

    const stripe = card.querySelector('[data-testid="notification-stripe"]')
    expect(stripe?.classList).toContain('bg-success')

    const icon = card.querySelector('[data-testid="notification-icon"]')
    expect(icon?.classList).toContain('text-success')
    expect(icon?.querySelector('svg')).not.toBeNull()
    w.unmount()
  })

  it('keeps the title and message', async () => {
    const w = await showSuccess()
    const card = document.querySelector<HTMLElement>('.v-snackbar__wrapper')!
    expect(card.textContent).toContain('Success')
    expect(card.textContent).toContain('Draft saved.')
    w.unmount()
  })
})
