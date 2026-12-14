import type { LinkedResource } from '@hydroserver/client'

export const PHOTO_MIME_TYPES = ['image/jpeg', 'image/png']
export const PHOTO_FILE_TYPES = 'JPEG (.jpg, .jpeg) and PNG (.png)'

export function linkedResourceTooLargeMessage(
  data: FormData,
  currentType?: string
) {
  return (data.get('type') ?? currentType) === 'Photo'
    ? 'The photo is too large.'
    : 'The selected file is too large for this server.'
}

export interface LinkedResourceView {
  resource: LinkedResource
  url: URL | null
  isFile: boolean
  extension?: string
  filename: string
}

export function webUrl(value: string) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) ? url : null
  } catch {
    return null
  }
}

export function urlFilename(url: URL | null) {
  const filename = url?.pathname.split('/').pop() ?? ''
  try {
    return decodeURIComponent(filename)
  } catch {
    return filename
  }
}

/**
 * Work out how to show a linked resource. Some responses give only a URL, so
 * fall back to the folders uploaded files are stored in (e.g. `datastreams/{id}`).
 */
export function linkedResourceView(
  resource: LinkedResource,
  storageFolders: string[]
): LinkedResourceView {
  const url = webUrl(resource.link)
  const parentPath = url?.pathname.slice(0, url.pathname.lastIndexOf('/'))
  const isFile = resource.source
    ? resource.source === 'file'
    : storageFolders.some((folder) => !!parentPath?.endsWith(`/${folder}`))
  const extension = isFile
    ? url?.pathname.match(/\.([a-z0-9]{1,4})$/i)?.[1].toUpperCase()
    : undefined
  return {
    resource,
    url,
    isFile,
    extension,
    filename: isFile ? urlFilename(url) : '',
  }
}
