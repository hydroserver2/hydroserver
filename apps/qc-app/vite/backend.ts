import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Plugin, ProxyOptions } from 'vite'

// Backend paths the dev server forwards. Signing in through them stores the
// session cookie on the dev origin, so a remote backend works like Django
// serving the app.
const BACKEND_PATHS = ['/api', '/accounts', '/identity', '/.well-known', '/static']

// Data Django renders into the app page (see django/templates/qc/index.html).
const SHELL_DATA_IDS = ['app-settings', 'current-user']

export function backendProxy(target: string): Record<string, ProxyOptions> {
  return Object.fromEntries(
    BACKEND_PATHS.map((path) => [path, { target, changeOrigin: true }])
  )
}

function shellDataTag(html: string, id: string): string | undefined {
  return html.match(
    new RegExp(`<script id="${id}" type="application/json">[\\s\\S]*?</script>`)
  )?.[0]
}

/** Copies the backend page's settings and signed-in user into the dev page. */
export function injectShellData(template: string, shell: string): string {
  return SHELL_DATA_IDS.reduce((html, id) => {
    const target = shellDataTag(html, id)
    const source = shellDataTag(shell, id)
    return target && source ? html.replace(target, () => source) : html
  }, template)
}

function isPageRequest(url: string, accept: string | undefined, base: string) {
  const path = url.split(/[?#]/)[0]!
  return (
    accept?.includes('text/html') === true &&
    path.startsWith(base) &&
    !/\.[a-z0-9]+$/i.test(path)
  )
}

/**
 * Serves the dev page with the data Django would render into it, fetched
 * from the backend with the browser's cookies.
 */
export function backendShell(target: string): Plugin {
  return {
    name: 'qc-backend-shell',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const url = req.url ?? '/'
        if (req.method !== 'GET' || !isPageRequest(url, req.headers.accept, server.config.base)) {
          return next()
        }
        try {
          const template = await readFile(resolve(server.config.root, 'index.html'), 'utf-8')
          const shell = await fetch(new URL('/qc/', target), {
            headers: { accept: 'text/html', cookie: req.headers.cookie ?? '' },
            redirect: 'manual',
            signal: AbortSignal.timeout(10_000),
          })
          if (!shell.ok) throw new Error(`${shell.status} ${shell.statusText}`)
          const html = await server.transformIndexHtml(
            url,
            injectShellData(template, await shell.text()),
            req.originalUrl
          )
          for (const [name, value] of Object.entries(server.config.server.headers ?? {})) {
            if (value !== undefined) res.setHeader(name, value)
          }
          res.setHeader('Content-Type', 'text/html')
          res.end(html)
        } catch (error) {
          server.config.logger.warn(
            `Could not load the page data from ${target}: ${String(error)}`,
            { timestamp: true }
          )
          next()
        }
      })
    },
  }
}
