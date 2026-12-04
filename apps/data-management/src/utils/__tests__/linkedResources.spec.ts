import { describe, expect, it } from 'vitest'
import { linkedResourceView } from '../linkedResources'

const resource = (link: string, source?: 'file' | 'link') =>
  ({ id: 'r', name: 'Resource', type: 'Documentation', link, source }) as any

describe('linkedResourceView', () => {
  const folders = ['datastreams/ds-1']

  it('recognizes uploaded files by their storage folder', () => {
    const view = linkedResourceView(
      resource('https://example.com/media/datastreams/ds-1/field%20notes.pdf?s=1'),
      folders
    )
    expect(view).toMatchObject({
      isFile: true,
      extension: 'PDF',
      filename: 'field notes.pdf',
    })
  })

  it('treats other addresses as links, including other datastreams', () => {
    for (const link of [
      'https://example.com/manual.pdf',
      'https://example.com/media/datastreams/ds-2/notes.pdf',
    ])
      expect(linkedResourceView(resource(link), folders)).toMatchObject({
        isFile: false,
        extension: undefined,
        filename: '',
      })
  })

  it('trusts the server when it says what the resource is', () => {
    expect(
      linkedResourceView(
        resource('https://example.com/media/datastreams/ds-1/a.pdf', 'link'),
        folders
      ).isFile
    ).toBe(false)
  })

  it('never exposes a script address', () => {
    expect(
      linkedResourceView(resource('javascript:alert(1)'), folders).url
    ).toBeNull()
  })
})
