export type PrepareStage = 'queued' | 'copying' | 'indexing' | 'reading' | 'failed' | 'ready'

export interface PrepareProgress {
  stage: PrepareStage
  bytesDone?: number
  bytesTotal?: number
  valueCount?: number
  startedAt?: number
  error?: string
}

export interface SeriesMeta {
  id: string
  label: string
  siteCode: string
  siteName: string
  variableName: string
  unitName: string
  unitAbbreviation: string
  methodName: string
  processingLevelCode: string
  processingLevel: string
  sampleMedium: string
  aggregationStatistic: string
  status?: string
  valueCount: number
  begin: number
  end: number
  spacingMs?: number | null
  utcOffset?: number
  noDataValue?: number
  latitude?: number
  longitude?: number
}

export interface TimeseriesDataSource {
  prepare(onProgress: (p: PrepareProgress) => void, signal: AbortSignal, retry?: boolean): Promise<void>
  listSeries(signal?: AbortSignal): Promise<SeriesMeta[]>
  fetchRange(
    id: string,
    begin: number,
    end: number,
    signal?: AbortSignal
  ): Promise<{ datetimes: Float64Array; values: Float64Array }>
}

export interface ViewerOptions {
  source: TimeseriesDataSource
}

export interface ViewerHandle {
  unmount(): void
}
