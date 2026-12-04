import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'

const { list, get, names } = vi.hoisted(() => ({
  list: vi.fn(),
  get: vi.fn(),
  names: vi.fn(),
}))
vi.mock('@hydroserver/client', () => ({
  default: {
    datastreams: { list, get },
    units: { list: names },
    methods: { list: names },
    observedProperties: { list: names },
    processingLevels: { list: names },
  },
}))

import { useSiteDatastreams } from '../useSiteDatastreams'

const row = (id: string, extra = {}) => ({
  id,
  name: id,
  monitoringSiteId: 'site',
  unitId: 'u1',
  methodId: 'm1',
  tags: {},
  ...extra,
})
const ok = (data: unknown, extra = {}) => ({ ok: true, status: 200, data, ...extra })
const settle = async () => {
  await vi.advanceTimersByTimeAsync(300)
  await nextTick()
}

function setup(openId = '') {
  const search = ref('')
  const open = ref(openId)
  const scope = effectScope()
  const state = scope.run(() =>
    useSiteDatastreams(ref('site'), search, open)
  )!
  return { search, open, state, scope }
}

describe('useSiteDatastreams', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    list.mockReset().mockResolvedValue(
      ok([row('a'), row('b')], {
        meta: { numberMatched: 40 },
        included: { units: [{ id: 'u1', name: 'Volt' }] },
      })
    )
    get.mockReset().mockImplementation(async (id) =>
      ok(row(id, { name: `${id} full` }), {
        included: {
          units: [{ id: 'u1', name: 'Volt' }],
          methods: [{ id: 'm1', name: 'Sensor' }],
        },
      })
    )
    names.mockReset().mockResolvedValue(
      ok([
        { id: 'x1', name: 'Same name' },
        { id: 'x2', name: 'same name' },
      ])
    )
  })
  afterEach(() => vi.useRealTimers())

  it('asks for one page of 25 and no filter names', async () => {
    const { state } = setup()
    await settle()
    expect(list).toHaveBeenCalledTimes(1)
    expect(list.mock.calls[0][0]).toMatchObject({
      monitoringSiteId: ['site'],
      include: ['unit'],
      sortby: ['name'],
      offset: 0,
      limit: 25,
    })
    expect(names).not.toHaveBeenCalled()
    expect(state.items.value[0].unitName).toBe('Volt')
    expect(state.siteTotal.value).toBe(40)
  })

  it('turns a filter into every id with that name before asking', async () => {
    const { search, state } = setup()
    await settle()
    list.mockClear()
    search.value = 'method:"SAME NAME"'
    await settle()
    expect(names).toHaveBeenCalledTimes(4)
    expect(list).toHaveBeenCalledTimes(1)
    expect(list.mock.calls[0][0]).toMatchObject({
      methodId: ['x1', 'x2'],
      offset: 0,
    })
    // The tab keeps counting the whole site.
    expect(state.siteTotal.value).toBe(40)
  })

  it('matches nothing for a name the site does not use', async () => {
    const { search } = setup()
    await settle()
    list.mockClear()
    search.value = 'unit:Furlong'
    await settle()
    expect(list.mock.lastCall![0].unitId).toEqual([
      '00000000-0000-0000-0000-000000000000',
    ])
  })

  it('shows the loaded row at once, then adds its related records', async () => {
    const { open, state } = setup()
    await settle()
    open.value = 'b'
    expect(state.open.value).toMatchObject({ name: 'b', unitName: 'Volt' })
    expect(state.openState.value).toBe('loading')
    await settle()
    expect(state.open.value).toMatchObject({
      name: 'b full',
      method: { name: 'Sensor' },
    })
    expect(list).toHaveBeenCalledTimes(1)
  })

  it('ignores details that arrive after another datastream was opened', async () => {
    const { open, state } = setup()
    await settle()
    let finish!: (value: unknown) => void
    get.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)))
    open.value = 'a'
    open.value = 'b'
    await settle()
    finish(ok(row('a')))
    await settle()
    expect(state.open.value?.id).toBe('b')
  })

  it('reports a datastream from another site as missing', async () => {
    get.mockResolvedValue(ok(row('z', { monitoringSiteId: 'other' })))
    const { state } = setup('z')
    await settle()
    expect(state.open.value).toBeNull()
    expect(state.openState.value).toBe('missing')
  })

  it('keeps the card and the open details in step, and counts deletions', async () => {
    const { state } = setup('a')
    await settle()
    state.update('a', { tags: { depth: '1 m' } })
    expect(state.open.value?.tags).toEqual({ depth: '1 m' })
    expect(state.items.value[0].tags).toEqual({ depth: '1 m' })

    state.remove('a')
    expect(state.items.value.map(({ id }) => id)).toEqual(['b'])
    expect(state.total.value).toBe(39)
    expect(state.siteTotal.value).toBe(39)
  })

  it('restarts paging after an edit and discards an in-flight page', async () => {
    const { state } = setup('b')
    await settle()

    let finishOldPage!: (value: unknown) => void
    list
      .mockImplementationOnce(
        () => new Promise((resolve) => (finishOldPage = resolve))
      )
      .mockResolvedValueOnce(
        ok([row('b', { name: 'A renamed stream' }), row('a')], {
          meta: { numberMatched: 40 },
        })
      )
    const oldPage = state.loadMore()
    expect(list.mock.lastCall![0].offset).toBe(2)

    get.mockResolvedValueOnce(ok(row('b', { name: 'A renamed stream' })))
    await state.refresh('b', { reloadList: true })
    expect(list.mock.lastCall![0].offset).toBe(0)
    finishOldPage(ok([row('a'), row('c')], { meta: { numberMatched: 40 } }))
    await oldPage

    expect(state.open.value?.name).toBe('A renamed stream')
    expect(state.items.value.map(({ id }) => id)).toEqual(['b', 'a'])
    expect(state.total.value).toBe(40)
  })
})
