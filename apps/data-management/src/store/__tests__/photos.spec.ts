import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { usePhotosStore } from '../photos'

const { createLinkedResourceMock, deleteLinkedResourceMock, snackbarError } =
  vi.hoisted(() => ({
    createLinkedResourceMock: vi.fn(),
    deleteLinkedResourceMock: vi.fn(),
    snackbarError: vi.fn(),
  }))

vi.mock('@hydroserver/client', () => ({
  default: {
    monitoringSites: {
      createLinkedResource: createLinkedResourceMock,
      deleteLinkedResource: deleteLinkedResourceMock,
    },
  },
}))

vi.mock('@/utils/notifications', () => ({
  Snackbar: { error: snackbarError },
}))

const photo = (id: string) => ({
  id,
  name: id,
  type: 'Photo',
  link: `https://example.com/${id}.png`,
})

describe('photos store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    createLinkedResourceMock.mockReset()
    deleteLinkedResourceMock.mockReset()
    snackbarError.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })

  it('clears pending changes and reports success when everything saves', async () => {
    const store = usePhotosStore()
    store.photos = [photo('old')] as any
    store.newLinks = ['https://example.com/new.png']
    store.photosToDelete = ['old']
    createLinkedResourceMock.mockResolvedValue({ ok: true, data: photo('new') })
    deleteLinkedResourceMock.mockResolvedValue({ ok: true, data: null })

    await expect(store.updatePhotos('site-1')).resolves.toBe(true)

    expect(store.photos.map((p) => p.id)).toEqual(['new'])
    expect(store.newLinks).toEqual([])
    expect(store.photosToDelete).toEqual([])
  })

  it('keeps only the failed changes pending so they can be retried', async () => {
    const store = usePhotosStore()
    store.photos = [photo('a'), photo('b')] as any
    const good = new File(['x'], 'good.png', { type: 'image/png' })
    const bad = new File(['x'], 'bad.png', { type: 'image/png' })
    store.newPhotos = [good, bad]
    store.newLinks = ['https://example.com/link.png']
    store.photosToDelete = ['a', 'b']

    createLinkedResourceMock
      .mockResolvedValueOnce({ ok: true, data: photo('good') })
      .mockResolvedValueOnce({ ok: false, message: 'Too large' })
      .mockResolvedValueOnce({ ok: false, message: 'Bad link' })
    deleteLinkedResourceMock
      .mockResolvedValueOnce({ ok: true, data: null })
      .mockResolvedValueOnce({ ok: false, message: 'Nope' })

    await expect(store.updatePhotos('site-1')).resolves.toBe(false)

    expect(store.photos.map((p) => p.id)).toEqual(['b', 'good'])
    expect(store.newPhotos).toEqual([bad])
    expect(store.newLinks).toEqual(['https://example.com/link.png'])
    expect(store.photosToDelete).toEqual(['b'])
    expect(snackbarError).toHaveBeenCalledTimes(3)
  })
})
