// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HydroServer } from '../HydroServer'

const COMMENTS = '# ====\r\n# Generated on: now\r\n#\r\n# Units: Meters\r\n#   Line two\r\n# ====\r\n'
const HEADER = 'phenomenonTime,result,resultQualifiers\r\n'

const csvPage = (rows: string, next?: string) =>
  new Response(COMMENTS + HEADER + rows, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8; header=present',
      ...(next && { Link: `<${next}>; rel="next"; type="text/csv", <x>; rel="self"` }),
    },
  })

describe('DatastreamService', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const client = new HydroServer({ host: 'https://hydro.example.com' })

  describe('fetchCsvBlob', () => {
    it('requests one datastream\'s annotated CSV of observations', async () => {
      const fetchMock = vi.fn().mockResolvedValue(csvPage(''))
      vi.stubGlobal('fetch', fetchMock)

      await client.datastreams.fetchCsvBlob('ds-1', 'timeSeriesCoverage')

      const url = new URL(fetchMock.mock.calls[0][0])
      expect(url.pathname).toBe('/api/ogc/collections/observations/items')
      expect(Object.fromEntries(url.searchParams)).toEqual({
        datastreamId: 'ds-1',
        f: 'csv',
        profile: 'https://hydroserver.org/profiles/csv/annotated',
        include:
          'datastream.monitoringSite,datastream.method,datastream.observedProperty,' +
          'datastream.unit,datastream.processingLevel,workspace.owner',
        properties: 'phenomenonTime,result,resultQualifiers',
        limit: '100000',
      })
    })

    it('requests z and the z unit of a profile datastream', async () => {
      const fetchMock = vi.fn().mockResolvedValue(csvPage(''))
      vi.stubGlobal('fetch', fetchMock)

      await client.datastreams.fetchCsvBlob('ds-1', 'profileCoverage')

      const params = new URL(fetchMock.mock.calls[0][0]).searchParams
      expect(params.get('include')).toBe(
        'datastream.monitoringSite,datastream.method,datastream.observedProperty,' +
          'datastream.unit,datastream.processingLevel,workspace.owner,datastream.zUnit'
      )
      expect(params.get('properties')).toBe('phenomenonTime,z,result,resultQualifiers')
    })

    it('looks up the datastream\'s type if it isn\'t given', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ id: 'ds-1', type: 'profileCoverage' }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          })
        )
        .mockResolvedValueOnce(csvPage(''))
      vi.stubGlobal('fetch', fetchMock)

      await client.datastreams.fetchCsvBlob('ds-1')

      expect(new URL(fetchMock.mock.calls[0][0]).pathname).toBe(
        '/api/ogc/collections/datastreams/items/ds-1'
      )
      expect(new URL(fetchMock.mock.calls[1][0]).searchParams.get('properties')).toBe(
        'phenomenonTime,z,result,resultQualifiers'
      )
    })

    it('returns one page as it is', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(csvPage('2024-01-01T00:00:00Z,1,\r\n')))

      const res = await client.datastreams.fetchCsvBlob('ds-1', 'timeSeriesCoverage')

      expect(res.ok && (await res.data.text())).toBe(
        COMMENTS + HEADER + '2024-01-01T00:00:00Z,1,\r\n'
      )
    })

    it('joins pages, keeping the comment block and header row once', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(csvPage('t1,1,\r\nt2,2,A;B\r\n', 'http://internal/api/ogc/next?offset=2'))
        .mockResolvedValueOnce(csvPage('"#3",3,\r\n', 'http://internal/api/ogc/next?offset=3'))
        .mockResolvedValueOnce(csvPage('t4,4,\r\n'))
      vi.stubGlobal('fetch', fetchMock)

      const res = await client.datastreams.fetchCsvBlob('ds-1', 'timeSeriesCoverage')

      expect(fetchMock.mock.calls.map(([url]) => url).slice(1)).toEqual([
        'https://hydro.example.com/api/ogc/next?offset=2',
        'https://hydro.example.com/api/ogc/next?offset=3',
      ])
      expect(res.ok && (await res.data.text())).toBe(
        COMMENTS + HEADER + 't1,1,\r\nt2,2,A;B\r\n"#3",3,\r\nt4,4,\r\n'
      )
    })

    it('returns the comment block and header row for a datastream with no observations', async () => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(csvPage('')))

      const res = await client.datastreams.fetchCsvBlob('ds-1', 'timeSeriesCoverage')

      expect(res.ok && (await res.data.text())).toBe(COMMENTS + HEADER)
    })

    it('fails when a later page fails', async () => {
      vi.stubGlobal(
        'fetch',
        vi
          .fn()
          .mockResolvedValueOnce(csvPage('t1,1,\r\n', 'https://hydro.example.com/api/ogc/next'))
          .mockResolvedValueOnce(
            new Response(JSON.stringify({ detail: 'Boom' }), {
              status: 500,
              headers: { 'Content-Type': 'application/json' },
            })
          )
      )

      const res = await client.datastreams.fetchCsvBlob('ds-1', 'timeSeriesCoverage')

      expect(res).toMatchObject({ ok: false, status: 500, message: 'Boom' })
    })
  })
})
