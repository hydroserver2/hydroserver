import { describe, expect, it } from 'vitest'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const SRC = join(__dirname, '..')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      return name === '__tests__' ? [] : sourceFiles(path)
    }
    return /\.(vue|ts|scss|css)$/.test(name) ? [path] : []
  })
}

// Returns file:line for every line in src/**/*.{vue,ts,scss,css} (excluding tests) matching pattern.
export function scanSource(match: RegExp | ((line: string) => boolean)): string[] {
  const test = typeof match === 'function' ? match : (l: string) => match.test(l)
  const hits: string[] = []
  for (const file of sourceFiles(SRC)) {
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .forEach((line, i) => {
        if (test(line)) hits.push(`${relative(SRC, file)}:${i + 1}`)
      })
  }
  return hits
}

const PALETTE =
  '(red|pink|purple|deep-purple|indigo|blue|light-blue|cyan|teal|green|light-green|lime|yellow|amber|orange|deep-orange|brown|blue-grey|grey|gray|white|black)'

const PALETTE_COLOR_STRING = new RegExp(
  `['"]${PALETTE}(-(lighten|darken|accent)-[1-5])?['"]`,
)

const CSS_NAMED_COLORS =
  '(white|black|red|green|blue|grey|gray|yellow|orange|purple|pink|brown|cyan|teal|lime|indigo|silver|navy|maroon|olive|aqua|fuchsia|magenta)'

