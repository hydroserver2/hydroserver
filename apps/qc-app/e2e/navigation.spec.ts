/**
 * Workspace picker + navigation rail flows:
 *   - fresh browser redirects to /workspaces
 *   - picking a workspace navigates to Home
 *   - the nav-rail workspace-switch button offers to revisit the picker
 *   - the edit rail item is enabled only while an edit target is set
 *   - leaving the workspace runs the leave flow (see leave-session.spec.ts)
 *   - switching to the Select view keeps the session and asks nothing
 */

import { expect, test, type Page } from '@playwright/test'
import { installMocks, type MockQcSession } from './support/mocks'
import {
  gotoHome,
  leaveDialog,
  plotDatastreamById,
  railItem,
  setupEditView,
  startSessionFromRow,
} from './support/app'
import { applyChangeValues, expectHistoryContains } from './support/ops'
import { DATASTREAM_ID_B, WORKSPACE_ID } from './support/fixtures'

function expectWorkspacePicker(page: Page) {
  return expect(page.getByTestId(`workspace-pick-${WORKSPACE_ID}`)).toBeVisible({
    timeout: 30_000,
  })
}

const tooltip = (page: Page, text: string) =>
  page.getByRole('tooltip').filter({ hasText: text })

test.describe('navigation', () => {
  test.beforeEach(async ({ page }) => {
    await installMocks(page, { qcHistories: true })
  })

  test('fresh browser redirects to the workspace picker', async ({ page }) => {
    await page.goto('/')
    // Either still /workspaces, or the picker's select button is visible.
    await expect(
      page
        .getByRole('listitem')
        .filter({ hasText: 'E2E Test Workspace' })
        .getByRole('button', { name: /^Select$/ })
    ).toBeVisible({ timeout: 15_000 })
  })

  test('picking a workspace lands the user on Home', async ({ page }) => {
    // Don't use `gotoHome` here: it pre-seeds localStorage and skips
    // the picker. We want to exercise the actual pick flow.
    await page.goto('/')
    const pickButton = page
      .getByRole('listitem')
      .filter({ hasText: 'E2E Test Workspace' })
      .getByRole('button', { name: /^Select$/ })
    await expect(pickButton).toBeVisible({ timeout: 30_000 })
    // `force: true` keeps Firefox from stalling on Vuetify's v-list-item
    // + inner button actionability check (the row itself also carries
    // a @click handler, which sometimes confuses the stability poll).
    await pickButton.click({ force: true })
    await expect(page.getByTestId('datastreams-table')).toBeVisible({
      timeout: 30_000,
    })
  })

  test('the current workspace offers Continue back to Home', async ({
    page,
  }) => {
    await gotoHome(page)
    await page.getByTestId('nav-rail-workspaces').click()
    await expect(page.getByTestId('workspace-current-hint')).toContainText(
      'E2E Test Workspace'
    )
    const button = page.getByTestId(`workspace-pick-${WORKSPACE_ID}`)
    await expect(button).toHaveText(/Continue/)
    await button.click({ force: true })
    await expect(page.getByTestId('datastreams-table')).toBeVisible({
      timeout: 30_000,
    })
  })

  test('Edit rail item is disabled outside the editor', async ({ page }) => {
    test.slow()
    await gotoHome(page)
    const editRail = railItem(page, 'Edit')
    await expect(editRail).toHaveAttribute('aria-disabled', 'true')
    // Plotting never picks an edit target.
    await plotDatastreamById(page, DATASTREAM_ID_B)
    await expect(editRail).toHaveAttribute('aria-disabled', 'true')
    await startSessionFromRow(page)
    await expect(editRail).not.toHaveAttribute('aria-disabled', 'true')
  })

  test('the disabled Edit item explains itself on hover', async ({ page }) => {
    await gotoHome(page)
    const editRail = railItem(page, 'Edit')
    await expect(editRail).toHaveAttribute('aria-disabled', 'true')
    await editRail.hover()
    await expect(tooltip(page, 'Edit a datastream from its row first.')).toBeVisible()
  })

  test('the Workspaces button names the current workspace on hover', async ({
    page,
  }) => {
    await gotoHome(page)
    await page.getByTestId('nav-rail-workspaces').hover()
    await expect(
      tooltip(page, 'Workspace: E2E Test Workspace · click to switch')
    ).toBeVisible()
  })

  test('the Time zone button shows its label and the zone', async ({ page }) => {
    await gotoHome(page)
    const button = page.getByTestId('nav-rail-time-zone')
    await expect(button).toContainText('Time zone')
    await expect(button.locator('.hs-nav-rail__sublabel')).not.toBeEmpty()
  })

  test('the Time zone menu opens beside its button and coexists with the tooltip', async ({
    page,
  }) => {
    await gotoHome(page)
    const button = page.getByTestId('nav-rail-time-zone')
    await button.hover()
    const hint = tooltip(page, 'Time zone:')
    await expect(hint).toBeVisible()
    await button.click()
    const menu = page.getByTestId('time-zone-menu')
    await expect(menu).toBeVisible()
    await expect(hint).toBeVisible()
    const [b, m] = await Promise.all([button.boundingBox(), menu.boundingBox()])
    expect(m!.x).toBeGreaterThanOrEqual(b!.x + b!.width)
    expect(m!.y).toBeLessThan(b!.y + b!.height)
    expect(m!.y + m!.height).toBeGreaterThan(b!.y)
  })

  test('the Performance button opens its dialog beside it', async ({ page }) => {
    await gotoHome(page)
    const button = page.getByTestId('calibration-button')
    await button.click()
    const card = page.getByText('Performance calibration').last()
    await expect(card).toBeVisible()
    const menu = page.locator('.v-overlay--active .v-card')
    const [b, m] = await Promise.all([button.boundingBox(), menu.boundingBox()])
    expect(m!.x).toBeGreaterThanOrEqual(b!.x + b!.width)
  })

  test('the logo stays in the rail header', async ({ page }) => {
    await gotoHome(page)
    await expect(
      page.getByTestId('nav-rail').getByTestId('nav-rail-home')
    ).toBeVisible()
  })
})

