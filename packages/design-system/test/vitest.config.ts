import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [vue()],
  resolve: { dedupe: ['vue', 'vuetify', '@mdi/js'] },
  server: { fs: { allow: ['..'] } },
  test: {
    environment: 'jsdom',
    include: ['*.spec.ts'],
    server: { deps: { inline: ['vuetify'] } },
  },
})
