import { effectScope } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import type { ApiResponse, LinkedResource } from '@hydroserver/client'
import { usePhotoPager } from '../usePhotoPager'

const photo = (i: number) =>
  ({
    id: `${i}`,
    name: `Photo ${i}`,
    type: 'Photo',
    link: `https://example.com/${i}.png`,
  }) as LinkedResource

function setup(count = 15) {
  const site = { count }
  const fetchPage = vi.fn(async (_query: string, { offset }) => {
    return {
      ok: true,
      data: offset < site.count ? [photo(offset)] : [],
      meta: { numberMatched: site.count },
    } as unknown as ApiResponse<LinkedResource[]>
  })
  const pager = effectScope().run(() => usePhotoPager<string>(fetchPage, 'all'))!
  return { pager, fetchPage, site }
}

describe('usePhotoPager', () => {
  it('requests one photo at a time and keeps the ones already seen', async () => {
    const { pager, fetchPage } = setup()
    await pager.refresh()
    expect(fetchPage.mock.calls).toEqual([['all', { offset: 0, limit: 1 }]])
    expect(pager.total.value).toBe(15)

    await pager.step(1)
    await pager.step(-1)
    expect(fetchPage).toHaveBeenCalledTimes(2)
    expect(pager.photo.value?.id).toBe('0')
  })

  it('goes past ten photos and wraps around the full set', async () => {
    const { pager } = setup()
    await pager.refresh()
    await pager.step(-1)
    expect(pager.index.value).toBe(14)
    for (let i = 0; i < 11; i++) await pager.step(1)
    expect(pager.index.value).toBe(10)
    expect(pager.photo.value?.id).toBe('10')
  })

  it('counts rapid clicks and ignores the responses they overtake', async () => {
    const { pager } = setup()
    await pager.refresh()
    await Promise.all([pager.step(1), pager.step(1), pager.step(1)])
    expect(pager.photo.value?.id).toBe('3')
  })

  it('opens a known photo without a request, then loads its neighbor', async () => {
    const { pager, fetchPage } = setup()
    await pager.open('filtered', 12, photo(12), 15)
    expect(fetchPage).not.toHaveBeenCalled()
    await pager.step(1)
    expect(fetchPage.mock.calls).toEqual([
      ['filtered', { offset: 13, limit: 1 }],
    ])
  })

  it('shows a photo at once and fills in the total when it is unknown', async () => {
    const { pager } = setup()
    const opening = pager.open('filtered', 12, photo(12))
    expect(pager.photo.value?.id).toBe('12')
    await opening
    expect(pager.total.value).toBe(15)
  })

  it('falls back to the last photo, then to none, as photos are removed', async () => {
    const { pager, site } = setup(3)
    await pager.refresh()
    await pager.step(-1)
    site.count = 2
    await pager.refresh()
    expect(pager.index.value).toBe(1)
    site.count = 0
    await pager.refresh()
    expect(pager.photo.value).toBeNull()
    expect(pager.total.value).toBe(0)
  })

  it('stays on the current photo when a request fails, and can retry', async () => {
    const { pager, fetchPage } = setup()
    await pager.refresh()
    fetchPage.mockRejectedValueOnce(new Error('offline'))
    await pager.step(1)
    expect(pager.error.value).toBe(true)
    expect(pager.photo.value?.id).toBe('0')
    await pager.step(1)
    expect(pager.photo.value?.id).toBe('1')
  })
})
