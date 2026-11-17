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
export function scanSource(pattern: RegExp): string[] {
  const hits: string[] = []
  for (const file of sourceFiles(SRC)) {
    readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .forEach((line, i) => {
        if (pattern.test(line)) hits.push(`${relative(SRC, file)}:${i + 1}`)
      })
  }
  return hits
}

const PALETTE =
  '(red|pink|purple|deep-purple|indigo|blue|light-blue|cyan|teal|green|light-green|lime|yellow|amber|orange|deep-orange|brown|blue-grey|grey|white|black)'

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
    expect(
      scanSource(new RegExp(`['"]${PALETTE}(-(lighten|darken|accent)-[1-5])?['"]`)),
    ).toEqual([])
    expect(
      scanSource(new RegExp(String.raw`\b(bg|text)-${PALETTE}(-[a-z0-9-]+)?\b`)),
    ).toEqual([])
  })

  it('uses no CSS named colors', () => {
    expect(
      scanSource(
        new RegExp(String.raw`^\s*[a-z-]+\s*:[^;'"]*\b${CSS_NAMED_COLORS}\b[^'"]*;`),
      ),
    ).toEqual([])
    expect(scanSource(new RegExp(`(stroke|fill)='${CSS_NAMED_COLORS}'`))).toEqual([])
  })

  it('uses radius tokens, not px literals', () => {
    // A calc() off a radius token (inner corners inside a border) is allowed.
    expect(
      scanSource(/border(-[a-z]+)*-radius\s*:(?![^;]*var\(--hs-radius)[^;]*\d+px/),
    ).toEqual([])
  })
})
