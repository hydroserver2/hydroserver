import { describe, expect, it } from 'vitest'
import { injectShellData } from '../backend'

const template = `<body>
  <div id="app"></div>
  <script id="app-settings" type="application/json"></script>
  <script id="current-user" type="application/json"></script>
  <script type="module" src="/src/main.ts"></script>
</body>`

const shell = `<body>
    <div id="app"></div>
    <script id="app-settings" type="application/json">{"authenticationConfiguration": {"csrfCookieName": "csrftoken"}}</script>
    <script id="current-user" type="application/json">{"email": "owner@example.com"}</script>
  </body>`

describe('injectShellData', () => {
  it("copies the backend's settings and signed-in user into the dev page", () => {
    expect(injectShellData(template, shell)).toBe(`<body>
  <div id="app"></div>
  <script id="app-settings" type="application/json">{"authenticationConfiguration": {"csrfCookieName": "csrftoken"}}</script>
  <script id="current-user" type="application/json">{"email": "owner@example.com"}</script>
  <script type="module" src="/src/main.ts"></script>
</body>`)
  })

  it('keeps a signed-out user as null', () => {
    const signedOut = shell.replace('{"email": "owner@example.com"}', 'null')

    expect(injectShellData(template, signedOut)).toContain(
      '<script id="current-user" type="application/json">null</script>'
    )
  })

  it('leaves the page alone when the backend sends no data', () => {
    expect(injectShellData(template, '<html></html>')).toBe(template)
  })
})