describe('design system conventions', () => {
  it('uses no mdi-* icon strings', () => {
    expect(scanSource(/['"\s>]mdi-[a-z0-9-]+/)).toEqual([])
  })

  it('wires the shared Vuetify', () => {
    const main = readFileSync(join(SRC, 'main.ts'), 'utf8')
    expect(main).toContain("'@hydroserver/design-system/vue/vuetify'")
    for (const css of [
      'fonts',
      'colors',
      'layout',
      'typography',
      'components',
    ]) {
      expect(main).toContain(`'@hydroserver/design-system/${css}.css'`)
    }
    expect(existsSync(join(SRC, 'plugins', 'vuetify.ts'))).toBe(false)
  })

  it('uses the shared loader and keeps no local copy', () => {
    const app = readFileSync(join(SRC, 'App.vue'), 'utf8')
    expect(app).toContain('HsFullScreenLoader')
    expect(app).toContain('loading-text="Loading Page..."')
    expect(
      existsSync(join(SRC, 'components', 'base', 'FullScreenLoader.vue')),
    ).toBe(false)
  })

  it('hardcodes no hex colors', () => {
    expect(scanSource(/(?<![\w&/])#[0-9a-fA-F]{3,8}\b/)).toEqual([])
  })

  it('hardcodes no rgb() or rgba() colors', () => {
    expect(scanSource(/\brgba?\(\s*\d/)).toEqual([])
  })

  it('uses no MD3 type classes', () => {
    expect(
      scanSource(/\btext-(display|headline|title|body|label)-(small|medium|large)\b/),
    ).toEqual([])
  })

  it('uses no v-btn-primary', () => {
    expect(scanSource(/v-btn-primary|VBtnPrimary/)).toEqual([])
  })

  it('uses no literal palette colors', () => {
    expect(scanSource(PALETTE_COLOR_STRING)).toEqual([])
    expect(
      scanSource(new RegExp(String.raw`\b(bg|text)-${PALETTE}(-[a-z0-9-]+)?\b`)),
    ).toEqual([])
  })

  it('uses no CSS named colors', () => {
    expect(scanSource(isNamedColor)).toEqual([])
  })

  it('uses radius tokens, not px literals', () => {
    expect(scanSource(isRadiusLiteral)).toEqual([])
  })

  it('uses spacing tokens, not px or rem literals', () => {
    expect(scanSource(isSpacingLiteral)).toEqual([])
  })

  describe('guards catch planted examples', () => {
    it.each([
      '  color: white;',
      '.a { color: white; }',
      '.a { background-color: gray; border: 1px solid red; }',
      "  :style=\"{ backgroundColor: 'navy' }\"",
      "const style = { borderColor: 'silver' }",
    ])('named color: %s', (line) => {
      expect(isNamedColor(line)).toBe(true)
    })

    it.each([
      '  white-space: nowrap;',
      '.a { color: rgb(var(--v-theme-primary)); }',
      "  transition: color 120ms ease;",
      "  backgroundColor: SOURCE_CONTEXT_COLOR,",
    ])('allows: %s', (line) => {
      expect(isNamedColor(line)).toBe(false)
    })

    it('palette list includes gray', () => {
      expect(PALETTE_COLOR_STRING.test("color: 'gray'")).toBe(true)
    })

    it.each([
      '  border-radius: 8px;',
      '  border-top-left-radius: calc(var(--hs-radius-md) + 40px);',
      '  border-radius: calc(var(--hs-radius-md) - 2px);',
      '  border-radius: var(--hs-radius-sm) 4px;',
      "  borderRadius: '6px',",
    ])('radius literal: %s', (line) => {
      expect(isRadiusLiteral(line)).toBe(true)
    })

    it.each([
      '  border-radius: var(--hs-radius-md);',
      '  border-top-left-radius: calc(var(--hs-radius-md) - 1px);',
      '  border-radius: 50%;',
      '  border-radius: 0 !important;',
    ])('allows: %s', (line) => {
      expect(isRadiusLiteral(line)).toBe(false)
    })

    it.each([
      '  padding: 4px 8px;',
      '  margin-top: -7px;',
      '  gap: 0.25rem;',
      '  column-gap: 6px;',
      '.a { margin: 0 auto 2px; }',
      '<div style="padding-left: 12px">',
      "  :style=\"{ paddingTop: '4px' }\"",
      "const style = { marginInlineStart: '1rem' }",
    ])('spacing literal: %s', (line) => {
      expect(isSpacingLiteral(line)).toBe(true)
    })

    it.each([
      '  padding: var(--hs-space-4) var(--hs-space-8);',
      '  margin: calc(-1 * var(--hs-space-10)) 0;',
      '  margin-inline: auto;',
      '  gap: 0;',
      '    margin: { l: 40, r: 20 },',
      '  transition: margin 120ms ease;',
    ])('allows: %s', (line) => {
      expect(isSpacingLiteral(line)).toBe(false)
    })
  })
})

// A CSS declaration at the start of a line or after `{` or `;`.
const CSS_NAMED_COLOR = new RegExp(
  String.raw`(^|[{;])\s*[a-z-]+\s*:[^;'"{}]*\b${CSS_NAMED_COLORS}\b[^;'"{}]*;`,
)
// A JS style key such as `backgroundColor: 'navy'`.
const JS_NAMED_COLOR = new RegExp(
  String.raw`\b(color|fill|stroke|background|[a-z]+(Color|Fill|Stroke))\s*:\s*['"\x60]${CSS_NAMED_COLORS}\b`,
)
const SVG_NAMED_COLOR = new RegExp(`(stroke|fill)='${CSS_NAMED_COLORS}'`)

function isNamedColor(line: string): boolean {
  return [CSS_NAMED_COLOR, JS_NAMED_COLOR, SVG_NAMED_COLOR].some((p) =>
    p.test(line),
  )
}

const RADIUS_DECLARATION =
  /\b(border(-[a-z]+)*-radius|border[A-Z][A-Za-z]*Radius|borderRadius)['"]?\s*:\s*([^;}]*)/
// The one calc() allowed: an inner corner inside a 1px border.
const INNER_RADIUS = /calc\(var\(--hs-radius-[a-z]+\) - 1px\)/g

function isRadiusLiteral(line: string): boolean {
  const value = RADIUS_DECLARATION.exec(line)?.[3]
  if (value === undefined) return false
  const rest = value.replace(INNER_RADIUS, '')
  return /\d(px|rem|em)\b/.test(rest) || /calc\(/.test(rest)
}

const CSS_SPACING =
  /\b(padding|margin|gap|row-gap|column-gap)(-[a-z]+)*\s*:[^;{}]*\d(px|rem)\b/
const JS_SPACING =
  /\b(padding|margin|gap|rowGap|columnGap)([A-Z][a-z]+)*\s*:\s*['"\x60][^'"\x60]*\d(px|rem)\b/

function isSpacingLiteral(line: string): boolean {
  return CSS_SPACING.test(line) || JS_SPACING.test(line)
}
