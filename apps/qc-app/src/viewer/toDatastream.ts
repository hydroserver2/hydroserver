import type { Datastream } from '@hydroserver/client'
import type { SeriesMeta } from './types'

/** The datastream shape the QC stores plot from, built from HydroShare series metadata. */
export function toDatastream(meta: SeriesMeta): Datastream {
  return {
    id: meta.id,
    name: meta.label,
    phenomenonBeginTime: new Date(meta.begin).toISOString(),
    phenomenonEndTime: new Date(meta.end).toISOString(),
    noDataValue: meta.noDataValue ?? -9999,
    valueCount: meta.valueCount,
    observedPropertyId: meta.variableName,
    unitId: meta.unitAbbreviation,
    observedProperty: { name: meta.variableName },
    unit: { symbol: meta.unitAbbreviation || meta.unitName },
    intendedTimeSpacing: meta.spacingMs ? meta.spacingMs / 1000 : undefined,
    intendedTimeSpacingUnit: meta.spacingMs ? 'seconds' : undefined,
  } as unknown as Datastream
}
