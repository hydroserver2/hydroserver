import { mount } from '@vue/test-utils'
import { describe, it, expect } from 'vitest'
import { createTestVuetify } from '@/utils/test/vuetify'
import EditSessionActions from '@/components/EditData/EditSessionActions.vue'

type ActionsProps = InstanceType<typeof EditSessionActions>['$props']

const mountActions = (props: ActionsProps) =>
  mount(EditSessionActions, {
    props,
    global: { plugins: [createTestVuetify()] },
  })

const has = (w: ReturnType<typeof mountActions>, id: string) =>
  w.find(`[data-testid="${id}"]`).exists()

describe('EditSessionActions', () => {
  it('shows Save, Discard and Commit while a session is in progress', () => {
    const w = mountActions({ inProgress: true })
    for (const id of ['exit-save-btn', 'exit-discard-btn', 'exit-commit-btn']) {
      expect(has(w, id)).toBe(true)
    }
    expect(has(w, 'exit-new-session-btn')).toBe(false)
  })

  it('keeps them, disabled, while a committed session is viewed', () => {
    const w = mountActions({
      inProgress: true,
      saveDisabled: true,
      discardDisabled: true,
      commitDisabled: true,
    })
    for (const id of ['exit-save-btn', 'exit-discard-btn', 'exit-commit-btn']) {
      expect(w.find(`[data-testid="${id}"]`).attributes('disabled')).toBeDefined()
    }
    expect(has(w, 'exit-new-session-btn')).toBe(false)
  })

  it('offers New session and Close only when no session is in progress', async () => {
    const w = mountActions({ inProgress: false, canStartSession: true })
    expect(has(w, 'exit-new-session-btn')).toBe(true)
    expect(has(w, 'exit-close-btn')).toBe(true)
    expect(has(w, 'exit-save-btn')).toBe(false)
    await w.find('[data-testid="exit-new-session-btn"]').trigger('click')
    expect(w.emitted('new-session')).toHaveLength(1)
  })
})
