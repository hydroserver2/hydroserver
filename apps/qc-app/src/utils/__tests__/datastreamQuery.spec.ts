import { describe, it, expect } from 'vitest'
import {
  QC_QUERY_KEYS,
  parseDatastreamQuery,
  setQueryFilter,
  toggleQueryFilter,
} from '@/utils/datastreamQuery'

describe('datastreamQuery', () => {
  it('exposes the three filter keys', () => {
    expect(QC_QUERY_KEYS).toEqual(['site', 'observed-property', 'processing-level'])
  })

  it('parses filters and free text', () => {
    expect(parseDatastreamQuery('observed-property:"Water Temperature" flow')).toEqual({
      filters: { site: [], 'observed-property': ['Water Temperature'], 'processing-level': [] },
      text: 'flow',
    })
  })

  it('toggles a value on and off, keeping free text', () => {
    const on = toggleQueryFilter('flow', 'site', 'STRM-E2E')
    expect(on).toBe('site:STRM-E2E flow')
    expect(toggleQueryFilter(on, 'site', 'STRM-E2E')).toBe('flow')
  })

  it('quotes values with spaces and colons so they survive a text edit', () => {
    const q = toggleQueryFilter('', 'observed-property', 'Level: Stage')
    expect(q).toBe('observed-property:"Level: Stage"')
    const edited = `${q} flow`
    expect(parseDatastreamQuery(edited).filters['observed-property']).toEqual(['Level: Stage'])
    expect(toggleQueryFilter(edited, 'site', 'A')).toBe(
      'site:A observed-property:"Level: Stage" flow'
    )
  })

  it('replaces all values for a key', () => {
    const q = 'site:A site:B flow'
    expect(setQueryFilter(q, 'site', ['C'])).toBe('site:C flow')
    expect(setQueryFilter(q, 'site', [])).toBe('flow')
  })
})
