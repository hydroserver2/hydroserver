import '@/styles/global.scss'
import { createApp, h } from 'vue'
import { createPinia } from 'pinia'
import vuetify from './vuetify'
import './hydroshare.css'
import { setPlotCapOverride, PLOT_CAP } from '@/utils/plotCap'
import { setEmphasizePrimary } from '@/utils/plotting/options'
import TimeseriesViewer from './TimeseriesViewer.vue'
import { hydroshareSource } from './hydroshareSource'
import type { TimeseriesDataSource, ViewerHandle } from './types'

export { hydroshareSource }
export type * from './types'

/** Mount a read-only viewer on `el`. One viewer at a time: the QC stores are module singletons. */
export function mountTimeseriesViewer(
  el: HTMLElement,
  opts: { source: TimeseriesDataSource; title?: string }
): ViewerHandle {
  setPlotCapOverride(PLOT_CAP + 1)
  setEmphasizePrimary(true)
  el.classList.add('ts-viewer', 'v-theme--hydroshare')
  const app = createApp({ render: () => h(TimeseriesViewer, { source: opts.source, title: opts.title }) })
  app.use(createPinia())
  app.use(vuetify)
  app.mount(el)
  return {
    unmount() {
      app.unmount()
      setPlotCapOverride(null)
      setEmphasizePrimary(false)
    },
  }
}
