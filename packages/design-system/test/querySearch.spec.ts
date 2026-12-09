import { describe, expect, it } from 'vitest'
import {
  parseQualifiedQuery,
  quoteQualifierValue,
  serializeQualifiedQuery,
} from '../vue/querySearch'

const keys = ['site'] as const

describe('parseQualifiedQuery', () => {
  it('parses keyed values and leaves free text', () => {
    expect(parseQualifiedQuery('site:STRM-E2E flow', keys)).toEqual({
      filters: { site: ['STRM-E2E'] },
      text: 'flow',
    })
  })

  it('matches known multi-word values without quotes', () => {
    const result = parseQualifiedQuery('site:Test Stream Site temp', keys, [
      { key: 'site', values: ['Test Stream Site'] },
    ])
    expect(result).toEqual({
      filters: { site: ['Test Stream Site'] },
      text: 'temp',
    })
  })

  it('round-trips values with spaces and colons', () => {
    const filters = { site: ['Logan River: Upper', 'A'] }
    const raw = serializeQualifiedQuery(keys, filters, 'x')
    expect(parseQualifiedQuery(raw, keys)).toEqual({ filters, text: 'x' })
  })

  it('round-trips values with double quotes and backslashes', () => {
    const filters = {
      site: ['6" pipe', '"x', 'back\\slash', 'Logan River: Upper'],
    }
    const raw = serializeQualifiedQuery(keys, filters, 'x')
    expect(parseQualifiedQuery(raw, keys)).toEqual({ filters, text: 'x' })
  })

  it('round-trips several keys', () => {
    const multi = ['site', 'unit'] as const
    const filters = { site: ['A', 'B'], unit: ['cfs'] }
    const raw = serializeQualifiedQuery(multi, filters, 'x')
    expect(parseQualifiedQuery(raw, multi)).toEqual({ filters, text: 'x' })
  })

  it('parses a hand-typed quoted value without escapes', () => {
    expect(parseQualifiedQuery('site:"Logan River" flow', keys)).toEqual({
      filters: { site: ['Logan River'] },
      text: 'flow',
    })
  })

  it('treats unknown keys as text', () => {
    expect(parseQualifiedQuery('unit:cfs', keys)).toEqual({
      filters: { site: [] },
      text: 'unit:cfs',
    })
  })

  it('matches keys case-insensitively', () => {
    expect(parseQualifiedQuery('SITE:a', keys).filters.site).toEqual(['a'])
  })
})

describe('quoteQualifierValue', () => {
  it('escapes quotes and backslashes inside quoted values', () => {
    expect(quoteQualifierValue('6" pipe')).toBe('"6\\" pipe"')
    expect(quoteQualifierValue('"x')).toBe('"\\"x"')
    expect(quoteQualifierValue('back\\slash')).toBe('back\\slash')
    expect(quoteQualifierValue('a b\\c')).toBe('"a b\\\\c"')
  })

  it('quotes values with whitespace or a colon only', () => {
    expect(quoteQualifierValue('plain')).toBe('plain')
    expect(quoteQualifierValue('a b')).toBe('"a b"')
    expect(quoteQualifierValue('a:b')).toBe('"a:b"')
  })
})
