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
})
