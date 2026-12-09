import { HsEmptyState } from '@hydroserver/design-system/vue'
import { mount, flushPromises } from '@vue/test-utils'
import { describe, it, expect, afterEach } from 'vitest'
import { createTestVuetify } from '@/utils/test/vuetify'
import StartEditingDialog from '@/components/EditData/StartEditingDialog.vue'
import { mdiCheck, mdiPencil } from '@mdi/js'
;(globalThis as any).ResizeObserver ||= class {
  observe() {}
  unobserve() {}
  disconnect() {}
}
// jsdom has no visualViewport; Vuetify's overlay positioning reads it.
;(globalThis as any).visualViewport ||= {
  addEventListener() {},
  removeEventListener() {},
  offsetLeft: 0,
  offsetTop: 0,
  width: 1024,
  height: 768,
  scale: 1,
}

const source = { id: 'src-1', name: 'Raw Temp' } as any

const options = [
  {
    historyId: 'h-1',
    managed: {
      id: 'mgd-1',
      name: 'Temp (QC)',
      valueCount: 1234,
      processingLevel: { name: 'Quality Controlled' },
    },
    sessions: [
      {
        id: 's-1',
        status: 'in_progress',
        createdAt: '2025-01-05T09:00:00Z',
        phenomenonTimeStart: '2025-01-05T00:00:00Z',
        phenomenonTimeEnd: '2025-01-15T00:00:00Z',
        description: '',
      },
      {
        id: 's-0',
        status: 'committed',
        createdAt: '2024-12-01T09:00:00Z',
        description: 'Removed spikes',
        phenomenonTimeStart: '2024-12-01T00:00:00',
        phenomenonTimeEnd: '2024-12-31T00:00:00',
      },
    ],
  },
  { historyId: 'h-2', managed: { id: 'mgd-2', name: 'Temp (QC v2)' }, sessions: [] },
] as any

// The delete confirmation is a v-dialog, whose content Vuetify teleports
// out of the wrapper, so it is queried through the document instead.
const mountDialog = (props: Record<string, unknown> = {}) =>
  mount(StartEditingDialog, {
    props: { source, options, ...props },
    global: { plugins: [createTestVuetify()] },
    attachTo: document.body,
  })

const inDialog = (testId: string) =>
  document.querySelector(`[data-testid="${testId}"]`)

const clickInDialog = async (testId: string) => {
  const el = inDialog(testId)
  if (!el) throw new Error(`${testId} is not in the dialog`)
  ;(el as HTMLElement).click()
  await flushPromises()
}

afterEach(() => {
  document.body.innerHTML = ''
})

