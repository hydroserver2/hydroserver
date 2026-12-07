import hs from '@hydroserver/client'
import JSZip from 'jszip'
import { downloadBlob } from '@/utils/download'

/**
 * App-side CSV export delivery.
 *
 * The client exposes a single data-only primitive — `fetchCsvBlob` — that
 * follows the Result model and never touches the DOM. Everything
 * environment-specific lives here: batching, ZIP bundling, and the browser
 * anchor-click download. These helpers throw on failure so existing try/catch
 * call sites keep working.
 */
export async function downloadDatastreamCsv(id: string) {
  const { type, name } = await describeDatastream(id)
  const res = await hs.datastreams.fetchCsvBlob(id, type)
  if (!res.ok) {
    throw new Error(res.message || 'Failed to fetch datastream CSV.')
  }
  downloadBlob(res.data, name)
}

/**
 * Fetch many datastream CSVs (bounded concurrency), bundle them into a single
 * ZIP, and trigger a browser download.
 */
export async function downloadDatastreamsCsvZip(
  datastreams: Array<string | { id: string }>,
  zipName = 'datastreams.zip'
) {
  const ids = datastreams.map((ds) => (typeof ds === 'string' ? ds : ds.id))

  const CONCURRENCY = 5
  const blobs: Array<{ name: string; blob: Blob }> = []
  for (let i = 0; i < ids.length; i += CONCURRENCY) {
    const chunk = ids.slice(i, i + CONCURRENCY)
    const chunkResults = await Promise.all(
      chunk.map(async (id) => {
        const { type, name } = await describeDatastream(id)
        const res = await hs.datastreams.fetchCsvBlob(id, type)
        if (!res.ok) {
          throw new Error(
            res.message || `Failed to fetch CSV for datastream ${id}.`
          )
        }
        return { name, blob: res.data }
      })
    )
    blobs.push(...chunkResults)
  }

  // Datastreams with the same name at the same site would overwrite each other.
  const zip = new JSZip()
  const counts = new Map<string, number>()
  for (const { name, blob } of blobs) {
    const count = (counts.get(name) ?? 0) + 1
    counts.set(name, count)
    zip.file(count > 1 ? name.replace(/\.csv$/, ` (${count}).csv`) : name, blob)
  }

  const archive = await zip.generateAsync({ type: 'blob' })
  downloadBlob(archive, zipName)
}

/**
 * A datastream's type, which decides its CSV columns, and its CSV file name:
 * the datastream as the apps display it, with "at" for "@", and characters
 * file systems and ZIP entries reject replaced.
 */
async function describeDatastream(id: string) {
  const res = await hs.datastreams.get(id, { include: 'monitoringSite' })
  if (!res.ok) {
    throw new Error(res.message || `Failed to fetch datastream ${id}.`)
  }
  const site = (
    res.included?.monitoringSites as { name: string }[] | undefined
  )?.[0]
  const name = [res.data.name?.trim() || 'Unnamed datastream', site?.name]
    .filter(Boolean)
    .join(' at ')
  return {
    type: res.data.type,
    name: `${name.replace(/[/\\:*?"<>|\x00-\x1f]/g, '_').replace(/^[\s.]+|[\s.]+$/g, '')}.csv`,
  }
}
