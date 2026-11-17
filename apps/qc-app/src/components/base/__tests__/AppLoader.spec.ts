import { describe, it, expect } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { readFileSync } from 'node:fs'

describe('App loader', () => {
  it('uses the shared loader and keeps no local copy', () => {
    const app = readFileSync(resolve(__dirname, '../../../App.vue'), 'utf8')
    expect(app).toContain('HsFullScreenLoader')
    expect(app).toContain('loading-text="Loading Page..."')
    expect(existsSync(resolve(__dirname, '../FullScreenLoader.vue'))).toBe(false)
  })
})