describe('StartEditingDialog', () => {
  it('lists managed datastreams and labels in-progress vs committed sessions', () => {
    const w = mountDialog()
    expect(w.text()).toContain('Raw Temp')
    expect(w.text()).toContain('Temp (QC)')
    expect(w.text()).toContain('In progress')
    expect(w.text()).toContain('Committed')
  })

  it('offers Continue on the in-progress session row, not in the header', () => {
    const w = mountDialog()
    // mgd-1 has an in-progress session: continuing hangs off that row.
    expect(w.find('[data-testid="edit-managed-mgd-1"]').exists()).toBe(false)
    expect(w.find('[data-testid="continue-session-s-1"]').text()).toContain(
      'Continue'
    )
    // mgd-2 has none, so the header offers starting one.
    expect(w.find('[data-testid="edit-managed-mgd-2"]').text()).toContain(
      'Start new'
    )
  })

  it('heads the timeline with the start-a-session node, above the sessions', () => {
    const w = mountDialog()
    const ids = w
      .findAll('.v-timeline-item')
      .map((el) => el.attributes('data-testid') ?? 'new-session-node')
    // mgd-1 has an in-progress session, so only mgd-2 offers the node.
    expect(w.find('[data-testid="edit-managed-mgd-1"]').exists()).toBe(false)
    expect(w.find('[data-testid="edit-managed-mgd-2"]').text()).toContain(
      'Start new session'
    )
    // Each timeline is headed by its start node; mgd-1's says why it can't.
    expect(ids).toEqual([
      'session-blocked-mgd-1',
      'chooser-session-s-0',
      'chooser-session-s-1',
      'new-session-node',
    ])
  })

  it('says why a new session cannot start while one is in progress', () => {
    const w = mountDialog()
    const blocked = w.find('[data-testid="session-blocked-mgd-1"]')
    expect(blocked.text()).toContain(
      'A session is in progress. Continue it, or delete it to start a new one.'
    )
    expect(blocked.find('button').exists()).toBe(false)
    expect(w.find('[data-testid="session-blocked-mgd-2"]').exists()).toBe(false)
  })

  it('renders sessions as a timeline, marked by status', () => {
    const w = mountDialog()
    const item = (id: string) => w.find(`[data-testid="chooser-session-${id}"]`)

    expect(w.findAll('.v-timeline-item[data-testid^="chooser-session-"]'))
      .toHaveLength(2)
    expect(item('s-1').classes()).toContain('qc-timeline__item--active')
    expect(item('s-1').find(`path[d="${mdiPencil}"]`).exists()).toBe(true)
    expect(item('s-0').classes()).toContain('qc-timeline__item--done')
    expect(item('s-0').find(`path[d="${mdiCheck}"]`).exists()).toBe(true)
  })

  it('offers delete only on the in-progress session', () => {
    const w = mountDialog()
    expect(w.find('[data-testid="delete-session-s-1"]').exists()).toBe(true)
    expect(w.find('[data-testid="delete-session-s-0"]').exists()).toBe(false)
    expect(w.find('[data-testid="continue-session-s-0"]').exists()).toBe(false)
  })

  it('drops the In progress chip but keeps the state readable', () => {
    const w = mountDialog()
    const active = w.find('[data-testid="chooser-session-s-1"]')
    // The Continue button already says the row is in progress.
    expect(active.find('.v-chip').exists()).toBe(false)
    expect(active.find('.d-sr-only').text()).toBe('In progress')
    // A committed row has no button, so its chip is the only cue.
    const done = w.find('[data-testid="chooser-session-s-0"]')
    expect(done.find('.v-chip').text()).toBe('Committed')
    expect(done.find('.d-sr-only').exists()).toBe(false)
  })

  it('asks for confirmation, then emits deleteSession for that session', async () => {
    const w = mountDialog()
    await w.find('[data-testid="delete-session-s-1"]').trigger('click')
    expect(inDialog('confirm-delete-session-s-1')).not.toBeNull()
    await clickInDialog('confirm-delete-session-s-1')
    const [option, sessionId] = w.emitted('deleteSession')![0]
    expect(option).toMatchObject({ historyId: 'h-1' })
    expect(sessionId).toBe('s-1')
  })

  it('cancelling the confirmation emits nothing', async () => {
    const w = mountDialog()
    await w.find('[data-testid="delete-session-s-1"]').trigger('click')
    await clickInDialog('cancel-delete')
    expect(w.emitted('deleteSession')).toBeUndefined()
  })

  it('warns that the delete cannot be undone', async () => {
    const w = mountDialog()
    await w.find('[data-testid="delete-session-s-1"]').trigger('click')
    const dialog = inDialog('delete-session-dialog')!
    expect(dialog.textContent).toContain('Delete this session?')
    expect(dialog.textContent).toContain('cannot be undone')
    expect(dialog.textContent).toContain(
      "managed datastream's observations and earlier sessions are untouched"
    )
    expect(inDialog('delete-session-chain')).toBeNull()
    expect(inDialog('delete-session-dependents-note')).toBeNull()
    expect(inDialog('delete-session-acknowledge')).toBeNull()
  })

  it('formats session date ranges readably', () => {
    const w = mountDialog()
    expect(w.text()).toContain('Dec 1 – Dec 31, 2024')
  })

  it('shows the period alongside the description on a described session', () => {
    const w = mountDialog()
    // s-0 is committed and described, so the description takes the title and
    // the window has to surface underneath it.
    expect(w.text()).toContain('Removed spikes')
    expect(w.text()).toContain('Dec 1 – Dec 31, 2024')
  })

  it('shows a recap line with processing level, observations, and sessions', () => {
    const w = mountDialog()
    expect(w.text()).toContain('Quality Controlled')
    expect(w.text()).toContain('1,234 obs')
    expect(w.text()).toContain('2 sessions, 1 in progress')
  })

  it('asks for confirmation, then emits delete with the chosen option', async () => {
    const w = mountDialog()
    await w.find('[data-testid="delete-managed-mgd-1"]').trigger('click')
    await flushPromises()
    expect(inDialog('delete-managed-dialog')?.textContent).toContain('Temp (QC)')
    expect(w.emitted('delete')).toBeUndefined()
    await clickInDialog('confirm-delete-mgd-1')
    expect(w.emitted('delete')![0][0]).toMatchObject({ historyId: 'h-1' })
  })

  it('emits edit from the in-progress row and from the header', async () => {
    const w = mountDialog()
    await w.find('[data-testid="continue-session-s-1"]').trigger('click')
    expect(w.emitted('edit')![0][0]).toMatchObject({ historyId: 'h-1' })
    await w.find('[data-testid="edit-managed-mgd-2"]').trigger('click')
    expect(w.emitted('edit')![1][0]).toMatchObject({ historyId: 'h-2' })
  })

  it('emits create and cancel', async () => {
    const w = mountDialog()
    await w.find('[data-testid="chooser-create-managed"]').trigger('click')
    expect(w.emitted('create')).toHaveLength(1)
    await w.find('[data-testid="chooser-cancel"]').trigger('click')
    expect(w.emitted('cancel')).toHaveLength(1)
  })

  it('shows an empty hint with only the create option when there are no managed datastreams', () => {
    const w = mountDialog({ options: [] })
    const empty = w.findComponent(HsEmptyState)
    expect(empty.props('title')).toBe('No QC datastreams for this source yet.')
    expect(empty.props('compact')).toBe(true)
    expect(w.text()).toContain('Create one to start editing.')
    const create = w.find('[data-testid="chooser-create-managed"]')
    expect(create.classes()).toContain('v-btn--variant-tonal')
  })

  it('keeps creating a managed datastream secondary to starting a session', () => {
    const w = mountDialog()
    const create = w.find('[data-testid="chooser-create-managed"]')
    expect(create.classes()).toContain('v-btn--variant-text')
  })
})

