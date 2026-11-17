/**
 * Edit history toolbar:
 *   - Undo (toolbar + Ctrl+Z) pops the trailing edit and repopulates
 *     the redoStack; Redo re-applies it.
 *   - Expand chevron on a history row opens the Arguments panel.
 *   - The undo button on the trailing entry rolls it back.
 *
 * We exercise the flow end-to-end: one filter + one edit, then undo /
 * redo the edit and check the row count.
 */

import { expect, test, type Page } from '@playwright/test'
import { installMocks } from './support/mocks'
import { openOp, setupEditView, waitForSelection } from './support/app'
import { expectHistoryContains, selectAllPoints } from './support/ops'
import { buildObservations } from './support/fixtures'

test.describe('edit history toolbar', () => {
  test.beforeEach(async ({ page }) => {
    await installMocks(page, { qcHistories: true })
    await setupEditView(page)
    await selectAllPoints(page)
    await openOp(page, 'changeValues')
    // Press Enter on the field instead of clicking Apply, for the same reason
    // as the selectAllPoints helper: Firefox occasionally fires the
    // Apply click before Vuetify's v-text-field commits, which leaves
    // the button's `:disabled` guard tripped and silently swallows the
    // click. The field's `@keyup.enter` handler dispatches in one
    // event, removing the commit/click race.
    const value = page.getByLabel('Value')
    await value.fill('1')
    await value.press('Enter')
    await expectHistoryContains(page, 'Change Values')
  })

  test('toolbar undo / redo buttons round-trip the trailing edit', async ({
    page,
  }) => {
    // Snapshot the post-edit row count. Edit ops emit a trailing
    // SELECTION through `recordPostActionSelection` (see
    // useFilterDispatch), so the exact count depends on whether that
    // marker landed. We just want round-trip invariance, not a fixed
    // integer.
    const rows = page.locator('[data-testid^="history-item-"]')
    const initial = await rows.count()
    expect(initial).toBeGreaterThanOrEqual(2)

    await page.getByTestId('history-undo-btn').click()
    await expect(rows).toHaveCount(initial - 1)

    await page.getByTestId('history-redo-btn').click()
    await expect(rows).toHaveCount(initial)
  })

  test('expand chevron reveals the Arguments panel for a history row', async ({
    page,
  }) => {
    const row = page.getByTestId('history-item-1')
    await row
      .getByRole('button', { name: 'Expand arguments', exact: true })
      .click()
    await expect(row.getByText('Arguments')).toBeVisible()
  })

  test('per-item undo button on the trailing entry rolls it back', async ({
    page,
  }) => {
    // Per-item undo is only rendered on the trailing row, whatever its
    // index. Locate by the testid prefix instead of pinning to the
    // CHANGE_VALUES row, since `recordPostActionSelection` may have
    // appended a SELECTION marker after it.
    const rows = page.locator('[data-testid^="history-item-"]')
    const initial = await rows.count()
    expect(initial).toBeGreaterThanOrEqual(2)

    // The toolbar Undo button also matches `history-undo-*`; restrict to
    // the per-item buttons (`history-undo-<index>`) by requiring a digit.
    await page
      .locator('[data-testid^="history-undo-"]')
      .and(page.locator(':not([data-testid="history-undo-btn"])'))
      .click()
    await expect(rows).toHaveCount(initial - 1)
  })
})

test.describe('edit history points', () => {
  // A threshold over the sine wave selects points from separate peaks, like
  // a lasso around scattered points.
  const { phenomenonTime, result } = buildObservations()
  const picked = phenomenonTime.filter((_, i) => result[i]! > 13)

  /** How the app shows a point's time, in the browser's zone. */
  const pointText = (iso: string) =>
    new Intl.DateTimeFormat('en-US', {
      year: 'numeric',
      month: 'short',
      day: '2-digit',
      hour: '2-digit',
      hour12: false,
      minute: '2-digit',
      second: '2-digit',
    }).format(Date.parse(iso))

  const selectedCount = (page: Page) =>
    page.evaluate(() => window.__vbwTestHooks!.waitForSelectedData(0, 1_000))

  test('an edit lists the points it changed, and the selection step shows them', async ({
    page,
  }) => {
    await installMocks(page, { qcHistories: true })
    await setupEditView(page)
    await openOp(page, 'valueThreshold')
    const threshold = page.getByLabel('Value')
    await threshold.fill('13')
    await threshold.press('Enter')
    await waitForSelection(page, picked.length)
    expect(await selectedCount(page)).toBe(picked.length)

    await openOp(page, 'changeValues')
    const value = page.getByLabel('Value')
    await value.fill('1')
    await value.press('Enter')
    await expectHistoryContains(page, 'Change Values')

    const row = page
      .locator('[data-testid^="history-item-"]')
      .filter({ hasText: 'Change Values' })
    const index = (await row.getAttribute('data-testid'))!.split('-').pop()
    await row
      .getByRole('button', { name: 'Expand arguments', exact: true })
      .click()
    const points = page.getByTestId(`history-points-${index}`)
    await expect(points).toContainText(`Points (${picked.length})`)
    await expect(points).toContainText(pointText(picked[0]!))

    await page.getByTestId('clear-selection-btn').click()
    await expect.poll(() => selectedCount(page)).toBe(0)

    // Stepping back to the selection highlights its points again.
    const selection = page
      .locator('[data-testid^="history-item-"]')
      .filter({ hasText: 'Value Threshold' })
    const selectionIndex = (await selection.getAttribute('data-testid'))!
      .split('-')
      .pop()
    await page.getByTestId(`history-step-btn-${selectionIndex}`).click()
    await expect(page.getByTestId('history-preview-banner')).toBeVisible()
    await expect.poll(() => selectedCount(page)).toBe(picked.length)
  })
})

test.describe('edit history at 1440px', () => {
  test('fits its actions and cards inside the column', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await installMocks(page, { qcHistories: true })
    await setupEditView(page)
    await selectAllPoints(page)
    await openOp(page, 'changeValues')
    const value = page.getByLabel('Value')
    await value.fill('1')
    await value.press('Enter')
    await expectHistoryContains(page, 'Change Values')

    const column = page.locator('.edit-view__history')
    const col = (await column.boundingBox())!
    const right = col.x + col.width

    const ids = ['exit-save-btn', 'exit-discard-btn', 'exit-commit-btn']
    const boxes = await Promise.all(
      ids.map(async (id) => (await page.getByTestId(id).boundingBox())!)
    )
    expect(new Set(boxes.map((b) => Math.round(b.y))).size).toBe(1)
    for (const b of boxes) expect(b.x + b.width).toBeLessThanOrEqual(right)

    const cards = column.locator(
      '[data-testid^="history-item-"], .v-timeline-item__body'
    )
    const n = await cards.count()
    expect(n).toBeGreaterThan(1)
    for (let i = 0; i < n; i++) {
      const b = (await cards.nth(i).boundingBox())!
      expect(b.x + b.width).toBeLessThanOrEqual(right + 1)
    }
    const overflow = await column.evaluate(
      (el) => el.scrollWidth - el.clientWidth
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
