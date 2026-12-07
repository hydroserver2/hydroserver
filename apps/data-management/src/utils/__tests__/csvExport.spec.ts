import JSZip from 'jszip'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { downloadDatastreamCsv, downloadDatastreamsCsvZip } from '../csvExport'

const { get, fetchCsvBlob, downloadBlob } = vi.hoisted(() => ({
  get: vi.fn(),
  fetchCsvBlob: vi.fn(),
  downloadBlob: vi.fn(),
}))
vi.mock('@hydroserver/client', () => ({
  default: { datastreams: { get, fetchCsvBlob } },
}))
vi.mock('@/utils/download', () => ({ downloadBlob }))

const datastreams: Record<string, { name: string; site: string }> = {
  a: { name: 'Discharge', site: 'Logan River' },
  b: { name: 'Discharge', site: 'Logan River' },
  c: { name: ' ', site: 'Logan River' },
  d: { name: 'Temp: 1/2 "top"', site: 'Site <A>.' },
}

describe('csvExport', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    get.mockImplementation(async (id: string) => ({
      ok: true,
      data: { id, name: datastreams[id].name, type: 'timeSeriesCoverage' },
      included: { monitoringSites: [{ name: datastreams[id].site }] },
    }))
    fetchCsvBlob.mockImplementation(async (id: string) => ({
      ok: true,
      data: new Blob([id]),
    }))
  })

  it('names a download as the apps display its datastream, with "at" for "@"', async () => {
    await downloadDatastreamCsv('a')

    expect(get).toHaveBeenCalledWith('a', { include: 'monitoringSite' })
    expect(fetchCsvBlob).toHaveBeenCalledWith('a', 'timeSeriesCoverage')
    expect(downloadBlob.mock.calls[0][1]).toBe('Discharge at Logan River.csv')
  })

  it('names unnamed datastreams, replaces unsafe characters and numbers repeated names in the ZIP', async () => {
    await downloadDatastreamsCsvZip(['a', 'b', 'c', 'd'])

    const zip = await JSZip.loadAsync(downloadBlob.mock.calls[0][0])
    expect(Object.keys(zip.files)).toEqual([
      'Discharge at Logan River.csv',
      'Discharge at Logan River (2).csv',
      'Unnamed datastream at Logan River.csv',
      'Temp_ 1_2 _top_ at Site _A_.csv',
    ])
    expect(
      await zip.file('Discharge at Logan River (2).csv')!.async('string')
    ).toBe('b')
  })
})