describe('StartEditingDialog session deletion', () => {
  // s-0 committed, s-1 built on it, s-2 built on s-1.
  const chained = [
    {
      historyId: 'h-1',
      managed: { id: 'mgd-1', name: 'Temp (QC)' },
      sessions: [
        {
          id: 's-0',
          status: 'committed',
          createdAt: '2024-12-01T09:00:00Z',
          description: 'First pass',
          phenomenonTimeStart: '2024-12-01T00:00:00Z',
          phenomenonTimeEnd: '2024-12-31T00:00:00Z',
          dependencyIds: [],
        },
        {
          id: 's-1',
          status: 'committed',
          createdAt: '2025-01-05T09:00:00Z',
          description: 'Second pass',
          phenomenonTimeStart: '2025-01-05T00:00:00Z',
          phenomenonTimeEnd: '2025-01-15T00:00:00Z',
          dependencyIds: ['s-0'],
        },
        {
          id: 's-2',
          status: 'in_progress',
          createdAt: '2025-02-01T09:00:00Z',
          description: 'Third pass',
          phenomenonTimeStart: '2025-02-01T00:00:00Z',
          phenomenonTimeEnd: '2025-02-10T00:00:00Z',
          dependencyIds: ['s-1'],
        },
      ],
    },
  ] as any

  const mountChained = () =>
    mount(StartEditingDialog, {
      props: { source, options: chained },
      global: { plugins: [createTestVuetify()] },
      attachTo: document.body,
    })

  const openDeleteFor = async (id: string) => {
    const w = mountChained()
    await w.find(`[data-testid="delete-session-${id}"]`).trigger('click')
    return w
  }

  it('offers delete on the in-progress session only, never a commit', () => {
    const w = mountChained()
    expect(w.find('[data-testid="delete-session-s-2"]').exists()).toBe(true)
    expect(w.find('[data-testid="delete-session-s-1"]').exists()).toBe(false)
    expect(w.find('[data-testid="delete-session-s-0"]').exists()).toBe(false)
  })

  it('names the session and deletes it without an acknowledgement', async () => {
    const w = await openDeleteFor('s-2')
    const dialog = inDialog('delete-session-dialog')!
    expect(dialog.textContent).toContain('Delete this session?')
    expect(dialog.textContent).toContain('Third pass')
    expect(inDialog('delete-session-acknowledge')).toBeNull()

    const confirm = inDialog('confirm-delete-session-s-2') as HTMLButtonElement
    expect(confirm.disabled).toBe(false)
    await clickInDialog('confirm-delete-session-s-2')
    expect(w.emitted('deleteSession')![0][1]).toBe('s-2')
  })

  it('labels the trash button for the one session it removes', () => {
    const w = mountChained()
    expect(
      w.find('[data-testid="delete-session-s-2"]').attributes('title')
    ).toBe('Delete this session')
  })

  it('does not offer delete on a committed session, even the newest', () => {
    const lone = [
      {
        historyId: 'h-9',
        managed: { id: 'mgd-9', name: 'Temp (QC solo)' },
        sessions: [
          {
            id: 's-solo',
            status: 'committed',
            createdAt: '2025-03-01T09:00:00Z',
            description: 'Only pass',
            phenomenonTimeStart: '2025-03-01T00:00:00Z',
            phenomenonTimeEnd: '2025-03-05T00:00:00Z',
            dependencyIds: [],
          },
        ],
      },
    ] as any
    const w = mountDialog({ options: lone })
    expect(w.find('[data-testid="delete-session-s-solo"]').exists()).toBe(false)
    // The managed datastream keeps its own delete, which removes its
    // observations along with every session.
    expect(w.find('[data-testid="delete-managed-mgd-9"]').exists()).toBe(true)
  })
})
