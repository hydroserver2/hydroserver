import type { Datastream } from '@hydroserver/client'

export type ObservationFetcher = (
  datastream: Datastream,
  startTime?: Date,
  endTime?: Date
) => Promise<{ datetimes: ArrayLike<number>; dataValues: ArrayLike<number> }>

let override: ObservationFetcher | null = null

/** Swap the observation source (e.g. an embedded viewer); `null` restores the HydroServer client. */
export function setObservationFetcher(fn: ObservationFetcher | null): void {
  override = fn
}

export function getObservationFetcher(): ObservationFetcher | null {
  return override
}
