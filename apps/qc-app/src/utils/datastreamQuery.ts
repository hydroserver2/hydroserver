import {
  parseQualifiedQuery,
  serializeQualifiedQuery,
  type HsQueryQualifier,
} from '@hydroserver/design-system/vue'

export const QC_QUERY_KEYS = ['site', 'observed-property', 'processing-level'] as const
export type QcQueryKey = (typeof QC_QUERY_KEYS)[number]

export const QC_QUERY_LABELS: Record<QcQueryKey, string> = {
  site: 'Sites',
  'observed-property': 'Observed properties',
  'processing-level': 'Processing levels',
}

/** A filter key with the catalog values it can take. */
export type QcQueryQualifier = HsQueryQualifier & { key: QcQueryKey }

export type ParsedDatastreamQuery = {
  filters: Record<QcQueryKey, string[]>
  text: string
}

/** Known values let an unquoted name with spaces read as one filter. */
export const parseDatastreamQuery = (
  query: string,
  qualifiers: readonly QcQueryQualifier[]
): ParsedDatastreamQuery => parseQualifiedQuery(query, QC_QUERY_KEYS, qualifiers)

/** Replace every value of one filter, keeping the others and the free text. */
export function setQueryFilter(
  query: string,
  key: QcQueryKey,
  values: string[],
  qualifiers: readonly QcQueryQualifier[]
) {
  const { filters, text } = parseDatastreamQuery(query, qualifiers)
  return serializeQualifiedQuery(QC_QUERY_KEYS, { ...filters, [key]: values }, text)
}

/** Removes a value typed in any case, otherwise appends `value`. */
export function toggleQueryFilter(
  query: string,
  key: QcQueryKey,
  value: string,
  qualifiers: readonly QcQueryQualifier[]
) {
  const current = parseDatastreamQuery(query, qualifiers).filters[key]
  const normalized = value.toLocaleLowerCase()
  const index = current.findIndex((v) => v.toLocaleLowerCase() === normalized)
  return setQueryFilter(
    query,
    key,
    index >= 0 ? current.filter((_, i) => i !== index) : [...current, value],
    qualifiers
  )
}
