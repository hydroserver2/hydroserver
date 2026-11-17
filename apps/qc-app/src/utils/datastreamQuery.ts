import { parseQualifiedQuery, serializeQualifiedQuery } from '@hydroserver/design-system/vue'

export const QC_QUERY_KEYS = ['site', 'observed-property', 'processing-level'] as const
export type QcQueryKey = (typeof QC_QUERY_KEYS)[number]

export type ParsedDatastreamQuery = {
  filters: Record<QcQueryKey, string[]>
  text: string
}

export const parseDatastreamQuery = (query: string): ParsedDatastreamQuery =>
  parseQualifiedQuery(query, QC_QUERY_KEYS)

/** Replace every value of one filter, keeping the others and the free text. */
export function setQueryFilter(query: string, key: QcQueryKey, values: string[]) {
  const { filters, text } = parseDatastreamQuery(query)
  return serializeQualifiedQuery(QC_QUERY_KEYS, { ...filters, [key]: values }, text)
}

export function toggleQueryFilter(query: string, key: QcQueryKey, value: string) {
  const current = parseDatastreamQuery(query).filters[key]
  return setQueryFilter(
    query,
    key,
    current.includes(value) ? current.filter((v) => v !== value) : [...current, value]
  )
}