test.describe('navigation: narrow screens', () => {
  test.use({ viewport: { width: 640, height: 800 } })

  test('the rail is a row with the logo first and the footer last', async ({
    page,
  }) => {
    await installMocks(page, { qcHistories: true })
    await gotoHome(page)
    const rail = page.getByTestId('nav-rail')
    const home = rail.getByTestId('nav-rail-home')
    const logout = page.getByTestId('nav-rail-logout')
    await expect(home).toBeVisible()
    const [h, l] = await Promise.all([home.boundingBox(), logout.boundingBox()])
    expect(h!.x).toBeLessThan(l!.x)
    expect(Math.abs(h!.y - l!.y)).toBeLessThan(80)
    expect(l!.x + l!.width).toBeLessThanOrEqual(640)
    // The rail is a top bar, so the content starts below it.
    const table = await page.getByTestId('datastreams-table').boundingBox()
    expect(table!.y).toBeGreaterThan(h!.y + h!.height)
  })
})

test.describe('navigation: leaving a QC session', () => {
  let submissions: Array<{ mode: string | null; body: any }>
  let sessions: MockQcSession[]

  test.beforeEach(async ({ page }) => {
    // Entering through the row Edit flow and starting a session is slow
    // enough to outrun the default budget when these run in parallel.
    test.slow()
    submissions = []
    sessions = []
    await installMocks(page, {
      qcHistories: true,
      submissions,
      qcSessionState: sessions,
    })
    await setupEditView(page)
  })

  test('the workspace switch saves the draft on the way out', async ({
    page,
  }) => {
    await applyChangeValues(page)

    await page.getByTestId('nav-rail-workspaces').click()
    const dialog = leaveDialog(page)
    await expect(dialog).toContainText('Unsaved edits')
    await page.getByTestId('leave-save-btn').click()

    await expectWorkspacePicker(page)
    const session = sessions.find((s) => s.status === 'in_progress')
    expect(session!.operations.map((o) => o.operationType)).toContain(
      'CHANGE_VALUES'
    )
    expect(submissions).toHaveLength(0)
  })

  test('cancelling the workspace switch cancels the navigation', async ({
    page,
  }) => {
    await applyChangeValues(page)

    await page.getByTestId('nav-rail-workspaces').click()
    await expect(leaveDialog(page)).toBeVisible()
    await page.getByTestId('leave-cancel-btn').click()

    await expect(leaveDialog(page)).toHaveCount(0)
    await expect(page.getByTestId('edit-plot-column')).toBeVisible()
    await expectHistoryContains(page, 'Change Values')
    expect(submissions).toHaveLength(0)
  })

  // Switching views is not an exit, so it never asks.
  test('the Select view keeps the session with unsaved edits', async ({
    page,
  }) => {
    await applyChangeValues(page)

    await railItem(page, 'Select').click()
    await expect(page.getByTestId('datastreams-table')).toBeVisible({
      timeout: 30_000,
    })
    await expect(leaveDialog(page)).toHaveCount(0)
    await expect(page.getByTestId('edit-target-panel')).toBeVisible()
    const session = sessions.find((s) => s.status === 'in_progress')
    expect(session!.operations).toHaveLength(0)
  })
})
