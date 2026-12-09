import { describe, it, expect } from 'vitest'
import {
  QC_QUERY_KEYS,
  parseDatastreamQuery,
  setQueryFilter,
  toggleQueryFilter,
  type QcQueryQualifier,
} from '@/utils/datastreamQuery'

const qualifiers: QcQueryQualifier[] = [
  { key: 'site', label: 'Sites', values: ['STRM-E2E'] },
  { key: 'observed-property', label: 'Observed properties', values: ['Water Temperature'] },
  { key: 'processing-level', label: 'Processing levels', values: [] },
]

describe('datastreamQuery', () => {
  it('exposes the three filter keys', () => {
    expect(QC_QUERY_KEYS).toEqual(['site', 'observed-property', 'processing-level'])
  })

  it('parses filters and free text', () => {
    expect(parseDatastreamQuery('observed-property:"Water Temperature" flow', [])).toEqual({
      filters: { site: [], 'observed-property': ['Water Temperature'], 'processing-level': [] },
      text: 'flow',
    })
  })

  it('reads a known value with spaces without quotes', () => {
    expect(
      parseDatastreamQuery('observed-property:Water Temperature flow', qualifiers)
    ).toEqual({
      filters: { site: [], 'observed-property': ['Water Temperature'], 'processing-level': [] },
      text: 'flow',
    })
  })

  it('keeps an unquoted known value with spaces through a toggle', () => {
    expect(
      toggleQueryFilter('observed-property:Water Temperature flow', 'site', 'A', qualifiers)
    ).toBe('site:A observed-property:"Water Temperature" flow')
  })

  it('toggles a value on and off, keeping free text', () => {
    const on = toggleQueryFilter('flow', 'site', 'STRM-E2E', qualifiers)
    expect(on).toBe('site:STRM-E2E flow')
    expect(toggleQueryFilter(on, 'site', 'STRM-E2E', qualifiers)).toBe('flow')
  })

  it('removes a typed value whatever its case', () => {
    expect(toggleQueryFilter('site:strm-e2e flow', 'site', 'STRM-E2E', qualifiers)).toBe(
      'flow'
    )
  })

  it('quotes values with spaces and colons so they survive a text edit', () => {
    const q = toggleQueryFilter('', 'observed-property', 'Level: Stage', qualifiers)
    expect(q).toBe('observed-property:"Level: Stage"')
    const edited = `${q} flow`
    expect(parseDatastreamQuery(edited, qualifiers).filters['observed-property']).toEqual([
      'Level: Stage',
    ])
    expect(toggleQueryFilter(edited, 'site', 'A', qualifiers)).toBe(
      'site:A observed-property:"Level: Stage" flow'
    )
  })

  it('replaces all values for a key', () => {
    const q = 'site:A site:B flow'
    expect(setQueryFilter(q, 'site', ['C'], qualifiers)).toBe('site:C flow')
    expect(setQueryFilter(q, 'site', [], qualifiers)).toBe('flow')
  })
})
