import type { PrepareProgress, SeriesMeta, TimeseriesDataSource } from './types'

const POLL_MS = 1000

interface SeriesExtent {
  series_id: string
  begin: number | null
  end: number | null
  count: number
  spacing_ms?: number | null
}

interface HsTimeSeriesResult {
  series_id: string
  unit?: { name?: string; abbreviation?: string }
  status?: string
  sample_medium?: string
  value_count?: number
  aggregation_statistic?: string
  utc_offset?: number
  series_label?: string
  site?: { site_code?: string; site_name?: string; latitude?: number; longitude?: number }
  variable?: { variable_name?: string; no_data_value?: number }
  method?: { method_name?: string }
  processing_level?: { processing_level_code?: string; definition?: string }
}

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message)
  }
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new DOMException('Aborted', 'AbortError'))
      },
      { once: true }
    )
  })

function errorFor(status: number): HttpError {
  if (status === 403) return new HttpError(status, "You don't have permission to view this resource.")
  if (status === 404) return new HttpError(status, 'This time series aggregation was not found.')
  return new HttpError(status, `The server answered with status ${status}.`)
}

function toProgress(body: Record<string, unknown>): PrepareProgress {
  return {
    stage: (body.stage as PrepareProgress['stage']) ?? 'queued',
    bytesDone: (body.bytes_done as number) ?? undefined,
    bytesTotal: (body.bytes_total as number) ?? undefined,
    valueCount: (body.value_count as number) ?? undefined,
    startedAt: body.started_at ? (body.started_at as number) * 1000 : undefined,
    error: (body.error as string) ?? undefined,
  }
}

/** Data source backed by HydroShare's time series endpoints for one aggregation. */
export function hydroshareSource(opts: {
  resId: string
  aggPath: string
  baseUrl?: string
}): TimeseriesDataSource {
  const base = opts.baseUrl ?? ''
  const agg = encodeURIComponent(opts.aggPath)
  const seriesUrl = `${base}/hsapi/_internal/${opts.resId}/timeseries/series/?agg_path=${agg}`
  const valuesUrl = `${base}/hsapi/_internal/${opts.resId}/timeseries/values/?agg_path=${agg}`
  const metadataUrl = `${base}/hsapi2/resource/${opts.resId}/json/TimeSeries/${opts.aggPath
    .split('/')
    .map(encodeURIComponent)
    .join('/')}`
  let extents: SeriesExtent[] | null = null

  async function prepare(
    onProgress: (p: PrepareProgress) => void,
    signal: AbortSignal,
    retry = false
  ) {
    let url = retry ? `${seriesUrl}&retry=1` : seriesUrl
    for (;;) {
      const response = await fetch(url, { credentials: 'same-origin', signal })
      if (response.status === 200) {
        extents = (await response.json()).series
        onProgress({ stage: 'ready' })
        return
      }
      if (response.status !== 202) throw errorFor(response.status)
      const progress = toProgress(await response.json())
      onProgress(progress)
      if (progress.stage === 'failed') {
        throw new Error(progress.error || 'The data file could not be prepared.')
      }
      url = seriesUrl
      await sleep(POLL_MS, signal)
    }
  }

  async function listSeries(signal?: AbortSignal): Promise<SeriesMeta[]> {
    const response = await fetch(metadataUrl, { credentials: 'same-origin', signal })
    if (!response.ok) throw errorFor(response.status)
    const results: HsTimeSeriesResult[] = (await response.json()).time_series_results ?? []
    const byId = new Map((extents ?? []).map((e) => [e.series_id, e]))
    return results
      .filter((r) => byId.get(r.series_id)?.begin != null)
      .map((r) => {
        const extent = byId.get(r.series_id)!
        const siteCode = r.site?.site_code ?? ''
        const variableName = r.variable?.variable_name ?? ''
        return {
          id: r.series_id,
          label: r.series_label || [siteCode, variableName].filter(Boolean).join(' · '),
          siteCode,
          siteName: r.site?.site_name ?? '',
          variableName,
          unitName: r.unit?.name ?? '',
          unitAbbreviation: r.unit?.abbreviation ?? '',
          methodName: r.method?.method_name ?? '',
          processingLevelCode: r.processing_level?.processing_level_code ?? '',
          processingLevel: r.processing_level?.definition ?? '',
          sampleMedium: r.sample_medium ?? '',
          aggregationStatistic: r.aggregation_statistic ?? '',
          status: r.status,
          valueCount: extent.count,
          begin: extent.begin!,
          end: extent.end!,
          spacingMs: extent.spacing_ms ?? null,
          utcOffset: r.utc_offset,
          noDataValue: r.variable?.no_data_value,
          latitude: r.site?.latitude,
          longitude: r.site?.longitude,
        }
      })
  }

  async function fetchRange(id: string, begin: number, end: number, signal?: AbortSignal) {
    const url = `${valuesUrl}&series_id=${encodeURIComponent(id)}&begin=${Math.floor(begin)}&end=${Math.ceil(end)}`
    const response = await fetch(url, { credentials: 'same-origin', signal })
    if (!response.ok) throw errorFor(response.status)
    const n = Number(response.headers.get('X-Point-Count') ?? 0)
    const buffer = await response.arrayBuffer()
    return {
      datetimes: new Float64Array(buffer, 0, n),
      values: new Float64Array(buffer, 8 * n, n),
    }
  }

  return { prepare, listSeries, fetchRange }
}
