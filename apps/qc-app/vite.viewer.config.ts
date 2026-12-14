import { defineConfig, type Plugin as VitePlugin } from 'vite'
import { resolve } from 'path'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import type { AtRule, Declaration, Plugin as PostcssPlugin, Rule } from 'postcss'

const SCOPE = ':is(.ts-viewer, .v-overlay-container)'

/** Scope every rule under the viewer root and Vuetify's overlay container, without cascade layers. */
function scopeCss(): PostcssPlugin {
  return {
    postcssPlugin: 'ts-viewer-scope',
    AtRule: {
      // Unlayered host CSS (Bootstrap) would otherwise beat every layered rule.
      layer(at: AtRule) {
        if (at.nodes?.length) at.replaceWith(at.nodes)
        else at.remove()
      },
    },
    // The host page sets html { font-size: 10px }; pin rem to Vuetify's 16px base.
    Declaration(decl: Declaration) {
      if (decl.value.includes('rem')) {
        decl.value = decl.value.replace(/(-?\d*\.?\d+)rem\b/g, (_, n) => `${+(parseFloat(n) * 16).toFixed(3)}px`)
      }
    },
    Rule(rule: Rule) {
      if ((rule as Rule & { _scoped?: boolean })._scoped) return
      const parent = rule.parent as AtRule | undefined
      if (parent?.type === 'atrule' && /keyframes$/i.test(parent.name)) return
      rule.selectors = rule.selectors.map((sel) => {
        if (sel.includes('.ts-viewer')) return sel
        const bare = sel.replace(/^(:root|html|body)\b\s*/, '')
        return bare ? `${SCOPE} ${bare}` : SCOPE
      })
      ;(rule as Rule & { _scoped?: boolean })._scoped = true
    },
  }
}

const noPublicDir: VitePlugin = { name: 'no-public', config: () => ({ publicDir: false }) }

export default defineConfig({
  plugins: [vue(), vuetify({ autoImport: true, styles: { configFile: 'src/styles/settings.scss' } }), noPublicDir],
  css: {
    preprocessorOptions: { scss: { api: 'modern-compiler' } },
    postcss: { plugins: [scopeCss()] },
  },
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
  resolve: {
    extensions: ['.js', '.json', '.vue', '.scss', '.ts'],
    alias: {
      '@': resolve(__dirname, 'src'),
      '@uwrl/qc-utils': resolve(__dirname, '../../packages/qc-utils/src/index.ts'),
      '@hydroserver/client': resolve(__dirname, '../../packages/hydroserver-ts/src/index.ts'),
    },
  },
  build: {
    outDir: process.env.VIEWER_OUT_DIR ?? 'dist-viewer',
    emptyOutDir: true,
    cssCodeSplit: false,
    lib: {
      entry: resolve(__dirname, 'src/viewer/index.ts'),
      formats: ['es'],
      fileName: () => 'timeseries-viewer.js',
      cssFileName: 'timeseries-viewer',
    },
    rollupOptions: { output: { codeSplitting: false } },
  },
})
