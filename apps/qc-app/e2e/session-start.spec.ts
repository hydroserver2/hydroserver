/**
 * Starting a session on a managed datastream from the source row's Edit:
 *   - a new session's window starts where the committed history ends
 *   - after a commit, the next session starts from the same row
 *   - with a session in progress, the chooser says why none can start
 */

import { expect, test, type Page } from '@playwright/test'
import { installMocks, type MockQcSession } from './support/mocks'
import { goToSelect, gotoHome, setupEditView } from './support/app'
import { applyChangeValues } from './support/ops'
import {
  DATASTREAM_ID,
  FIXTURE_OBS_END_MS,
  FIXTURE_OBS_SPACING_MS,
  FIXTURE_OBS_START_MS,
  MANAGED_DATASTREAM_ID,
  QC_HISTORY_ID,
  QC_SESSION_AUTHOR,
  QC_SOURCE_CHECKSUM,
} from './support/fixtures'

/** What a `DatePickerField` shows for `when`: local MM/DD/YYYY and HH:MM. */
function pickerText(when: Date): [string, string] {
  const pad = (n: number) => String(n).padStart(2, '0')
  return [
    `${pad(when.getMonth() + 1)}/${pad(when.getDate())}/${when.getFullYear()}`,
    `${pad(when.getHours())}:${pad(when.getMinutes())}`,
  ]
}

const openChooser = (page: Page) =>
  page.getByTestId(`edit-datastream-${DATASTREAM_ID}`).click()

/** While a session is open its row offers Close in place of Edit. */
const closeEditTarget = (page: Page) =>
  page.getByTestId(`close-datastream-${DATASTREAM_ID}`).click()

const startButton = (page: Page) =>
  page.getByTestId(`edit-managed-${MANAGED_DATASTREAM_ID}`)

test.describe('starting a session', () => {
  test('a new session starts where the committed history ends', async ({
    page,
  }) => {
    const committedEnd = FIXTURE_OBS_START_MS + 60 * FIXTURE_OBS_SPACING_MS
    const committed: MockQcSession = {
      id: 'qcs-e2e-half',
      historyId: QC_HISTORY_ID,
      status: 'committed',
      description: 'First half',
      phenomenonTimeStart: new Date(FIXTURE_OBS_START_MS).toISOString(),
      phenomenonTimeEnd: new Date(committedEnd).toISOString(),
      sourceChecksum: QC_SOURCE_CHECKSUM,
      createdAt: new Date(FIXTURE_OBS_START_MS).toISOString(),
      committedAt: new Date(FIXTURE_OBS_START_MS).toISOString(),
      createdBy: QC_SESSION_AUTHOR,
      dependencyIds: [],
      operations: [],
    }
    await installMocks(page, {
      qcHistories: true,
      qcCommittedSession: false,
      qcSessionState: [committed],
    })
    await gotoHome(page)
    await openChooser(page)
    await startButton(page).click()

    const [fromDate, fromTime] = pickerText(new Date(committedEnd))
    const [toDate, toTime] = pickerText(new Date(FIXTURE_OBS_END_MS))
    const from = page.getByTestId('session-window-from').locator('input')
    const to = page.getByTestId('session-window-to').locator('input')
    await expect(from.nth(0)).toHaveValue(fromDate)
    await expect(from.nth(1)).toHaveValue(fromTime)
    await expect(to.nth(0)).toHaveValue(toDate)
    await expect(to.nth(1)).toHaveValue(toTime)
    await expect(
      page.getByTestId('session-window-preset-since')
    ).toHaveAttribute('aria-pressed', 'true')
    await expect(page.getByTestId('session-window-start')).toBeEnabled()
  })

  test('after a commit, the next session starts from the source row', async ({
    page,
  }) => {
    test.slow()
    const sessions: MockQcSession[] = []
    await installMocks(page, { qcHistories: true, qcSessionState: sessions })
    await setupEditView(page)
    await applyChangeValues(page)
    await page.getByTestId('exit-save-btn').click()
    await expect(page.getByText('Draft saved.')).toBeVisible()
    await page.getByTestId('exit-commit-btn').click()
    const dialog = page
      .locator('.v-overlay__content')
      .filter({ hasText: 'Commit session to datastream?' })
    await dialog.getByRole('button', { name: 'Commit', exact: true }).click()
    await expect(page.getByText('Session committed.')).toBeVisible({
      timeout: 30_000,
    })

    await goToSelect(page)
    await closeEditTarget(page)
    await openChooser(page)
    await expect(
      page.getByTestId(`session-blocked-${MANAGED_DATASTREAM_ID}`)
    ).toHaveCount(0)
    await startButton(page).click()
    await page.getByTestId('session-window-start').click()

    await expect
      .poll(() => sessions.filter((s) => s.status === 'in_progress').length)
      .toBe(1)
    expect(sessions.filter((s) => s.status === 'committed')).toHaveLength(2)
  })

  test('with a session in progress, the chooser says why none can start', async ({
    page,
  }) => {
    await installMocks(page, { qcHistories: true })
    await setupEditView(page)
    await goToSelect(page)
    await closeEditTarget(page)
    // The fresh session holds no edits, so leaving asks what to do with it.
    await page.getByTestId('leave-keep-btn').click()
    await openChooser(page)

    await expect(
      page.getByTestId(`session-blocked-${MANAGED_DATASTREAM_ID}`)
    ).toContainText('A session is in progress')
    await expect(startButton(page)).toHaveCount(0)
    await expect(page.locator('[data-testid^="continue-session-"]')).toBeVisible()
  })
})
