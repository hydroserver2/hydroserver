/**
 * The sessions timeline in the editor: each session row is a button the
 * keyboard can reach, and opening another session over unsaved edits asks
 * first.
 */

import { expect, test, type Page } from '@playwright/test'
import { installMocks } from './support/mocks'
import { COMMITTED_SESSION_ID } from './support/fixtures'
import { setupEditView } from './support/app'
import { applyChangeValues } from './support/ops'

test('opens a session from the keyboard', async ({ page }) => {
  await installMocks(page, { qcHistories: true })
  await setupEditView(page)

  const header = page.getByTestId(`session-header-${COMMITTED_SESSION_ID}`)
  await expect(header).toHaveRole('button')
  await header.focus()
  await page.keyboard.press('Enter')

  await expect(page.getByTestId('session-return-current')).toBeVisible()
})

test('asks before viewing another session over unsaved edits', async ({
  page,
}) => {
  await installMocks(page, { qcHistories: true })
  await setupEditView(page)
  await applyChangeValues(page)

  const header = page.getByTestId(`session-header-${COMMITTED_SESSION_ID}`)
  const confirm = page.getByTestId('view-session-confirm')
  await header.click()
  await expect(confirm).toBeVisible()
  await confirm.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirm).toBeHidden()
  await expect(page.getByTestId('session-return-current')).toBeHidden()

  await header.click()
  await page.getByTestId('confirm-view-session-btn').click()
  await expect(page.getByTestId('session-return-current')).toBeVisible()
})

// The timeline item has no box of its own; its body is the card.
const sessionCard = (page: Page) => page.locator('.v-timeline-item__body')

test('Close session sits in the current session card', async ({ page }) => {
  await installMocks(page, { qcHistories: true })
  await setupEditView(page)

  const close = page.getByTestId('exit-close-btn')
  await expect(close).toHaveText(/Close session/)
  const current = sessionCard(page).filter({ hasText: 'Editing' })
  await expect(current.getByTestId('exit-close-btn')).toBeVisible()
  const closeBox = (await close.boundingBox())!
  const cardBox = (await current.boundingBox())!
  expect(closeBox.x + closeBox.width).toBeLessThanOrEqual(
    cardBox.x + cardBox.width
  )
})

test('Save, Discard and Commit share one row', async ({ page }) => {
  await installMocks(page, { qcHistories: true })
  await setupEditView(page)

  const ys = await Promise.all(
    ['exit-save-btn', 'exit-discard-btn', 'exit-commit-btn'].map(async (id) => {
      const box = await page.getByTestId(id).boundingBox()
      return Math.round(box!.y)
    })
  )
  expect(new Set(ys).size).toBe(1)
})

test('viewing a committed session keeps the actions, disabled, with no New session', async ({
  page,
}) => {
  await installMocks(page, { qcHistories: true })
  await setupEditView(page)

  await page.getByTestId(`session-header-${COMMITTED_SESSION_ID}`).click()
  const viewed = page.getByTestId(`session-${COMMITTED_SESSION_ID}`)
  await expect(viewed.getByTestId('session-return-current')).toBeVisible()
  await expect(page.getByTestId('exit-new-session-btn')).toHaveCount(0)
  for (const id of ['exit-save-btn', 'exit-discard-btn', 'exit-commit-btn']) {
    await expect(page.getByTestId(id)).toBeDisabled()
  }
})
