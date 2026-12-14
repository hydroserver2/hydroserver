import Plotly from 'plotly.js-dist'
import { findFirstGreaterOrEqual, findLastLessOrEqual } from '@uwrl/qc-utils'

export interface CsvSeries {
  label: string
  t: ArrayLike<number>
  v: ArrayLike<number>
}

const quoteCsv = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)

/** CSV of every point in [begin, end]: series, ISO UTC time, value (empty for no-data). */
export function toCsv(series: CsvSeries[], begin: number, end: number): string {
  const rows = ['series,datetime_utc,value']
  for (const s of series) {
    const from = findFirstGreaterOrEqual(s.t as Float64Array, begin)
    const to = findLastLessOrEqual(s.t as Float64Array, end)
    const label = quoteCsv(s.label)
    for (let i = from; i <= to; i++) {
      const value = s.v[i]!
      rows.push(`${label},${new Date(s.t[i]!).toISOString()},${Number.isNaN(value) ? '' : value}`)
    }
  }
  return rows.join('\n')
}

export function downloadText(text: string, filename: string, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export async function exportPng(el: HTMLElement, filename: string): Promise<void> {
  await Plotly.downloadImage(el, {
    format: 'png',
    filename,
    width: el.clientWidth * 2,
    height: el.clientHeight * 2,
  })
}
