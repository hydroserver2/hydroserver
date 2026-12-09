/**
 * The filter bar above the datastreams table: the search box and the bar
 * share one query, and Plotted only narrows the table to what is plotted.
 */

import { expect, test } from '@playwright/test'
import { installMocks } from './support/mocks'
import { gotoHome, plotFirstDatastream } from './support/app'
import { DATASTREAM_ID } from './support/fixtures'

const search = (page: any) => page.getByPlaceholder('Search datastreams…')

test.describe('datastreams filter bar', () => {
  test.beforeEach(async ({ page }) => {
    await installMocks(page)
    await gotoHome(page)
  })

  test('a typed site filter shows on the Site badge', async ({ page }) => {
    await search(page).fill('site:STRM-E2E')
    await expect(page.getByTestId('filter-site-count')).toHaveText('1')
    await expect(page.getByTestId(`plot-checkbox-${DATASTREAM_ID}`)).toBeVisible()
  })

  test('a lowercase typed site ticks its option and stays as typed', async ({
    page,
  }) => {
    await search(page).fill('site:strm-e2e')
    await expect(page.getByTestId('filter-site-count')).toHaveText('1')
    await expect(page.getByTestId(`plot-checkbox-${DATASTREAM_ID}`)).toBeVisible()

    await page.getByTestId('filter-site').click()
    const option = page
      .locator('.hs-table-filter-menu__option')
      .filter({ hasText: 'STRM-E2E · Test Stream Site' })
    await expect(option).toHaveCount(1)
    await expect(option.locator('input[type="checkbox"]')).toBeChecked()
    await expect(search(page)).toHaveValue('site:strm-e2e')

    await option.locator('input[type="checkbox"]').click()
    await expect(search(page)).toHaveValue('')
  })

  test('ticking a site writes it into the search', async ({ page }) => {
    await page.getByTestId('filter-site').click()
    await page
      .locator('.hs-table-filter-menu__option')
      .filter({ hasText: 'STRM-E2E · Test Stream Site' })
      .click()
    await expect(search(page)).toHaveValue('site:STRM-E2E')
    await expect(page.getByTestId('filter-site-count')).toHaveText('1')
  })

  test('a site that matches nothing empties the table and stays typed', async ({
    page,
  }) => {
    await search(page).fill('site:NOPE')
    await expect(page.getByTestId('filter-site-count')).toHaveText('1')
    await expect(page.getByTestId(`plot-checkbox-${DATASTREAM_ID}`)).toHaveCount(0)
    await expect(search(page)).toHaveValue('site:NOPE')
  })

  test('Plotted only keeps just the plotted rows', async ({ page }) => {
    const rows = page.locator('[data-testid^="plot-checkbox-"]')
    await plotFirstDatastream(page)
    const all = await rows.count()
    expect(all).toBeGreaterThan(1)

    const toggle = page.getByTestId('plotted-only-toggle')
    await toggle.click()
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await expect(rows).toHaveCount(1)
    await expect(page.getByTestId(`plot-checkbox-${DATASTREAM_ID}`)).toBeVisible()

    await toggle.click()
    await expect(rows).toHaveCount(all)
  })
})
