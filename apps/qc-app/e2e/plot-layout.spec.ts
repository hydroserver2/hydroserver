/**
 * The editor plot fills its container once the Edit view opens through the
 * row Edit flow. Plotly can lay the plot out while the view is still
 * switching, so the resize observer has to catch up to the container's final
 * size.
 */

import { expect, test, type Page } from '@playwright/test'
import { installMocks } from './support/mocks'
import { setupEditView } from './support/app'

/** Largest gap in px between Plotly's laid-out size and the plot div. */
function layoutMismatch(page: Page): Promise<number> {
  return page.evaluate(() => {
    const gd = document.querySelector('[data-testid="main-plot"]') as
      | (HTMLElement & { _fullLayout?: { width: number; height: number } })
      | null
    const layout = gd?._fullLayout
    if (!gd || !layout) return Number.MAX_SAFE_INTEGER
    return Math.max(
      Math.abs(layout.width - gd.offsetWidth),
      Math.abs(layout.height - gd.offsetHeight)
    )
  })
}

test.describe('editor plot layout', () => {
  test('fills its container after starting a session', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await installMocks(page, { qcHistories: true })
    await setupEditView(page)
    await expect
      .poll(() => layoutMismatch(page), { timeout: 5_000 })
      .toBeLessThanOrEqual(1)
  })

  test('keeps the toolbar on one row at 1440 wide', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await installMocks(page, { qcHistories: true })
    await setupEditView(page)
    await expect(page.getByTestId('plot-tool-box-select')).toBeVisible()

    const rows = await page.evaluate(() => {
      const toolbar = document.querySelector('.plot-toolbar') as HTMLElement
      const t = toolbar.getBoundingClientRect()
      const centers = [
        ...toolbar.querySelectorAll(
          '.plot-toolbar__tabs, [data-testid^="plot-tool-"], [data-testid="tooltips-counter"], [data-testid="time-range-btn"], [aria-label="Copy shareable link"], [aria-label="Plot controls"]'
        ),
      ].map((el) => {
        const r = el.getBoundingClientRect()
        return { top: r.top - t.top, mid: r.top + r.height / 2 }
      })
      return { height: t.height, centers }
    })
    expect(rows.centers.length).toBeGreaterThan(10)
    const mids = rows.centers.map((c) => c.mid)
    expect(Math.max(...mids) - Math.min(...mids)).toBeLessThanOrEqual(2)
    expect(rows.height).toBeLessThanOrEqual(56)
  })

  test('gives box and lasso their own group after the navigation tools', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await installMocks(page, { qcHistories: true })
    await setupEditView(page)
    const nav = page.getByTestId('plot-tools-navigation')
    const sel = page.getByTestId('plot-tools-selection')
    await expect(sel.getByRole('button')).toHaveCount(2)
    await expect(sel.getByTestId('plot-tool-box-select')).toBeVisible()
    await expect(sel.getByTestId('plot-tool-lasso-select')).toBeVisible()
    const [n, s] = await Promise.all([nav.boundingBox(), sel.boundingBox()])
    expect(s!.x).toBeGreaterThanOrEqual(n!.x + n!.width)
    await expect(page.locator('.modebar-btn')).toHaveCount(0)
  })
})
