import { defineStore } from 'pinia'
import { ref } from 'vue'
import { Snackbar } from '@/utils/notifications'
import hs, { ApiResponse, LinkedResource } from '@hydroserver/client'

export const usePhotosStore = defineStore('photos', () => {
  const photos = ref<LinkedResource[]>([])
  const newPhotos = ref<File[]>([])
  const newLinks = ref<string[]>([])
  const photosToDelete = ref<string[]>([])
  const loading = ref(false)

  const resetPendingPhotos = () => {
    newPhotos.value = []
    newLinks.value = []
    photosToDelete.value = []
  }

  // Returns true when every upload succeeded. Failed files and links stay
  // pending so the user can retry without re-adding them.
  const uploadNewPhotos = async (monitoringSiteId: string) => {
    if (!newPhotos.value.length && !newLinks.value.length) return true

    const files = [...newPhotos.value]
    const links = [...newLinks.value]

    const filePromises = files.map((file) => {
      const data = new FormData()
      data.append('name', file.name)
      data.append('type', 'Photo')
      data.append('file', file)
      return hs.monitoringSites.createLinkedResource(monitoringSiteId, data)
    })

    const linkPromises = links.map((link) => {
      const data = new FormData()
      data.append('name', link)
      data.append('type', 'Photo')
      data.append('link', link)
      return hs.monitoringSites.createLinkedResource(monitoringSiteId, data)
    })

    const responses: ApiResponse<LinkedResource>[] = await Promise.all([
      ...filePromises,
      ...linkPromises,
    ])

    const photoData: LinkedResource[] = []
    const failedFiles: File[] = []
    const failedLinks: string[] = []
    responses.forEach((res, i) => {
      if (res.ok) {
        photoData.push(res.data)
        return
      }
      console.error('Error uploading photo', res)
      Snackbar.error(res.message || 'Unable to upload photo.')
      if (i < files.length) failedFiles.push(files[i])
      else failedLinks.push(links[i - files.length])
    })
    photos.value = [...photos.value, ...photoData]
    newPhotos.value = failedFiles
    newLinks.value = failedLinks
    return !failedFiles.length && !failedLinks.length
  }

  // Returns true when every delete succeeded. Failed ids stay pending.
  const deleteSelectedPhotos = async (monitoringSiteId: string) => {
    if (!photosToDelete.value.length) return true
    const ids = [...photosToDelete.value]
    const responses = await Promise.all(
      ids.map((id) =>
        hs.monitoringSites.deleteLinkedResource(monitoringSiteId, id)
      )
    )
    const deletedIds: string[] = []
    const failedIds: string[] = []
    responses.forEach((res, i) => {
      if (res.ok) {
        deletedIds.push(ids[i])
      } else {
        failedIds.push(ids[i])
        console.error('Error deleting photo', res)
        Snackbar.error(res.message || 'Unable to delete photo.')
      }
    })
    photos.value = photos.value.filter((p) => !deletedIds.includes(p.id))
    photosToDelete.value = failedIds
    return !failedIds.length
  }

  // Returns true when everything saved. On failure, only the changes that
  // didn't go through stay pending, so the editor can stay open for a retry.
  const updatePhotos = async (monitoringSiteId: string) => {
    try {
      loading.value = true
      const uploaded = await uploadNewPhotos(monitoringSiteId)
      const deleted = await deleteSelectedPhotos(monitoringSiteId)
      return uploaded && deleted
    } catch (error) {
      console.error('Error updating photos', error)
      Snackbar.error('Unable to update photos.')
      return false
    } finally {
      loading.value = false
    }
  }

  return {
    photos,
    newPhotos,
    newLinks,
    photosToDelete,
    loading,
    resetPendingPhotos,
    updatePhotos,
  }
})
