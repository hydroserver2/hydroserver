/**
 * A record that spans the end of daylight saving shows MDT before it and MST
 * after it in the browser's zone. A fixed offset keeps one label and one
 * clock for the whole record.
 */

import { expect, test, type Page } from '@playwright/test'
import { installMocks } from './support/mocks'
import { gotoHome } from './support/app'
import {
  DATASTREAM_ID,
  FIXTURE_OBS_SPACING_MS,
  MANAGED_DATASTREAM_ID,
  buildObservations,
} from './support/fixtures'

test.use({ timezoneId: 'America/Denver' })

// Daylight saving ends at 2026-11-01 08:00 UTC; the record straddles it.
const START_MS = Date.parse('2026-10-31T20:00:00Z')
const observations = buildObservations(120, START_MS)
const END_MS = START_MS + 119 * FIXTURE_OBS_SPACING_MS
const extent = {
  phenomenonBeginTime: new Date(START_MS).toISOString(),
  phenomenonEndTime: new Date(END_MS).toISOString(),
}

/** HH:MM of `ms` on a clock `offsetHours` from UTC. */
const clock = (ms: number, offsetHours: number) =>
  new Date(ms + offsetHours * 3_600_000).toISOString().slice(11, 16)

async function openWindowStep(page: Page) {
  await page.getByTestId(`edit-datastream-${DATASTREAM_ID}`).click()
  await page.getByTestId(`edit-managed-${MANAGED_DATASTREAM_ID}`).click()
  await expect(page.getByTestId('session-window-start')).toBeVisible()
}

const timeField = (page: Page, which: 'from' | 'to') =>
  page.getByTestId(`session-window-${which}`).getByTestId('date-picker-time')

test('a fixed offset keeps one zone across the end of daylight saving', async ({
  page,
}) => {
  await installMocks(page, {
    qcHistories: true,
    qcCommittedSession: false,
    observations,
    catalogOverrides: {
      [DATASTREAM_ID]: extent,
      [MANAGED_DATASTREAM_ID]: extent,
    },
  })
  await gotoHome(page)

  // The browser's zone changes label and clock partway through the record.
  await openWindowStep(page)
  await expect(timeField(page, 'from')).toContainText('MDT')
  await expect(timeField(page, 'to')).toContainText('MST')
  await expect(timeField(page, 'from').locator('input')).toHaveValue(
    clock(START_MS, -6)
  )
  await page.getByTestId('session-window-cancel').click()

  await page.getByTestId('nav-rail-time-zone').click()
  await page.getByTestId('time-zone-mode').click()
  await page.getByRole('option', { name: 'Fixed UTC offset' }).click()
  await page.getByTestId('time-zone-offset').click()
  await page
    .getByRole('option', { name: 'UTC-07:00 (Mountain Standard Time)' })
    .click()
  await page.keyboard.press('Escape')

  await openWindowStep(page)
  for (const [which, ms] of [
    ['from', START_MS],
    ['to', END_MS],
  ] as const) {
    await expect(timeField(page, which)).toContainText('UTC-07:00')
    await expect(timeField(page, which).locator('input')).toHaveValue(
      clock(ms, -7)
    )
  }
})
