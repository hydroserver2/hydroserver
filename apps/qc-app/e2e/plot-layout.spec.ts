/**
 * The editor plot fills its container once the Edit view opens through the
 * row Edit flow. Plotly can lay the plot out while the view is still
 * switching, so the resize observer has to catch up to the container's final
 * size.
 */

import { expect, test, type Page } from '@playwright/test'
import { installMocks } from './support/mocks'
import { openOp, setupEditView } from './support/app'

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

  test('groups the plot tools left to right like the old modebar', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await installMocks(page, { qcHistories: true })
    await setupEditView(page)
    const ids = ['history', 'zoom', 'drag', 'reset', 'fit']
    const boxes = await Promise.all(
      ids.map((id) => page.getByTestId(`plot-tools-${id}`).boundingBox())
    )
    for (let i = 1; i < boxes.length; i++) {
      expect(boxes[i]!.x).toBeGreaterThanOrEqual(boxes[i - 1]!.x + boxes[i - 1]!.width)
    }
    const drag = page.getByTestId('plot-tools-drag')
    await expect(drag.getByRole('button')).toHaveCount(3)
    await expect(drag.getByTestId('plot-tool-box-select')).toBeVisible()
    await expect(page.locator('.modebar-btn')).toHaveCount(0)
  })

  test.describe('right column', () => {
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 })
      await installMocks(page, { qcHistories: true })
      await setupEditView(page)
    })

    test('keeps the collapse button in the Plotted datastreams header', async ({
      page,
    }) => {
      const header = page.getByTestId('plotted-header')
      await expect(header.getByTestId('aux-collapse-btn')).toBeVisible()
      await expect(page.locator('.edit-view__sidebar-bar')).toHaveCount(0)

      await header.getByTestId('aux-collapse-btn').click()
      await expect(page.getByTestId('plotted-header')).toHaveCount(0)
      await page.getByTestId('aux-expand-btn').click()
      await expect(page.getByTestId('plotted-header')).toBeVisible()
    })

    test('folds Plotted datastreams while an operation is open', async ({
      page,
    }) => {
      const body = page.getByTestId('plotted-body')
      const count = page.getByTestId('plotted-count')
      await expect(body).toBeVisible()
      const rows = await body.locator('.plotted-item').count()
      expect(rows).toBeGreaterThan(0)
      await expect(count).toHaveText(String(rows))

      await openOp(page, 'valueThreshold')
      await expect(body).toBeHidden()
      await expect(count).toHaveText(String(rows))

      await page.getByTestId('plotted-toggle').click()
      await expect(body).toBeVisible()

      await page.getByTestId('operation-close-btn').click()
      await expect(page.getByTestId('operation-panel-valueThreshold')).toHaveCount(0)
      await expect(body).toBeVisible()
    })

    test('unfolds again once the form closes', async ({ page }) => {
      const body = page.getByTestId('plotted-body')
      await openOp(page, 'valueThreshold')
      await expect(body).toBeHidden()
      await page.getByTestId('operation-close-btn').click()
      await expect(body).toBeVisible()
    })

    test('drags the history and form split and keeps it', async ({ page }) => {
      await openOp(page, 'valueThreshold')
      const history = page.locator('.edit-view__history')
      const handle = page.getByTestId('history-form-split')
      const before = (await history.boundingBox())!.height
      const h = (await handle.boundingBox())!
      await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2)
      await page.mouse.down()
      await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2 + 80, {
        steps: 5,
      })
      await page.mouse.up()
      await expect
        .poll(async () => (await history.boundingBox())!.height)
        .toBeGreaterThan(before + 40)

      const stored = await page.evaluate(() => {
        const raw = localStorage.getItem('qc:uiLayout:v1')
        return raw
          ? JSON.parse(raw).sizes['qc:editorLayout:historyFormSplit']
          : null
      })
      expect(stored).toBeGreaterThan(40)
    })
  })
})
