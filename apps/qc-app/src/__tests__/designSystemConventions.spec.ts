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
    return /\.(vue|ts)$/.test(name) ? [path] : []
  })
}

// Returns file:line for every line in src/**/*.{vue,ts} (excluding tests) matching pattern.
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

  it('hardcodes no hex colors outside the nav rail', () => {
    const hits = scanSource(/(?<![\w&/])#[0-9a-fA-F]{3,8}\b/).filter(
      (hit) => !hit.includes('NavigationRail.vue'),
    )
    expect(hits).toEqual([])
  })

  it('hardcodes no rgb() or rgba() colors outside the nav rail', () => {
    const hits = scanSource(/\brgba?\(\s*\d/).filter(
      (hit) => !hit.includes('NavigationRail.vue'),
    )
    expect(hits).toEqual([])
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
    const palette = '(red|teal|orange|green|blue|deep-purple|blue-grey|grey)'
    expect(scanSource(new RegExp(`color="${palette}[a-z0-9-]*"`))).toEqual([])
    expect(
      scanSource(new RegExp(String.raw`\b(bg|text)-${palette}[a-z0-9-]*`)),
    ).toEqual([])
  })
})
