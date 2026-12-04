import {
  queryQualifierTokens,
  type QueryQualifier,
} from '@hydroserver/design-system/vue'

const filterKeys = ['type', 'source'] as const
export type SiteResourceFilterKey = (typeof filterKeys)[number]
type SiteResourceFilters = Record<SiteResourceFilterKey, string[]>

export const siteResourceSortValues = [
  'name-asc',
  'name-desc',
  'type-asc',
  'type-desc',
] as const
export type SiteResourceSort = (typeof siteResourceSortValues)[number]

export function parseSiteResourceQuery(
  raw: string,
  qualifiers: readonly QueryQualifier[]
) {
  const filters: SiteResourceFilters = { type: [], source: [] }
  const textParts: string[] = []
  let sort: SiteResourceSort | null = null
  let lastIndex = 0

  for (const token of queryQualifierTokens(raw, qualifiers)) {
    textParts.push(raw.slice(lastIndex, token.start))
    const key = token.key.toLocaleLowerCase()
    const value = token.value.trim()
    const normalized = value.toLocaleLowerCase()
    if (key === 'sort') {
      const option = siteResourceSortValues.find((item) => item === normalized)
      if (option) sort = option
      else textParts.push(raw.slice(token.start, token.end))
    } else if (key === 'type' && value) {
      const knownType = qualifiers
        .find((item) => item.key === 'type')
        ?.values.find((item) => item.toLocaleLowerCase() === normalized)
      filters.type.push(knownType ?? value)
    } else if (key === 'source' && value) {
      if (normalized === 'file' || normalized === 'link')
        filters.source.push(normalized)
      else textParts.push(raw.slice(token.start, token.end))
    }
    lastIndex = token.end
  }
  textParts.push(raw.slice(lastIndex))

  return {
    filters,
    sort,
    text: textParts.join(' ').replace(/\s+/g, ' ').trim(),
  }
}

export function serializeSiteResourceQuery(
  filters: SiteResourceFilters,
  text: string,
  sort: SiteResourceSort | null
) {
  return [
    ...filterKeys.flatMap((key) =>
      filters[key].map(
        (value) => `${key}:${/\s/.test(value) ? `"${value}"` : value}`
      )
    ),
    ...(sort ? [`sort:${sort}`] : []),
    ...(text.trim() ? [text.trim()] : []),
  ].join(' ')
}
