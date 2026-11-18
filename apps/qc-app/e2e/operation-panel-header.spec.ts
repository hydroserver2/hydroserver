/**
 * The operation panel header truncates a long title or description instead
 * of pushing the close button out of the panel.
 */

import { expect, test } from '@playwright/test'
import { installMocks } from './support/mocks'
import { openOp, setupEditView } from './support/app'

test('a long description truncates and keeps the close button in view', async ({
  page,
}) => {
  await installMocks(page, { qcHistories: true })
  await setupEditView(page)
  await openOp(page, 'persistence')

  const panel = page.getByTestId('operation-panel-persistence')
  const description = panel.locator('.operation-panel__heading > span').nth(1)
  await description.evaluate((el) => {
    el.textContent = 'Flag runs of identical values '.repeat(40)
  })

  const truncated = await description.evaluate(
    (el) => el.scrollWidth > el.clientWidth
  )
  expect(truncated).toBe(true)

  const panelBox = (await panel.boundingBox())!
  const closeBox = (await panel.getByTestId('operation-close-btn').boundingBox())!
  expect(closeBox.x + closeBox.width).toBeLessThanOrEqual(
    panelBox.x + panelBox.width
  )
  await expect(panel.getByTestId('operation-close-btn')).toBeInViewport()
})
