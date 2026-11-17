import type { HsQueryQualifier } from './types'

export type QueryQualifier = Pick<HsQueryQualifier, 'key' | 'values'>

// Reads a value after its opening quote, up to the first unescaped quote.
function readQuotedValue(remainder: string) {
  let value = ''
  let i = 1
  while (i < remainder.length && remainder[i] !== '"') {
    const next = remainder[i + 1]
    if (remainder[i] === '\\' && (next === '"' || next === '\\')) {
      value += next
      i += 2
    } else {
      value += remainder[i]
      i++
    }
  }
  return { value, length: Math.min(i + 1, remainder.length) }
}

// Match known names before falling back to a single word, so spaces do not
// require quotes and text following a complete name stays a separate search.
export function queryQualifierTokens(
  raw: string,
  qualifiers: readonly QueryQualifier[]
) {
  const keys = qualifiers
    .map(({ key }) => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('|')
  if (!keys) return []

  const pattern = new RegExp(`(?:^|\\s)(${keys}):`, 'gi')
  const tokens: {
    start: number
    end: number
    key: string
    value: string
    quoted: boolean
  }[] = []
  let match: RegExpExecArray | null
  while ((match = pattern.exec(raw))) {
    const key = match[1]!
    const start = pattern.lastIndex - key.length - 1
    const remainder = raw.slice(pattern.lastIndex)
    const quoted = remainder.startsWith('"')
    const qualifier = qualifiers.find(
      (item) => item.key.toLocaleLowerCase() === key.toLocaleLowerCase()
    )!
    const knownValue = quoted
      ? undefined
      : [...qualifier.values]
          .sort((a, b) => b.length - a.length)
          .find(
            (value) =>
              value.length > 0 &&
              remainder
                .toLocaleLowerCase()
                .startsWith(value.toLocaleLowerCase()) &&
              (!remainder[value.length] || /\s/.test(remainder[value.length]!))
          )
    const quotedValue = quoted ? readQuotedValue(remainder) : undefined
    const value = quotedValue
      ? quotedValue.value
      : remainder.slice(
          0,
          knownValue?.length ?? remainder.match(/^\S*/)?.[0].length ?? 0
        )
    const end =
      pattern.lastIndex + (quotedValue ? quotedValue.length : value.length)
    tokens.push({ start, end, key, value, quoted })
    pattern.lastIndex = end
  }
  return tokens
}

export const quoteQualifierValue = (value: string) =>
  /[\s:"]/.test(value)
    ? `"${value.replace(/[\\"]/g, '\\$&')}"`
    : value

export function parseQualifiedQuery<K extends string>(
  raw: string,
  keys: readonly K[],
  qualifiers: readonly QueryQualifier[] = []
) {
  const filters = {} as Record<K, string[]>
  for (const key of keys) filters[key] = []
  const textParts: string[] = []
  let lastIndex = 0
  const tokens = queryQualifierTokens(
    raw,
    keys.map((key) => ({
      key,
      values: qualifiers.find((item) => item.key === key)?.values ?? [],
    }))
  )

  for (const token of tokens) {
    textParts.push(raw.slice(lastIndex, token.start))
    const key = keys.find(
      (item) => item.toLocaleLowerCase() === token.key.toLocaleLowerCase()
    )!
    const value = token.value.trim()
    if (value) filters[key].push(value)
    lastIndex = token.end
  }
  textParts.push(raw.slice(lastIndex))

  return {
    filters,
    text: textParts.join(' ').replace(/\s+/g, ' ').trim(),
  }
}

export function serializeQualifiedQuery<K extends string>(
  keys: readonly K[],
  filters: Record<K, string[]>,
  text: string
) {
  return [
    ...keys.flatMap((key) =>
      filters[key].map((value) => `${key}:${quoteQualifierValue(value)}`)
    ),
    ...(text.trim() ? [text.trim()] : []),
  ].join(' ')
}
