import { expect, test, type Page } from '../support/test'

import { authenticateSession } from '../support/auth'
import { fixtures, users } from '../support/fixtures'
import {
  chooseAutocompleteOption,
  chooseOverlayOption,
  createWorkspaceFromManagePage,
  deleteWorkspaceFromManagePage,
  fillCombobox,
} from '../support/ui'

const datastreamEntriesByName = (page: Page, name: string) =>
  page.locator('[data-datastream-id]').filter({ hasText: name })

// Tags are added on the site page, one at a time, after the site exists.
async function addSiteTag(page: Page, key: string, value: string) {
  const editTags = page.getByTestId('edit-site-tags-button')
  // Edit tags appears once permissions load; skip it if already managing.
  await expect(
    editTags.or(page.getByTestId('done-site-tags-button'))
  ).toBeVisible()
  if (await editTags.isVisible()) await editTags.click()
  await page.getByTestId('add-site-tag-button').click()
  const form = page.getByTestId('site-tag-form')
  // Fill and click Save tag; Enter in a field would also submit the form.
  await form.getByRole('combobox', { name: 'Key' }).fill(key)
  await form.getByRole('combobox', { name: 'Value' }).fill(value)
  await form.getByRole('button', { name: 'Save tag' }).click()
  await expect(form).toHaveCount(0)
}

test.describe('sites and workspaces', () => {
  const apiBaseUrl = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:18000'
  const sitePhotoPng = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9sW1l7kAAAAASUVORK5CYII=',
    'base64'
  )

  test('owner can use the top-level workspace and monitoring-site links', async ({
    page,
  }) => {
    const workspaceName = `E2E Workspace ${Date.now()}`

    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto('/browse')
    await page
      .getByRole('link', { name: 'Workspaces', exact: true })
      .click()
    await expect(page).toHaveURL(/\/workspaces/)

    await createWorkspaceFromManagePage(page, workspaceName)
    await deleteWorkspaceFromManagePage(page, workspaceName)

    await page
      .getByRole('link', { name: 'Monitoring Sites', exact: true })
      .click()
    await expect(page).toHaveURL(/\/browse$/)
    await expect(
      page.getByRole('heading', { name: 'Monitoring sites', level: 1 })
    ).toBeVisible()
  })

  test('public site details render seeded datastreams', async ({ page }) => {
    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)

    await expect(
      page.getByRole('heading', { name: fixtures.monitoringSites.public.name })
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Site information' })
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Datastreams', exact: true })
    ).toBeVisible()
    await expect(page.getByText(fixtures.datastreams.public.name)).toBeVisible()
    await expect(
      page.getByRole('link', { name: 'Visualize', exact: true })
    ).toBeVisible()

    const cards = page.locator('[data-datastream-id]')
    await expect(cards).toHaveCount(2)
    await page
      .getByRole('combobox', { name: 'Search datastreams' })
      .fill(fixtures.metadata.publicAssignedUnit.name)
    await expect(cards).toHaveCount(1)
    await expect(cards.first()).toHaveAttribute(
      'data-datastream-id',
      fixtures.datastreams.public.id
    )
  })

  test('datastream search suggestions remain clickable while the table reloads', async ({
    page,
  }) => {
    const reload = Promise.withResolvers<void>()
    const units = Promise.withResolvers<void>()
    const unitNames = Array.from(
      { length: 18 },
      (_, index) => `Test unit ${String(index + 1).padStart(2, '0')}`
    )
    await page.route('**/collections/datastreams/items?*', async (route) => {
      if (new URL(route.request().url()).searchParams.get('q') === 'unit')
        await reload.promise
      await route.continue()
    })
    await page.route('**/collections/units/items?*', async (route) => {
      await units.promise
      const response = await route.fetch()
      const body = await response.json()
      const data = [
        ...body.data,
        ...unitNames.map((name) => ({ id: name, name })),
      ]
      await route.fulfill({
        response,
        json: {
          ...body,
          data,
          meta: {
            ...body.meta,
            numberMatched: data.length,
            numberReturned: data.length,
          },
        },
      })
    })

    try {
      await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)
      await expect(page.locator('[data-datastream-id]').first()).toBeVisible()
      const search = page.getByRole('combobox', { name: 'Search datastreams' })
      await search.fill('unit')
      await expect(
        page.getByRole('progressbar', { name: 'Loading more rows' })
      ).toBeAttached()

      const menu = page.getByRole('listbox')
      const distanceFromSearch = async () => {
        const [input, box] = await Promise.all([
          search.boundingBox(),
          menu.boundingBox(),
        ])
        if (!input || !box) return Infinity
        const verticalGap = Math.min(
          Math.abs(box.y - (input.y + input.height)),
          Math.abs(input.y - (box.y + box.height))
        )
        return Math.max(Math.abs(box.x - input.x), verticalGap)
      }
      await expect.poll(distanceFromSearch).toBeLessThan(8)
      const unitKey = menu.getByRole('option', { name: 'unit:', exact: true })
      await unitKey.click({ trial: true, timeout: 5000 })
      const emptyMenuVisible = await unitKey.evaluate(async (element) => {
        element.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true, cancelable: true })
        )
        // Unit values are still loading. Check the first frame after selection.
        await new Promise(requestAnimationFrame)
        const popover = document.querySelector('.hs-query-search-popover')
        return Boolean(popover?.getClientRects().length)
      })
      await expect(search).toHaveValue('unit:')
      expect(emptyMenuVisible).toBe(false)
      await expect(page.locator('.hs-query-search-popover')).toHaveCount(0)

      units.resolve()
      await expect(
        menu.getByRole('option', {
          name: fixtures.metadata.publicAssignedUnit.name,
        })
      ).toBeVisible()
      expect(
        await menu.evaluate((el) => el.scrollHeight > el.clientHeight)
      ).toBe(true)
      const lastUnit = menu.getByRole('option', { name: 'Test unit 18' })
      await lastUnit.scrollIntoViewIfNeeded()
      await expect.poll(distanceFromSearch).toBeLessThan(8)
      await lastUnit.click()
      await expect(search).toHaveValue('unit:"Test unit 18" ')
    } finally {
      reload.resolve()
      units.resolve()
    }
  })

  test('owner can delete a datastream using the copied confirmation prompt', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const name = 'Air Temperature - Daily Max, RAW'
    const id = fixtures.datastreams.public.id
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)

    const rows = page.locator('[data-datastream-id]')
    const row = page.locator(`[data-datastream-id="${id}"]`)
    await expect(rows.first()).not.toHaveAttribute('data-datastream-id', id)
    await row.locator('[data-testid^="datastream-actions-"]').click()
    await page.getByText('Edit datastream metadata', { exact: true }).click()
    await page.getByLabel('Datastream name').fill(name)
    await page.getByRole('button', { name: 'Update datastream' }).click()
    await expect(rows.first()).toHaveAttribute('data-datastream-id', id)
    await expect(row).toContainText(name)

    await row.locator('[data-testid^="datastream-actions-"]').click()
    await page.getByText('Delete datastream', { exact: true }).click()
    const dialog = page.getByRole('dialog')
    const confirmation = dialog.getByRole('textbox')
    await confirmation.fill(name)
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(
      dialog.getByText('Type Delete to confirm deletion.', { exact: true })
    ).toBeVisible()
    await expect(dialog).toBeVisible()
    await expect(row).toBeVisible()

    // Copy the word from the actual prompt, as a user would. Its original
    // surrounding whitespace made the confirmation look valid but fail.
    const word = dialog.locator('strong').filter({ hasText: /^Delete$/ })
    await word.click()
    await word.evaluate((element) => {
      const range = document.createRange()
      range.selectNodeContents(element)
      const selection = window.getSelection()!
      selection.removeAllRanges()
      selection.addRange(range)
    })
    await page.keyboard.press('ControlOrMeta+c')
    await confirmation.clear()
    await page.keyboard.press('ControlOrMeta+v')
    await expect(confirmation).toHaveValue('Delete')

    const deleted = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        response.url().includes(`/datastreams/items/${id}`)
    )
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click()
    expect((await deleted).ok()).toBeTruthy()
    await expect(row).toHaveCount(0)
    await expect(dialog).toBeHidden()
  })

  test('viewer can access a private-workspace site in read-only mode', async ({
    page,
  }) => {
    await authenticateSession(page, users.viewer.email, users.viewer.password)
    await page.goto(`/sites/${fixtures.monitoringSites.privateWorkspacePublic.id}`)

    await expect(
      page.getByRole('heading', {
        name: fixtures.monitoringSites.privateWorkspacePublic.name,
        exact: true,
      })
    ).toBeVisible()
    await expect(
      page.getByRole('heading', { name: 'Site information' })
    ).toBeVisible()
    await expect(page.getByTestId('edit-site-button')).toHaveCount(0)
    await expect(page.getByTestId('site-access-control-button')).toHaveCount(0)
    await expect(page.getByTestId('add-datastream-button')).toHaveCount(0)

    const { id, name } = fixtures.datastreams.privateWorkspacePublic
    const viewMetadata = page.getByTestId(`datastream-metadata-${id}`)
    await expect(viewMetadata).toHaveText('View all metadata')
    await viewMetadata.click()
    const details = page.getByTestId('datastream-details')
    await expect(details.getByRole('heading', { name })).toBeVisible()
    await expect(
      details.getByRole('button', { name: 'Edit', exact: true })
    ).toHaveCount(0)
  })

  test('Browse search, workspace, and metadata filters narrow the site list', async ({
    page,
  }) => {
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto('/browse')
    await chooseAutocompleteOption(
      page,
      'Workspaces',
      fixtures.workspaces.public.name
    )

    const publicMonitoringSiteRow = page.getByRole('button', {
      name: `${fixtures.monitoringSites.public.name} ${fixtures.monitoringSites.public.siteCode} ${fixtures.workspaces.public.name}`,
      exact: true,
    })
    const privateWorkspaceRow = page
      .locator(`[data-site-id="${fixtures.monitoringSites.privatePublic.id}"]`)
      .locator('.site-row-main')
    const mutableMonitoringSiteRow = page
      .locator(`[data-site-id="${fixtures.monitoringSites.mutablePublic.id}"]`)
      .locator('.site-row-main')

    const searchBox = page.getByRole('textbox', { name: 'Search sites' })
    await expect(searchBox).toBeVisible()

    await searchBox.fill(fixtures.monitoringSites.public.siteCode)
    await expect(publicMonitoringSiteRow).toBeVisible()
    await expect(privateWorkspaceRow).toHaveCount(0)
    await expect(mutableMonitoringSiteRow).toHaveCount(0)

    await searchBox.clear()
    await expect(publicMonitoringSiteRow).toBeVisible()
    await expect(privateWorkspaceRow).toBeVisible()
    await expect(mutableMonitoringSiteRow).toBeVisible()

    await chooseAutocompleteOption(page, 'Key', 'E2E')
    await chooseAutocompleteOption(page, 'Value', 'Mutable')

    await expect(mutableMonitoringSiteRow).toBeVisible()
    await expect(publicMonitoringSiteRow).toHaveCount(0)
    await expect(privateWorkspaceRow).toHaveCount(0)

    await page.getByRole('button', { name: 'Reset', exact: true }).click()
    await expect(publicMonitoringSiteRow).toBeVisible()
    await expect(privateWorkspaceRow).toBeVisible()
    await expect(mutableMonitoringSiteRow).toBeVisible()

    await publicMonitoringSiteRow.click()
    const sidebarSiteTypeIconPath = await publicMonitoringSiteRow
      .locator('.site-row-icon path')
      .getAttribute('d')
    const selectedSiteTypeIcon = page.getByTestId('selected-site-type-icon')
    await expect(selectedSiteTypeIcon).toBeVisible()
    await expect(selectedSiteTypeIcon.locator('path')).toHaveAttribute(
      'd',
      sidebarSiteTypeIconPath ?? ''
    )

    await page.getByRole('button', { name: 'Workspace', exact: true }).click()
    const markerLegend = page.getByTestId('map-marker-legend')
    await expect(markerLegend).toContainText(fixtures.workspaces.public.name)
    await expect(markerLegend).toContainText(fixtures.workspaces.private.name)

    await page.getByRole('button', { name: 'Site type', exact: true }).click()
    await expect(markerLegend).toContainText('Public')
    await expect(markerLegend).toContainText('Private')

    await page.getByRole('button', { name: 'Metadata', exact: true }).click()
    await chooseAutocompleteOption(page, 'Metadata tag', 'E2E')
    await expect(markerLegend).toContainText('Mutable')

    await page.getByRole('button', { name: 'Metadata', exact: true }).click()
    await expect(markerLegend).toHaveCount(0)
  })

  test('Browse only offers the My sites filter to authenticated users', async ({
    page,
  }) => {
    await page.goto('/browse')
    await expect(page.getByTestId('my-sites-filter')).toHaveCount(0)

    await authenticateSession(
      page,
      users.unaffiliated.email,
      users.unaffiliated.password
    )
    await page.goto('/browse')

    const mySitesFilter = page.getByTestId('my-sites-filter')
    const publicMonitoringSiteRow = page.getByRole('button', {
      name: `${fixtures.monitoringSites.public.name} ${fixtures.monitoringSites.public.siteCode} ${fixtures.workspaces.public.name}`,
      exact: true,
    })

    await expect(mySitesFilter).toBeVisible()
    await expect(mySitesFilter).toHaveAttribute('aria-pressed', 'false')
    await expect(publicMonitoringSiteRow).toBeVisible()

    await mySitesFilter.click()
    await expect(mySitesFilter).toHaveAttribute('aria-pressed', 'true')
    await expect(page).toHaveURL(/mySites=1/)
    await expect(page.getByText('0 sites', { exact: true })).toBeVisible()
    await expect(publicMonitoringSiteRow).toHaveCount(0)

    await mySitesFilter.click()
    await expect(mySitesFilter).toHaveAttribute('aria-pressed', 'false')
    await expect(page).not.toHaveURL(/mySites=/)
    await expect(publicMonitoringSiteRow).toBeVisible()
  })

  test('Browse provides filter visibility and owner site CRUD controls', async ({
    page,
  }) => {
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto('/browse')

    await expect(
      page.getByRole('button', { name: 'Create site', exact: true })
    ).toBeVisible()

    const siteRow = page.locator(
      `[data-site-id="${fixtures.monitoringSites.public.id}"]`
    )
    const siteRowActions = siteRow.locator('.site-row-actions')
    await expect(siteRow).toBeVisible()
    await expect(siteRowActions).toHaveCSS('opacity', '0')

    await siteRow.hover()
    await expect(siteRowActions).toHaveCSS('opacity', '1')
    await expect(
      siteRow.getByRole('button', {
        name: `Edit ${fixtures.monitoringSites.public.name}`,
      })
    ).toBeVisible()
    await expect(
      siteRow.getByRole('button', {
        name: `Delete ${fixtures.monitoringSites.public.name}`,
      })
    ).toBeVisible()

    await siteRow.locator('.site-row-main').click()
    await page.getByRole('heading', { name: 'Monitoring sites' }).hover()
    await expect(siteRow).toHaveClass(/selected/)
    await expect(siteRowActions).toHaveCSS('opacity', '1')

    await page.getByRole('button', { name: 'Hide filters' }).click()
    await expect(
      page.getByRole('textbox', { name: 'Search sites' })
    ).toBeHidden()
    await expect(siteRow).toBeVisible()
    await page.getByRole('button', { name: 'Show filters' }).click()
    await expect(
      page.getByRole('textbox', { name: 'Search sites' })
    ).toBeVisible()

    await siteRow
      .getByRole('button', { name: `Edit ${fixtures.monitoringSites.public.name}` })
      .click()
    const editDialog = page.getByRole('dialog')
    await expect(
      editDialog.getByText('Edit site', { exact: true })
    ).toBeVisible()
    await editDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(editDialog).toBeHidden()

    await siteRow
      .getByRole('button', { name: `Delete ${fixtures.monitoringSites.public.name}` })
      .click()
    const deleteDialog = page.getByRole('dialog')
    await expect(
      deleteDialog.getByText('Confirm deletion', { exact: true })
    ).toBeVisible()
    await expect(
      deleteDialog.locator('.v-toolbar.bg-red-darken-4')
    ).toBeVisible()
    await deleteDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(deleteDialog).toBeHidden()
  })

  test('Browse hides site mutation controls from read-only collaborators', async ({
    page,
  }) => {
    await authenticateSession(page, users.viewer.email, users.viewer.password)
    await page.goto('/browse')

    const siteRow = page.locator(
      `[data-site-id="${fixtures.monitoringSites.privateWorkspacePublic.id}"]`
    )
    await expect(siteRow).toBeVisible()
    await expect(
      siteRow.getByRole('button', {
        name: `Edit ${fixtures.monitoringSites.privateWorkspacePublic.name}`,
      })
    ).toHaveCount(0)
    await expect(
      siteRow.getByRole('button', {
        name: `Delete ${fixtures.monitoringSites.privateWorkspacePublic.name}`,
      })
    ).toHaveCount(0)
  })

  test('Browse shows site mutation controls to editors with MonitoringSite permissions', async ({
    page,
  }) => {
    await authenticateSession(page, users.editor.email, users.editor.password)
    await page.goto('/browse')

    const siteRow = page.locator(
      `[data-site-id="${fixtures.monitoringSites.privateWorkspacePublic.id}"]`
    )
    await expect(siteRow).toBeVisible()
    await siteRow.hover()
    await expect(
      siteRow.getByRole('button', {
        name: `Edit ${fixtures.monitoringSites.privateWorkspacePublic.name}`,
      })
    ).toBeVisible()
    await expect(
      siteRow.getByRole('button', {
        name: `Delete ${fixtures.monitoringSites.privateWorkspacePublic.name}`,
      })
    ).toBeVisible()
  })

  test('Browse metadata controls stay on one line with multiple values', async ({
    page,
  }) => {
    await page.route('**/api/ogc/collections/monitoring-sites/site-summaries*', async (route) => {
      const response = await route.fetch()
      const summaries = (await response.json()) as Array<{
        tags: Record<string, string>
      }>
      if (summaries[0]) summaries[0].tags['E2E'] = 'Additional value'
      await route.fulfill({ response, json: summaries })
    })

    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(
      '/browse?tagKey=E2E&tagValues=Mutable&tagValues=Additional%20value'
    )

    const metadataControls = page.locator(
      '.metadata-filter-row .metadata-filter'
    )
    await expect(metadataControls).toHaveCount(2)
    await expect(metadataControls.nth(1).getByText('+1')).toBeVisible()

    const controlHeights = await metadataControls.evaluateAll((controls) =>
      controls.map((control) => control.getBoundingClientRect().height)
    )
    expect(controlHeights).toEqual([40, 40])

    await expect(metadataControls.nth(1).locator('.v-field__input')).toHaveCSS(
      'flex-wrap',
      'nowrap'
    )
  })

  test('Browse preserves space for site selections on a compact screen', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 500, height: 640 })
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto('/browse')

    const siteList = page.locator('.site-list')
    await expect(siteList).toBeVisible()
    const siteListBox = await siteList.boundingBox()
    expect(siteListBox?.height ?? 0).toBeGreaterThanOrEqual(120)

    const siteTypeChips = page.locator('.chip-grid')
    await expect(siteTypeChips).toBeVisible()
    const siteTypeChipsBox = await siteTypeChips.boundingBox()
    expect(siteTypeChipsBox?.height ?? 0).toBeLessThanOrEqual(102)

    const chipGridOverflow = await siteTypeChips.evaluate(
      (element) => getComputedStyle(element).overflowY
    )
    expect(chipGridOverflow).toBe('auto')

    const chipGridDimensions = await siteTypeChips.evaluate((element) => ({
      clientHeight: element.clientHeight,
      scrollHeight: element.scrollHeight,
    }))
    expect(chipGridDimensions.scrollHeight).toBeLessThanOrEqual(
      chipGridDimensions.clientHeight
    )

    await expect(
      page.getByRole('button', {
        name: `${fixtures.monitoringSites.public.name} ${fixtures.monitoringSites.public.siteCode} ${fixtures.workspaces.public.name}`,
        exact: true,
      })
    ).toBeVisible()
  })

  test('owner can create, edit, and delete a site from Browse', async ({
    page,
  }) => {
    const stamp = Date.now()
    const siteCode = `E2E-REG-${stamp}`
    const siteName = `E2E Registered Site ${stamp}`
    const updatedSiteName = `${siteName} Updated`

    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto('/browse')
    await page.getByTestId('register-site-button').click()
    await page.getByTestId('registration-workspace-select').click()
    await chooseOverlayOption(page, fixtures.workspaces.public.name)
    const siteFormDialog = page.getByRole('dialog')

    await page.getByLabel('Site code').fill(siteCode)
    await page.getByLabel('Site name').fill(siteName)
    await page
      .getByLabel('Site description')
      .fill('Temporary site created by the Playwright release coverage suite.')
    await fillCombobox(page, 'Select site type', 'Lake')
    await page.getByLabel('Latitude').fill('41.7501')
    await page.getByLabel('Longitude').fill('-111.8102')
    await page.getByLabel('Elevation (m)').fill('1380')
    await expect(
      siteFormDialog.getByRole('combobox', { name: 'Key' })
    ).toHaveCount(0)
    await page.getByRole('button', { name: 'Save' }).click()

    const siteRow = page.locator('.site-row').filter({ hasText: siteName })
    await expect(siteRow).toBeVisible()
    await siteRow.locator('.site-row-main').click()
    await page.getByRole('link', { name: 'View details' }).click()

    await expect(
      page.getByRole('heading', { name: siteName, exact: true })
    ).toBeVisible()
    await expect(page.getByText(siteCode, { exact: true })).toBeVisible()
    await addSiteTag(page, 'E2E', 'Registration')
    await expect(page.getByTestId('site-tag-E2E')).toContainText('Registration')

    await page.goto('/browse')
    const createdSiteRow = page
      .locator('.site-row')
      .filter({ hasText: siteName })
    await createdSiteRow.hover()
    await createdSiteRow
      .getByRole('button', { name: `Edit ${siteName}` })
      .click()
    await page.getByLabel('Site name').fill(updatedSiteName)
    await page.getByRole('button', { name: 'Save' }).click()

    const updatedSiteRow = page
      .locator('.site-row')
      .filter({ hasText: updatedSiteName })
    await expect(updatedSiteRow).toBeVisible()
    await updatedSiteRow.hover()
    await updatedSiteRow
      .getByRole('button', { name: `Delete ${updatedSiteName}` })
      .click()
    await page.getByLabel('Site name').fill(updatedSiteName)
    await page
      .getByRole('button', { name: 'Delete', exact: true })
      .last()
      .click()
    await expect(updatedSiteRow).toHaveCount(0)
  })

  test('canceling or dismissing site edits discards unsaved changes', async ({
    page,
  }) => {
    const stamp = Date.now()
    const unsavedProvince = `Unsaved Province ${stamp}`
    const unsavedCounty = `Unsaved County ${stamp}`

    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(`/sites/${fixtures.monitoringSites.mutablePublic.id}`)

    await page.getByTestId('edit-site-button').click()
    await page.getByLabel('State/province/region').fill(unsavedProvince)
    await page.getByRole('button', { name: 'Cancel' }).click()

    await expect(page.getByText(unsavedProvince, { exact: true })).toHaveCount(0)

    await page.getByTestId('edit-site-button').click()
    await expect(page.getByLabel('State/province/region')).not.toHaveValue(
      unsavedProvince
    )
    await page.getByRole('button', { name: 'Cancel' }).click()

    await page.getByTestId('edit-site-button').click()
    await page.getByLabel('County/district').fill(unsavedCounty)
    await page.keyboard.press('Escape')

    await expect(page.getByText(unsavedCounty, { exact: true })).toHaveCount(0)

    await page.getByTestId('edit-site-button').click()
    await expect(page.getByLabel('County/district')).not.toHaveValue(
      unsavedCounty
    )
    await page.getByRole('button', { name: 'Cancel' }).click()
  })

  test('owner can edit, toggle privacy for, and delete a site with datastream CRUD', async ({
    page,
    browser,
  }) => {
    const stamp = Date.now()
    const renamedSiteName = `Workspace Site ${stamp}`
    const datastreamName = `E2E Datastream ${stamp}`
    const renamedDatastreamName = `${datastreamName} Updated`

    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    await addSiteTag(page, 'E2E-Workspace', 'Central')

    const anonymousContext = await browser.newContext()
    const anonymousPage = await anonymousContext.newPage()
    await anonymousPage.goto(`/sites/${fixtures.monitoringSites.mutablePublic.id}`)
    await expect(
      anonymousPage.getByRole('heading', {
        name: fixtures.monitoringSites.mutablePublic.name,
        exact: true,
      })
    ).toBeVisible()
    await anonymousContext.close()

    await page.goto(`/sites/${fixtures.monitoringSites.mutablePublic.id}`)

    await expect(
      page.getByRole('heading', {
        name: fixtures.monitoringSites.mutablePublic.name,
        exact: true,
      })
    ).toBeVisible()

    await page.getByTestId('edit-site-button').click()
    await page.getByLabel('Site name').fill(renamedSiteName)
    // A refused save keeps the form open with the server's reason.
    const siteUrl = new RegExp(
      `/monitoring-sites/items/${fixtures.monitoringSites.mutablePublic.id}$`
    )
    await page.route(siteUrl, (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ detail: 'Site code is already in use.' }),
          })
        : route.fallback()
    )
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(
      page.getByRole('alert').filter({ hasText: 'Site code is already in use.' })
    ).toBeVisible()
    await expect(page.getByLabel('Site name')).toHaveValue(renamedSiteName)
    await page.unroute(siteUrl)
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(
      page.getByRole('heading', { name: renamedSiteName, exact: true })
    ).toBeVisible()
    
    await addSiteTag(page, 'E2E-Live', 'Reactive')
    await expect(page.getByTestId('site-tag-E2E-Live')).toContainText('Reactive')

    // Choose a key already used on another site in the workspace.
    const suggestionsResponse = page.waitForResponse((response) => {
      const url = new URL(response.url())
      return (
        url.pathname === '/api/ogc/collections/monitoring-sites/tags/keys' &&
        url.searchParams.get('workspaceId') === fixtures.workspaces.public.id
      )
    })
    await page.getByRole('button', { name: 'Edit tag E2E-Live' }).click()
    await suggestionsResponse
    const originalTag = page.getByTestId('site-tag-E2E-Live')
    const editTagForm = originalTag.getByTestId('site-tag-form')
    const keyField = editTagForm.getByRole('combobox', { name: 'Key' })
    await keyField.click()
    await keyField.press('ArrowDown')
    const workspaceKey = page.getByRole('option', {
      name: 'E2E-Workspace',
      exact: true,
    })
    await expect(workspaceKey).toBeVisible()
    await workspaceKey.click()
    await editTagForm.getByRole('combobox', { name: 'Value' }).fill('Edited')
    await editTagForm.getByRole('button', { name: 'Save tag' }).click()
    const renamedTag = page.getByTestId('site-tag-E2E-Workspace')
    await expect(renamedTag).toContainText('Edited')
    await expect(originalTag).toHaveCount(0)
    await page.getByTestId('done-site-tags-button').click()

    // Saving the site form afterwards must preserve the renamed tag.
    await page.getByTestId('edit-site-button').click()
    await page.getByRole('button', { name: 'Save' }).click()
    await expect(renamedTag).toContainText('Edited')
    await expect(originalTag).toHaveCount(0)

    await page.getByTestId('site-access-control-button').click()
    await page.getByTestId('site-privacy-checkbox').click()
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByTestId('site-privacy-chip')).toHaveText('Private')

    await page.getByTestId('site-access-control-button').click()
    await page.getByTestId('site-privacy-checkbox').click()
    await page.getByRole('button', { name: 'Close' }).click()
    await expect(page.getByTestId('site-privacy-chip')).toHaveText('Public')

    await page.getByTestId('site-tab-datastreams').click()
    await page.getByTestId('add-datastream-button').click()
    await chooseAutocompleteOption(
      page,
      'Select method',
      fixtures.metadata.publicAssignedMethod.name
    )
    await chooseAutocompleteOption(
      page,
      'Select observed property',
      fixtures.metadata.publicAssignedObservedProperty.name
    )
    await chooseAutocompleteOption(
      page,
      'Select unit',
      fixtures.metadata.publicAssignedUnit.name
    )
    await chooseAutocompleteOption(
      page,
      'Select processing level',
      fixtures.metadata.publicAssignedProcessingLevel.name
    )
    await page.getByLabel('Time aggregation interval').fill('1')
    await page.locator('button').filter({ hasText: 'hours' }).first().click()
    await fillCombobox(page, 'Medium', 'Surface Water')
    await fillCombobox(page, 'Aggregation statistic', 'Continuous')
    await page.getByLabel('No data value').fill('-9999')

    await page.getByLabel('Datastream name').fill(datastreamName)
    await page
      .getByLabel('Datastream description')
      .fill('Temporary datastream created by the Playwright CRUD suite.')
    await page.getByRole('button', { name: 'Create datastream' }).click()

    const datastreamRow = datastreamEntriesByName(page, datastreamName).first()
    await expect(datastreamRow).toBeVisible()
    await expect(
      datastreamRow.getByRole('button', {
        name: 'Make datastream private',
        exact: true,
      })
    ).toBeVisible()
    await expect(
      datastreamRow.getByRole('button', {
        name: 'Restrict data download',
        exact: true,
      })
    ).toBeVisible()
    const datastreamId = await datastreamRow.getAttribute('data-datastream-id')
    const createdDatastream = await page.request.get(
      `${apiBaseUrl}/api/ogc/collections/datastreams/items/${datastreamId}`
    )
    expect(createdDatastream.ok()).toBeTruthy()
    expect((await createdDatastream.json()).data).toMatchObject({
      isPrivate: false,
      isRestricted: false,
    })

    await datastreamRow.locator('[data-testid^="datastream-actions-"]').click()
    await page.getByText('Edit datastream metadata').click()
    await page.getByLabel('Datastream name').fill(renamedDatastreamName)
    await page.getByRole('button', { name: 'Update datastream' }).click()

    const renamedDatastreamRow = datastreamEntriesByName(
      page,
      renamedDatastreamName
    ).first()
    await expect(renamedDatastreamRow).toBeVisible()

    await renamedDatastreamRow
      .locator('[data-testid^="datastream-actions-"]')
      .click()
    await page.getByText('Delete datastream').click()
    await page.locator('input').last().fill('Delete')
    await page.getByRole('button', { name: 'Confirm' }).click()
    await expect(
      datastreamEntriesByName(page, renamedDatastreamName)
    ).toHaveCount(0)

    await page.getByTestId('delete-site-button').click()
    await page.getByLabel('Site name').fill(renamedSiteName)
    await page
      .getByRole('button', { name: 'Delete', exact: true })
      .last()
      .click()

    await expect(page).toHaveURL(/\/browse$/)
  })

  test('datastream form metadata lists stay filled while scrolling', async ({
    page,
  }) => {
    // Long enough that the menus only render the rows near the visible ones.
    const collections = ['methods', 'observed-properties', 'units', 'processing-levels']
    for (const collection of collections) {
      await page.route(`**/collections/${collection}/items?*`, async (route) => {
        const url = new URL(route.request().url())
        const offset = Number(url.searchParams.get('offset') ?? 0)
        url.searchParams.set('offset', '0')
        const response = await route.fetch({ url: url.toString() })
        const body = await response.json()
        if (!body.data?.length) return route.fulfill({ response })
        const data = Array.from({ length: 150 }, (_, index) => ({
          ...body.data[0],
          id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
          name: `Item ${String(index).padStart(3, '0')}`,
        }))
        await route.fulfill({
          response,
          json: {
            ...body,
            data: data.slice(offset),
            meta: { ...body.meta, numberMatched: data.length },
          },
        })
      })
    }
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    await page.getByTestId('add-datastream-button').click()

    for (const label of [
      'Select method',
      'Select observed property',
      'Select unit',
      'Select processing level',
    ]) {
      const field = page.getByRole('combobox', { name: label })
      await field.click()
      const list = page.getByRole('listbox')
      const rows = list.getByRole('option')
      await expect(rows.first()).toContainText('Item 000')
      for (const fraction of [0, 0.3, 0.6, 1, 0.5, 0]) {
        await list.evaluate((element, fraction) => {
          element.scrollTop = element.scrollHeight * fraction
        }, fraction)
        // Rows cover the whole list, allowing for its own 8px padding.
        await expect
          .poll(() =>
            list.evaluate((element) => {
              const box = element.getBoundingClientRect()
              const rows = [...element.querySelectorAll('[role="option"]')]
                .map((row) => row.getBoundingClientRect())
                .filter(({ bottom, top }) => bottom > box.top && top < box.bottom)
              return (
                rows.length > 0 &&
                rows[0].top - box.top <= 9 &&
                box.bottom - rows[rows.length - 1].bottom <= 9
              )
            })
          )
          .toBe(true)
        // And the scroll bar matches the real height of all the rows.
        await expect
          .poll(() =>
            list.evaluate((element) => {
              const row = element.querySelector<HTMLElement>('[role="option"]')!
              return Math.abs(element.scrollHeight - row.offsetHeight * 150)
            })
          )
          .toBeLessThan(40)
      }

      // Filtering, choosing, and reopening land on the chosen row.
      await field.fill('Item 120')
      await rows.filter({ hasText: 'Item 120' }).click()
      await expect(list).toBeHidden()
      await field.click()
      await expect(rows.filter({ hasText: 'Item 120' })).toBeInViewport()
      await page.keyboard.press('Tab')
      await expect(list).toBeHidden()
    }
    await page.getByRole('combobox', { name: 'Select unit' }).click()
    const unit = page.getByRole('option').filter({ hasText: 'Item 121' })
    await unit.hover()
    await expect(
      page.locator('.metadata-info-card').filter({ hasText: 'Item 121' })
    ).toBeVisible()
  })

  test('owners manage linked resources and visitors can open links and download photos', async ({
    page,
    request,
    browser,
  }) => {
    const typeName = `Documentation ${fixtures.monitoringSites.mutablePublic.id}`
    const vocabularyUrl = `${apiBaseUrl}/api/ogc/collections/linked-resource-types/items`
    const adminCredentials = Buffer.from(
      `${users.admin.email}:${users.admin.password}`
    ).toString('base64')
    const headers = { Authorization: `Basic ${adminCredentials}` }
    const createType = await request.post(vocabularyUrl, {
      headers,
      data: { name: typeName },
    })
    expect(createType.ok(), await createType.text()).toBeTruthy()
    const { id: typeId } = await createType.json()

    try {
      const sitePath = `/sites/${fixtures.monitoringSites.mutablePublic.id}`
      await authenticateSession(page, users.owner.email, users.owner.password)
      await page.goto(sitePath)
      const resourcesTab = page.getByRole('tab', { name: 'Linked resources' })
      await resourcesTab.click()
      await expect(page).toHaveURL(/[?&]tab=linked-resources/)
      await expect(page.getByText('No linked resources yet')).toBeVisible()

      const addResource = page.getByRole('button', { name: 'Add resource' })
      const dialog = page.getByRole('dialog')
      await addResource.click()
      await expect(dialog).toHaveAccessibleName('Add linked resource')
      await dialog.getByLabel('Name', { exact: true }).fill('Site notes')
      const resourceType = dialog.getByRole('combobox', {
        name: 'Resource type',
      })
      await expect(resourceType).toHaveValue('Photo')
      await dialog
        .locator('.v-field')
        .filter({ has: page.getByRole('combobox', { name: 'Resource type' }) })
        .click()
      await chooseOverlayOption(page, typeName)
      await dialog.getByLabel('Description').fill('Field notes from the visit')
      await dialog.getByLabel('External URL').fill('example.com/site')
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(
        dialog.getByText('Enter a valid URL starting with http:// or https://.')
      ).toBeVisible()
      await dialog.getByLabel('External URL').fill('https://example.com/site')
      await dialog.getByRole('button', { name: 'Save' }).click()

      const externalLink = page.getByRole('link', { name: 'Site notes' })
      await expect(externalLink).toHaveAttribute(
        'href',
        'https://example.com/site'
      )
      await expect(externalLink).toHaveAttribute('target', '_blank')
      await expect(page.getByText('Field notes from the visit')).toHaveCount(0)
      await page
        .getByRole('region', { name: 'Linked resources', exact: true })
        .getByRole('button', { name: 'Display more' })
        .click()
      await expect(page.getByText('Field notes from the visit')).toBeVisible()

      await page.getByRole('button', { name: 'Edit Site notes' }).click()
      await dialog.getByLabel('Description').clear()
      await dialog
        .getByLabel('External URL')
        .fill('https://example.com/updated')
      await dialog.getByRole('button', { name: 'Update' }).click()
      await expect(externalLink).toHaveAttribute(
        'href',
        'https://example.com/updated'
      )
      await expect(page.getByText('Field notes from the visit')).toHaveCount(0)

      const desktopViewport = page.viewportSize()!
      await page.setViewportSize({ width: 390, height: 450 })
      await addResource.click()
      await expect(dialog.getByRole('button', { name: 'Save' })).toBeInViewport(
        {
          ratio: 1,
        }
      )
      await dialog.getByLabel('Name', { exact: true }).fill('Site notes')
      await dialog
        .getByRole('combobox', { name: 'Resource type' })
        .press('Enter')
      await chooseOverlayOption(page, typeName)
      await dialog
        .getByLabel('External URL')
        .fill('https://example.com/duplicate')
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(
        dialog.getByText(
          'A linked resource with this name already exists on the site.'
        )
      ).toBeVisible()
      await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue(
        'Site notes'
      )
      await dialog.getByRole('button', { name: 'Cancel' }).click()
      await expect(addResource).toBeFocused()
      await page.setViewportSize(desktopViewport)

      await addResource.click()
      await dialog.getByLabel('Name', { exact: true }).fill('Site photo')
      await dialog
        .getByRole('combobox', { name: 'Resource type' })
        .press('Enter')
      await chooseOverlayOption(page, 'Photo')
      await dialog
        .getByRole('combobox', { name: 'Source', exact: true })
        .press('Enter')
      await chooseOverlayOption(page, 'Upload a file')
      const browse = dialog.getByRole('button', { name: 'Browse files' })
      await expect(browse).toHaveAccessibleDescription(
        'Supported file types: JPEG (.jpg, .jpeg) and PNG (.png).'
      )
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(
        dialog.getByText('Choose a file.', { exact: true })
      ).toBeVisible()
      await expect(browse).toBeFocused()

      await dialog.locator('input[type="file"]').setInputFiles({
        name: 'site-photo.heic',
        mimeType: 'image/heic',
        buffer: Buffer.from('unsupported format'),
      })
      await expect(dialog.getByText('Choose a supported file type')).toBeVisible()

      const uploadUrl = `**/collections/monitoring-sites/items/${fixtures.monitoringSites.mutablePublic.id}/linked-resources`
      await page.route(uploadUrl, (route) =>
        route.request().method() === 'POST'
          ? route.fulfill({
              status: 413,
              contentType: 'text/html',
              body: '<h1>413 Request Entity Too Large</h1>',
            })
          : route.fallback()
      )
      await dialog.locator('input[type="file"]').setInputFiles({
        name: 'oversized-photo.png',
        mimeType: 'image/png',
        buffer: Buffer.alloc(2_000_000),
      })
      await expect(dialog.getByText('oversized-photo.png')).toBeVisible()
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(dialog.getByText('The photo is too large.')).toBeVisible()
      await expect(dialog.getByLabel('Name', { exact: true })).toHaveValue(
        'Site photo'
      )
      await page.unroute(uploadUrl)

      const [chooser] = await Promise.all([
        page.waitForEvent('filechooser'),
        browse.press('Enter'),
      ])
      await chooser.setFiles({
        name: 'site-photo.png',
        mimeType: 'image/png',
        buffer: sitePhotoPng,
      })
      await dialog.getByRole('button', { name: 'Save' }).click()

      await expect(resourcesTab).toContainText('2')
      await expect(
        page.getByTestId('site-photo-carousel-view-all')
      ).toBeVisible()
      await page.getByRole('button', { name: 'Edit Site photo' }).click()
      await expect(
        dialog.getByText('Current file: site-photo.png')
      ).toBeVisible()
      await expect(
        dialog.getByRole('combobox', { name: 'Source', exact: true })
      ).toHaveCount(0)
      await dialog.locator('input[type="file"]').setInputFiles({
        name: 'site-photo-replacement.png',
        mimeType: 'image/png',
        buffer: sitePhotoPng,
      })
      await dialog.getByRole('button', { name: 'Update' }).click()
      await expect(dialog).toBeHidden()
      await page.getByRole('button', { name: 'Preview Site photo' }).click()
      await expect(dialog.getByText('Site photo')).toBeVisible()
      await dialog.getByRole('button', { name: 'Close' }).click()

      const visitorContext = await browser.newContext()
      try {
        const visitor = await visitorContext.newPage()
        await visitor.goto(`${sitePath}?tab=photos`)
        await expect(
          visitor.getByRole('link', { name: 'Site notes' })
        ).toBeVisible()
        await expect(
          visitor.getByRole('button', { name: 'Add resource' })
        ).toHaveCount(0)
        await expect(
          visitor.getByRole('button', { name: 'Edit Site notes' })
        ).toHaveCount(0)
        await expect(
          visitor.getByRole('button', { name: 'Delete Site notes' })
        ).toHaveCount(0)
        const download = visitor.waitForEvent('download', { timeout: 10_000 })
        await visitor
          .getByRole('button', { name: 'Download Site photo' })
          .click()
        expect((await download).suggestedFilename()).toBe(
          'site-photo-replacement.png'
        )
      } finally {
        await visitorContext.close()
      }

      for (const name of ['Site photo', 'Site notes']) {
        await page.getByRole('button', { name: `Delete ${name}` }).click()
        await dialog
          .getByRole('button', { name: 'Delete', exact: true })
          .click()
        await expect(dialog).toBeHidden()
      }
      await expect(page.getByText('No linked resources yet')).toBeVisible()
    } finally {
      const response = await request.delete(`${vocabularyUrl}/${typeId}`, {
        headers,
      })
      expect(response.ok(), await response.text()).toBeTruthy()
    }
  })

  test('site resource search, filters, sorting, and paging use bounded requests', async ({
    page,
    request,
  }) => {
    const siteId = fixtures.monitoringSites.mutablePublic.id
    const collection = `${apiBaseUrl}/api/ogc/collections/monitoring-sites/items/${siteId}/linked-resources`
    const credentials = Buffer.from(
      `${users.owner.email}:${users.owner.password}`
    ).toString('base64')
    const headers = { Authorization: `Basic ${credentials}` }
    for (let i = 1; i <= 24; i++) {
      const name = `Resource ${String(i).padStart(2, '0')}`
      const response = await request.post(collection, {
        headers,
        multipart: {
          name,
          type: i === 24 ? 'Photo' : 'Report',
          description: i === 24 ? 'Field calibration notes' : '',
          link: 'https://example.com/field',
        },
      })
      expect(response.ok(), await response.text()).toBeTruthy()
    }

    await page.goto(`/sites/${siteId}`)
    const viewPhotos = page.getByRole('button', { name: 'View all 1' })
    await viewPhotos.click()
    const resources = page.getByRole('region', {
      name: 'Linked resources',
      exact: true,
    })
    await expect(
      page.getByRole('heading', { name: 'Linked resources' })
    ).toBeVisible()
    await expect(
      resources.getByText('1 available', { exact: true })
    ).toBeVisible()
    const search = resources.getByRole('combobox', {
      name: 'Search linked resources',
    })
    await expect(search).toHaveValue('type:Photo')
    const results = page.getByRole('table', { name: 'Linked resource results' })
    await expect(results.getByRole('link')).toHaveText(['Resource 24'])
    const typeFilter = page.getByRole('button', { name: 'Filter by type' })
    const photoOption = page.getByRole('checkbox', { name: 'Type: Photo' })
    await typeFilter.click()
    await expect(photoOption).toBeChecked()
    await photoOption.click()
    await page.keyboard.press('Escape')

    await expect(search).toHaveValue('')
    await expect(resources.getByText('24 available')).toBeVisible()
    await expect(results.getByRole('link')).toHaveCount(20)
    await expect(page.getByRole('link', { name: 'Resource 24' })).toHaveCount(0)
    await page
      .getByRole('button', { name: 'Load more' })
      .scrollIntoViewIfNeeded()
    await expect(results.getByRole('link')).toHaveCount(24)
    await expect(resources.getByText('24 available')).toBeVisible()
    await expect(resources.getByText(/^Showing \d+ of \d+/)).toHaveCount(0)

    await search.fill('CALIBRATION')
    await expect(
      resources.getByText('1 available', { exact: true })
    ).toBeVisible()
    await expect(page.getByRole('link', { name: 'Resource 24' })).toBeVisible()
    const clearSearch = resources.getByRole('button', {
      name: 'Clear search and filters',
    })
    await clearSearch.click()
    await search.fill('type:ph')
    await expect(
      page.getByRole('option', { name: 'Photo', exact: true })
    ).toBeVisible()
    await search.press('Enter')
    await expect(search).toHaveValue('type:Photo ')
    await expect(
      resources.getByText('1 available', { exact: true })
    ).toBeVisible()

    await page.getByRole('button', { name: 'Filter by source' }).click()
    await page.getByRole('checkbox', { name: 'Source: Uploaded file' }).click()
    await page.keyboard.press('Escape')
    await expect(search).toHaveValue('type:Photo source:file')
    await expect(page.getByText('No matching resources')).toBeVisible()
    await expect(
      resources.getByText('0 available', { exact: true })
    ).toBeVisible()
    await viewPhotos.click()
    await expect(search).toHaveValue('type:Photo')
    await expect(
      resources.getByText('1 available', { exact: true })
    ).toBeVisible()
    await expect(results.getByRole('link')).toHaveText(['Resource 24'])
    await typeFilter.click()
    await expect(photoOption).toBeChecked()
    await photoOption.click()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('link', { name: 'Resource 01' })).toBeVisible()

    await page.getByRole('button', { name: 'Resource name' }).click()
    await page.getByText('Z–A', { exact: true }).click()
    await expect(search).toHaveValue('sort:name-desc')
    await expect(
      page
        .getByRole('table', { name: 'Linked resource results' })
        .getByRole('link')
        .first()
    ).toHaveText('Resource 24')

    await search.fill('type:photo source:LINK CALIBRATION')
    await expect(results.getByRole('link')).toHaveText(['Resource 24'])
    await expect(
      resources.getByText('1 available', { exact: true })
    ).toBeVisible()
    await clearSearch.click()
    await expect(search).toHaveValue('')
    await expect(resources.getByText('24 available')).toBeVisible()
  })

  test('photos load one at a time and the viewer continues past ten', async ({
    page,
    request,
  }) => {
    const siteId = fixtures.monitoringSites.mutablePublic.id
    const collection = `${apiBaseUrl}/api/ogc/collections/monitoring-sites/items/${siteId}/linked-resources`
    const credentials = Buffer.from(
      `${users.owner.email}:${users.owner.password}`
    ).toString('base64')
    const headers = { Authorization: `Basic ${credentials}` }
    const longDescription = 'Downstream view of the site\n'.repeat(100)
    for (let i = 1; i <= 13; i++) {
      const response = await request.post(collection, {
        headers,
        multipart: {
          name: i === 13 ? 'A report' : `Photo ${String(i).padStart(2, '0')}`,
          type: i === 13 ? 'Report' : 'Photo',
          link: `https://example.com/${i}.png`,
          ...(i === 11 && { description: 'Upstream view of the site' }),
          ...(i === 12 && { description: longDescription }),
        },
      })
      expect(response.ok(), await response.text()).toBeTruthy()
    }

    const photoLimits: string[] = []
    page.on('request', (req) => {
      const url = new URL(req.url())
      if (
        req.method() === 'GET' &&
        url.pathname.endsWith('/linked-resources') &&
        url.searchParams.get('type') === 'Photo'
      )
        photoLimits.push(url.searchParams.get('limit') ?? '')
    })
    await page.goto(`/sites/${siteId}`)
    const carousel = page.locator('.site-photo-carousel')
    await expect(carousel).toContainText('Photo 01')
    await expect(carousel).toContainText('1 of 12')
    expect(photoLimits).toEqual(['1'])
    await carousel.getByRole('button', { name: 'Previous photo' }).click()
    await expect(carousel).toContainText('12 of 12')
    expect(photoLimits).toEqual(['1', '1'])

    // Opening the current photo needs no request.
    const dialog = page.getByRole('dialog')
    await carousel.getByRole('button', { name: 'Open photo 12 of 12' }).click()
    await expect(dialog).toContainText('Photo 12')
    await expect(dialog).toContainText('Downstream view of the site')
    expect(photoLimits).toEqual(['1', '1'])
    await dialog.getByRole('button', { name: 'Close' }).click()

    // From the table, the viewer follows the table's order, skipping non-photos.
    await page.getByRole('tab', { name: 'Linked resources' }).click()
    await page.getByRole('button', { name: 'Preview Photo 11' }).click()
    await expect(dialog).toContainText('11 of 12')
    await expect(dialog).toContainText('Upstream view of the site')
    expect(photoLimits).toEqual(['1', '1'])
    await dialog.getByRole('button', { name: 'Next' }).click()
    await expect(dialog).toContainText('Photo 12')
    await expect(dialog).toContainText('Downstream view of the site')
    await expect(dialog).not.toContainText('Upstream view of the site')
    const photoBody = dialog.getByRole('region', {
      name: 'Photo and description',
    })
    const previousPhoto = dialog.getByRole('button', { name: 'Previous' })
    const nextPhoto = dialog.getByRole('button', { name: 'Next' })
    await expect(previousPhoto).toBeInViewport({ ratio: 1 })
    await expect(nextPhoto).toBeInViewport({ ratio: 1 })
    await photoBody.evaluate((body) => {
      body.scrollTop = body.scrollHeight
    })
    await expect(photoBody).not.toHaveJSProperty('scrollTop', 0)
    await expect(previousPhoto).toBeInViewport({ ratio: 1 })
    await expect(nextPhoto).toBeInViewport({ ratio: 1 })
    await nextPhoto.click()
    await expect(dialog).toContainText('Photo 01')
    await expect(dialog).not.toContainText('Downstream view of the site')
    expect(photoLimits).toEqual(['1', '1', '1', '1'])
  })

  test('owner privacy toggles affect anonymous site and datastream metadata access', async ({
    page,
    browser,
  }) => {
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)

    const anonymousContext = await browser.newContext()
    const anonymousPage = await anonymousContext.newPage()

    const siteHeading = anonymousPage.getByRole('heading', {
      name: fixtures.monitoringSites.public.name,
      exact: true,
    })
    const datastreamPrivacyToggle = page.getByTestId(
      `datastream-privacy-toggle-${fixtures.datastreams.public.id}`
    )
    const dataRestrictionToggle = page.getByTestId(
      `data-restriction-toggle-${fixtures.datastreams.public.id}`
    )

    await expect(datastreamPrivacyToggle).toBeVisible()
    await expect(dataRestrictionToggle).toBeVisible()

    await page.getByTestId('site-access-control-button').click()
    await page.getByTestId('site-privacy-checkbox').click()
    await expect
      .poll(async () => {
        const response = await page.request.get(
          `${apiBaseUrl}/api/ogc/collections/monitoring-sites/items/${fixtures.monitoringSites.public.id}`
        )
        const monitoringSite = await response.json()
        return monitoringSite.data.isPrivate
      })
      .toBe(true)
    await page.getByRole('button', { name: 'Close' }).click()

    const blockedMonitoringSiteRequest = anonymousPage.waitForResponse((response) =>
      response.url().includes(`/api/ogc/collections/monitoring-sites/items/${fixtures.monitoringSites.public.id}`)
    )
    await anonymousPage.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    const blockedMonitoringSiteResponse = await blockedMonitoringSiteRequest
    expect([403, 404]).toContain(blockedMonitoringSiteResponse.status())
    await expect(siteHeading).toHaveCount(0)

    await page.getByTestId('site-access-control-button').click()
    await page.getByTestId('site-privacy-checkbox').click()
    await expect
      .poll(async () => {
        const response = await page.request.get(
          `${apiBaseUrl}/api/ogc/collections/monitoring-sites/items/${fixtures.monitoringSites.public.id}`
        )
        const monitoringSite = await response.json()
        return monitoringSite.data.isPrivate
      })
      .toBe(false)
    await page.getByRole('button', { name: 'Close' }).click()

    await anonymousPage.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    await expect(siteHeading).toBeVisible()

    await datastreamPrivacyToggle.click()
    await expect
      .poll(async () => {
        const response = await page.request.get(
          `${apiBaseUrl}/api/ogc/collections/datastreams/items/${fixtures.datastreams.public.id}`
        )
        const datastream = await response.json()
        return datastream.data.isPrivate
      })
      .toBe(true)
    await anonymousPage.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    await expect(
      datastreamEntriesByName(anonymousPage, fixtures.datastreams.public.name)
    ).toHaveCount(0)
    await datastreamPrivacyToggle.click()
    await expect
      .poll(async () => {
        const response = await page.request.get(
          `${apiBaseUrl}/api/ogc/collections/datastreams/items/${fixtures.datastreams.public.id}`
        )
        const datastream = await response.json()
        return datastream.data.isPrivate
      })
      .toBe(false)
    await expect
      .poll(async () => {
        const response = await page.request.get(
          `${apiBaseUrl}/api/ogc/collections/datastreams/items/${fixtures.datastreams.public.id}`
        )
        const datastream = await response.json()
        return datastream.data.isRestricted
      })
      .toBe(false)

    await dataRestrictionToggle.click()
    await expect
      .poll(async () => {
        const response = await page.request.get(
          `${apiBaseUrl}/api/ogc/collections/datastreams/items/${fixtures.datastreams.public.id}`
        )
        const datastream = await response.json()
        return datastream.data.isRestricted
      })
      .toBe(true)
    await anonymousPage.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    const anonymousPublicDatastreamRow = datastreamEntriesByName(
      anonymousPage,
      fixtures.datastreams.public.name
    )
    await expect(anonymousPublicDatastreamRow).toHaveCount(1)
    await expect(anonymousPublicDatastreamRow).toContainText(
      'Data download restricted'
    )
    await dataRestrictionToggle.click()
    await expect
      .poll(async () => {
        const response = await page.request.get(
          `${apiBaseUrl}/api/ogc/collections/datastreams/items/${fixtures.datastreams.public.id}`
        )
        const datastream = await response.json()
        return datastream.data.isRestricted
      })
      .toBe(false)

    await anonymousPage.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    await expect(
      datastreamEntriesByName(anonymousPage, fixtures.datastreams.public.name)
    ).toHaveCount(1)

    await anonymousContext.close()
  })

  test('owner can download data from a datastream actions menu', async ({
    page,
  }) => {
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)

    const datastreamRow = datastreamEntriesByName(
      page,
      fixtures.datastreams.public.name
    ).first()
    await expect(datastreamRow).toBeVisible()

    await datastreamRow.locator('[data-testid^="datastream-actions-"]').click()

    const downloadPromise = page.waitForEvent('download')
    await page.getByText('Download data').click()
    const download = await downloadPromise

    expect(download.suggestedFilename()).toMatch(/\.(csv|zip)$/)
  })

  test('datastream details replace the list, step, and stay shareable', async ({
    page,
  }) => {
    const { id, name } = fixtures.datastreams.public
    const listRequests: string[] = []
    page.on('request', (request) => {
      const { pathname } = new URL(request.url())
      if (pathname.endsWith('/linked-resources')) listRequests.push(pathname)
    })

    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    // Opening, switching, and closing leave the page where it was.
    const scrollTop = () =>
      page.locator('.site-details-body').evaluate((body) => body.scrollTop)
    const viewDetails = page.getByTestId(`datastream-metadata-${id}`)
    await page
      .locator('.site-details-body')
      .evaluate((body) => body.scrollTo(0, body.scrollHeight))
    await expect.poll(scrollTop).toBeGreaterThan(0)
    await expect(
      page.locator(`[data-datastream-id="${id}"] .sparkline`)
    ).toBeVisible()
    await viewDetails.scrollIntoViewIfNeeded()
    const start = await scrollTop()
    const expectUnmoved = () => expect.poll(scrollTop).toBe(start)
    await viewDetails.click()
    await expect(page.getByTestId('datastream-details')).toBeInViewport()
    await expectUnmoved()
    await page.getByRole('button', { name: 'Back to datastreams' }).click()
    await expect(page.getByTestId('datastream-details')).toHaveCount(0)
    await expectUnmoved()

    // The browser's Back and Forward close and reopen them like pages.
    await page.goForward()
    await expect(page.getByTestId('datastream-details')).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`details=${id}`))
    await page.goBack()
    await expect(page.getByTestId('datastream-details')).toHaveCount(0)
    await expect(page).not.toHaveURL(/details=/)
    await expectUnmoved()

    await viewDetails.click()
    const details = page.getByTestId('datastream-details')
    await expect(details.getByRole('heading', { name })).toBeFocused()
    await expect(page).toHaveURL(new RegExp(`details=${id}`))
    await expect(page.locator(`[data-datastream-id="${id}"]`)).toBeHidden()
    await expect(
      page.getByRole('heading', { name: 'Datastreams', exact: true })
    ).toBeHidden()
    await expect(details.locator('.sparkline')).toBeVisible()
    for (const name of ['Edit', 'Delete'])
      await expect(
        details.getByRole('button', { name, exact: true })
      ).toHaveCount(0)

    // Visitors can read everything but change nothing.
    await expect(details.getByText('Intended time spacing', { exact: true })).toBeVisible()
    await expect(
      details.getByRole('tab', { name: 'Metadata' })
    ).toHaveAttribute('aria-selected', 'true')
    await expect(
      details.getByRole('heading', { name: 'Processing level' })
    ).toBeVisible()
    await details.getByRole('tab', { name: 'Tags' }).click()
    await expect(details.getByRole('button', { name: 'Add tag' })).toHaveCount(0)
    const datastreamListRequests = () =>
      listRequests.filter((path) => path.includes(id)).length
    expect(datastreamListRequests()).toBe(0)
    await details.getByRole('tab', { name: 'Linked resources' }).click()
    await expect(
      details.getByRole('button', { name: 'Add resource' })
    ).toHaveCount(0)
    await expect.poll(datastreamListRequests).toBe(1)

    await page.reload()
    await expect(details.getByRole('heading', { name })).toBeVisible()
    const download = page.waitForEvent('download')
    // Visualize and download live only in the panel's actions menu.
    await expect(
      details.getByRole('button', { name: 'Download', exact: true })
    ).toHaveCount(0)
    await details.getByTestId(`datastream-actions-${id}`).click()
    await expect(page.getByTestId(`visualize-datastream-${id}`)).toBeVisible()
    await page.getByTestId(`download-datastream-${id}`).click()
    expect((await download).suggestedFilename()).toBe(`${name} at ${fixtures.monitoringSites.public.name}.csv`)

    await details.getByRole('heading', { name }).focus()
    await page.keyboard.press('Escape')
    await expect(details).toHaveCount(0)
    await expect(page).not.toHaveURL(/details=/)
    await expect(
      page
        .locator(`[data-datastream-id="${id}"]`)
        .getByRole('button', { name, exact: true })
    ).toBeFocused()
  })

  test('a datastream link opens its details, and Back reopens them', async ({
    page,
  }) => {
    const { id, name } = fixtures.datastreams.public
    const sitePath = `/sites/${fixtures.monitoringSites.public.id}`
    const details = page.getByTestId('datastream-details')
    await page.goto(`${sitePath}?details=${id}`)
    await expect(details.getByRole('heading', { name })).toBeVisible()

    // On a phone the map and site cards come first; the link scrolls past them.
    const phone = await page.context().browser()!.newPage({
      viewport: { width: 375, height: 812 },
    })
    await phone.goto(`${sitePath}?details=${id}`)
    await expect(
      phone.getByTestId('datastream-details').getByRole('heading', { name })
    ).toBeInViewport()
    await phone.close()

    // Closing a pasted link shows the list as a new page, so Back reopens it.
    await details.getByRole('button', { name: 'Back to datastreams' }).click()
    await expect(details).toHaveCount(0)
    await expect(page).not.toHaveURL(/details=/)
    await page.goBack()
    await expect(details.getByRole('heading', { name })).toBeVisible()
    await page.goForward()
    await expect(details).toHaveCount(0)

    // A link to a datastream that isn't there says so, and leaves the list.
    await page.goto(`${sitePath}?details=00000000-0000-7000-8000-000000000000`)
    await expect(page.getByText('That datastream isn’t available.')).toBeVisible()
    await expect(page).not.toHaveURL(/details=/)
    await expect(details).toHaveCount(0)
    await expect(
      page.getByRole('heading', { name: 'Datastreams', exact: true })
    ).toBeVisible()
  })

  test('owners manage datastream tags and linked resources', async ({
    page,
    browser,
  }) => {
    const { id } = fixtures.datastreams.public
    const sitePath = `/sites/${fixtures.monitoringSites.public.id}`
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(sitePath)
    const editMetadata = page.getByTestId(`datastream-metadata-${id}`)
    await expect(editMetadata).toHaveText('Edit metadata')
    await editMetadata.click()
    const details = page.getByTestId('datastream-details')
    const dialog = page.getByRole('dialog')
    const tagsTab = details.getByRole('tab', { name: 'Tags' })

    await tagsTab.click()
    await details.getByRole('button', { name: 'Add tag' }).click()
    await details.getByRole('button', { name: 'Save tag' }).click()
    await expect(details.getByText('Enter a key.')).toBeVisible()
    await details.getByRole('combobox', { name: 'Key' }).fill('e2e_depth')
    await details.getByRole('combobox', { name: 'Value' }).fill('0.6 m')
    await details.getByRole('button', { name: 'Save tag' }).click()
    const tag = page.getByTestId('datastream-tag-e2e_depth')
    await expect(tag).toContainText('0.6 m')

    await details.getByRole('button', { name: 'Edit tag e2e_depth' }).click()
    await details.getByRole('combobox', { name: 'Value' }).fill('0.8 m')
    await details.getByRole('button', { name: 'Update tag' }).click()
    await expect(tag).toContainText('0.8 m')

    await details.getByRole('button', { name: 'Add tag' }).click()
    await details.getByRole('combobox', { name: 'Key' }).fill('e2e_basin')
    await details.getByRole('combobox', { name: 'Value' }).fill('Upstream')
    await details.getByRole('button', { name: 'Save tag' }).click()
    const basinTag = details.getByTestId('datastream-tag-e2e_basin')
    await expect(basinTag).toContainText('Upstream')

    const editDepth = tag.getByRole('button', { name: 'Edit tag e2e_depth' })
    await editDepth.click()
    const editForm = tag.getByTestId('datastream-tag-form')
    await expect(editForm).toBeVisible()
    await expect(editDepth).toHaveCount(0)
    await expect(tag.locator('dd')).toHaveCount(0)
    await expect(editForm.getByRole('combobox', { name: 'Value' })).toHaveValue(
      '0.8 m'
    )
    const keyField = editForm.getByRole('combobox', { name: 'Key' })
    const updateTag = editForm.getByRole('button', { name: 'Update tag' })
    await keyField.fill('e2e_basin')
    await updateTag.click()
    await expect(keyField).toHaveAccessibleDescription(
      'This datastream already has that key.'
    )
    await expect(basinTag).toContainText('Upstream')

    await editForm.getByRole('button', { name: 'Cancel' }).click()
    await expect(editForm).toHaveCount(0)
    await expect(tag).toContainText('0.8 m')
    await editDepth.click()

    await keyField.fill('e2e_water_depth')
    await editForm.getByRole('combobox', { name: 'Value' }).fill('0.9 m')
    const renameRequest = page.waitForRequest(
      (request) =>
        request.method() === 'PATCH' &&
        new URL(request.url()).pathname ===
          `/api/ogc/collections/datastreams/items/${id}`
    )
    await updateTag.click()
    expect((await renameRequest).postDataJSON()).toEqual({
      tags: { e2e_depth: null, e2e_water_depth: '0.9 m' },
    })
    const renamedTag = details.getByTestId('datastream-tag-e2e_water_depth')
    await expect(renamedTag).toContainText('0.9 m')
    await expect(tag).toHaveCount(0)
    await expect(basinTag).toContainText('Upstream')

    const resourcesTab = details.getByRole('tab', { name: 'Linked resources' })
    await resourcesTab.click()
    const addResource = details.getByRole('button', { name: 'Add resource' })
    const addPhoto = async (resourceName: string, file: boolean) => {
      await addResource.click()
      await dialog.getByLabel('Name', { exact: true }).fill(resourceName)
      const resourceType = dialog.getByRole('combobox', {
        name: 'Resource type',
      })
      // Pressing a key does not wait for the resource types to load.
      await expect(resourceType).toBeEnabled()
      await resourceType.press('Enter')
      await chooseOverlayOption(page, 'Photo')
      if (file) {
        await dialog
          .getByRole('combobox', { name: 'Source', exact: true })
          .press('Enter')
        await chooseOverlayOption(page, 'Upload a file')
        await dialog.locator('input[type="file"]').setInputFiles({
          name: 'sensor.png',
          mimeType: 'image/png',
          buffer: sitePhotoPng,
        })
      } else {
        await dialog.getByLabel('External URL').fill('https://example.com/a')
      }
      await dialog.getByRole('button', { name: 'Save' }).click()
    }
    await addPhoto('Sensor photo', true)
    await expect(dialog).toBeHidden()
    await expect(resourcesTab).toContainText('1')
    await addPhoto('Sensor photo', false)
    await expect(
      dialog.getByText(
        'A linked resource with this name already exists on the datastream.'
      )
    ).toBeVisible()
    await dialog.getByRole('button', { name: 'Cancel' }).click()

    const visitorContext = await browser.newContext()
    try {
      const visitor = await visitorContext.newPage()
      await visitor.goto(`${sitePath}?details=${id}`)
      await visitor
        .getByTestId('datastream-details')
        .getByRole('tab', { name: 'Linked resources' })
        .click()
      const download = visitor.waitForEvent('download')
      await visitor
        .getByRole('button', { name: 'Download Sensor photo' })
        .click()
      expect((await download).suggestedFilename()).toBe('sensor.png')
      await expect(
        visitor.getByRole('button', { name: 'Delete Sensor photo' })
      ).toHaveCount(0)
    } finally {
      await visitorContext.close()
    }

    await details.getByRole('button', { name: 'Delete Sensor photo' }).click()
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(details.getByText('No linked resources yet')).toBeVisible()
    await expect(resourcesTab).toContainText('0')

    await tagsTab.click()
    await details
      .getByRole('button', { name: 'Delete tag e2e_water_depth' })
      .click()
    await dialog.getByRole('button', { name: 'Delete', exact: true }).click()
    await expect(renamedTag).toHaveCount(0)

    // Edit and delete have their own buttons, so the menu leaves them out.
    await details.getByTestId(`datastream-actions-${id}`).click()
    await expect(page.getByTestId(`download-datastream-${id}`)).toBeVisible()
    await expect(page.getByTestId(`edit-datastream-${id}`)).toHaveCount(0)
    await expect(page.getByTestId(`delete-datastream-${id}`)).toHaveCount(0)
    await page.keyboard.press('Escape')

    const renamed = `Renamed ${id.slice(0, 8)}`
    await details.getByRole('button', { name: 'Edit', exact: true }).click()
    await page.getByLabel('Datastream name').fill(renamed)
    // A refused save keeps the form open with the server's reason.
    const patchUrl = new RegExp(`/datastreams/items/${id}$`)
    await page.route(patchUrl, (route) =>
      route.request().method() === 'PATCH'
        ? route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ detail: 'Name is not allowed.' }),
          })
        : route.fallback()
    )
    await page.getByRole('button', { name: 'Update datastream' }).click()
    await expect(
      page.getByRole('alert').filter({ hasText: 'Name is not allowed.' })
    ).toBeVisible()
    await expect(details.getByRole('heading', { name: renamed })).toHaveCount(0)
    await page.unroute(patchUrl)
    await page.getByRole('button', { name: 'Update datastream' }).click()
    await expect(details.getByRole('heading', { name: renamed })).toBeVisible()

    await details.getByRole('button', { name: 'Delete', exact: true }).click()
    await dialog.getByRole('textbox').fill('Delete')
    await dialog.getByRole('button', { name: 'Confirm', exact: true }).click()
    await expect(details).toHaveCount(0)
    await expect(page).not.toHaveURL(/details=/)
    await expect(page.locator(`[data-datastream-id="${id}"]`)).toHaveCount(0)
    await expect(
      page.getByRole('heading', { name: 'Datastreams', exact: true })
    ).toBeVisible()
  })

  test('cards and details share one paged, searchable datastream list', async ({
    page,
    context,
  }) => {
    const { id } = fixtures.datastreams.public
    const requests: URL[] = []
    page.on('request', (request) => {
      const url = new URL(request.url())
      if (url.pathname.startsWith('/api/ogc/')) requests.push(url)
    })
    const pages = () =>
      requests
        .filter(({ pathname }) => pathname.endsWith('/datastreams/items'))
        .map(({ searchParams }) => ({
          offset: searchParams.get('offset'),
          limit: searchParams.get('limit'),
          q: searchParams.get('q'),
          methodId: searchParams.get('methodId'),
        }))
    const to = (path: string) =>
      requests.filter(({ pathname }) => pathname.endsWith(path))

    // Sixty copies of a seeded datastream, searched and paged like the server.
    const copyId = (index: number) =>
      index ? `00000000-0000-4000-8000-${String(index).padStart(12, '0')}` : id
    await page.route('**/collections/datastreams/items?*', async (route) => {
      const url = new URL(route.request().url())
      const offset = Number(url.searchParams.get('offset') ?? 0)
      const limit = Number(url.searchParams.get('limit') ?? 100)
      const q = url.searchParams.get('q') ?? ''
      for (const key of ['q', 'offset']) url.searchParams.delete(key)
      url.searchParams.set('limit', '1')
      const response = await route.fetch({ url: url.toString() })
      const body = await response.json()
      const rows = Array.from({ length: 60 }, (_, index) => ({
        ...body.data[0],
        id: copyId(index),
        name: `Sensor ${String(index + 1).padStart(2, '0')}`,
      })).filter(({ name }) => name.includes(q))
      await route.fulfill({
        response,
        json: {
          ...body,
          data: rows.slice(offset, offset + limit),
          meta: { offset, limit, numberMatched: rows.length },
        },
      })
    })
    await page.route('**/collections/datastreams/items/*', async (route) => {
      const copy = route.request().url().match(/items\/(0{8}-[0-9a-f-]+)\?/)?.[1]
      if (!copy) return route.fallback()
      const response = await route.fetch({
        url: route.request().url().replace(copy, id),
      })
      const body = await response.json()
      body.data = {
        ...body.data,
        id: copy,
        name: `Sensor ${String(Number(copy.slice(-12)) + 1).padStart(2, '0')}`,
      }
      await route.fulfill({ response, json: body })
    })

    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    const cards = page.locator('[data-datastream-id]')
    const body = page.locator('.site-details-body')
    const details = page.getByTestId('datastream-details')
    const heading = (name: string) => details.getByRole('heading', { name })
    const toBottom = () =>
      body.evaluate((element) => element.scrollTo(0, element.scrollHeight))
    const page1 = { offset: '0', limit: '25', q: null, methodId: null }
    await expect(cards.first()).toBeVisible()
    await expect(page.getByText('60 available')).toBeVisible()
    await expect(page.getByTestId('site-tab-datastreams')).toContainText('60')
    await page.waitForTimeout(500)
    // One page, and none of the workspace's metadata.
    expect(pages()).toEqual([page1])
    for (const path of ['/units/items', '/methods/items', '/result-qualifiers/items'])
      expect(to(path)).toHaveLength(0)

    // Opening a card loads that datastream's related records, nothing more.
    requests.length = 0
    await cards.nth(1).getByRole('button', { name: 'View all metadata' }).click()
    await expect(heading('Sensor 02')).toBeVisible()
    await expect(details.getByText('2 of 60')).toBeVisible()
    await details.getByRole('heading', { name: 'Method' }).waitFor()
    // The datastream's own fields come first, then each linked record's.
    const group = (title: string) =>
      details
        .locator('.datastream-details__group')
        .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
    await expect(details.locator('.datastream-details__group h4')).toHaveText([
      'General', 'Sampling', 'Observed property', 'Method', 'Unit',
      'Processing level',
    ])
    await expect(group('General').locator('dt')).toHaveText([
      'Name', 'Description', 'Type', 'Status', 'Observations',
      'First observation', 'Last observation', 'Visibility', 'Data download',
      'UUID',
    ])
    await expect(group('Sampling').locator('dt')).toHaveText([
      'Sampled medium', 'Intended time spacing', 'Aggregation statistic',
      'Aggregation interval', 'Nodata value',
    ])
    // Every linked record lists all its fields, with a UUID to copy.
    for (const [title, labels] of Object.entries({
      'Observed property': ['Name', 'Type', 'Code', 'Definition', 'Description'],
      Method: ['Name', 'Type', 'Code', 'Sensor manufacturer', 'Sensor model',
        'Sensor model definition', 'Definition', 'Description'],
      Unit: ['Name', 'Symbol', 'Type', 'Definition'],
      'Processing level': ['Name', 'Code', 'Definition', 'Description'],
    })) {
      const group = details
        .locator('.datastream-details__group')
        .filter({ has: page.getByRole('heading', { name: title, exact: true }) })
      await expect(group.locator('dt')).toHaveText([
        ...labels,
        'Workspace',
        'UUID',
      ])
    }
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const methodUuid = details
      .locator('.datastream-details__group')
      .filter({ has: page.getByRole('heading', { name: 'Method', exact: true }) })
      .locator('.datastream-details__copyable')
    // Dispatched, so the click doesn't scroll the page and load more names.
    await methodUuid.getByRole('button').dispatchEvent('click')
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      (await methodUuid.locator('.hs-font-data').innerText()).trim()
    )
    const [detail] = to(`/datastreams/items/${copyId(1)}`)
    expect(detail.searchParams.get('include')).toBe(
      'method,observedProperty,processingLevel,unit'
    )
    expect(pages()).toEqual([])

    // Stepping follows the list and keeps the tab that is open.
    const next = details.getByRole('button', { name: 'Next datastream' })
    const previous = details.getByRole('button', { name: 'Previous datastream' })
    const backToList = details.getByRole('button', { name: 'Back to datastreams' })
    await details.getByRole('tab', { name: 'Tags' }).click()
    await previous.click()
    await expect(details.getByText('1 of 60')).toBeVisible()
    await expect(previous).toBeDisabled()
    await expect(details.getByRole('tab', { name: 'Tags' })).toHaveAttribute(
      'aria-selected',
      'true'
    )
    for (let position = 2; position <= 25; position++) {
      await next.click()
      await expect(details.getByText(`${position} of 60`)).toBeVisible()
    }
    expect(pages()).toEqual([])
    // Past the loaded ones, the next page loads, and the cards have it too.
    await next.click()
    await expect(heading('Sensor 26')).toBeVisible()
    await expect(details.getByText('26 of 60')).toBeVisible()
    expect(pages()).toEqual([{ ...page1, offset: '25' }])

    // Going back returns to the same spot, however far the details scrolled.
    await backToList.click()
    await expect(details).toHaveCount(0)
    const scrollTop = () => body.evaluate((element) => element.scrollTop)
    await cards.nth(15).scrollIntoViewIfNeeded()
    await cards.nth(12).scrollIntoViewIfNeeded()
    await page.waitForTimeout(500)
    const place = await scrollTop()
    await cards.nth(12).getByRole('button', { name: 'View all metadata' }).click()
    await expect(heading('Sensor 13')).toBeInViewport()
    expect(await scrollTop()).toBe(place)
    await details.getByRole('tab', { name: 'Metadata' }).click()
    await body.evaluate((element) => element.scrollBy(0, 400))
    await backToList.click()
    await expect.poll(scrollTop).toBe(place)
    await expect(cards.nth(12)).toBeInViewport()

    // Searching starts again from the first page, and stepping follows it.
    requests.length = 0
    const search = page.getByRole('combobox', { name: 'Search datastreams' })
    await search.fill('Sensor 1')
    await expect(cards).toHaveCount(10)
    expect(pages()).toEqual([{ ...page1, q: 'Sensor 1' }])
    // The filter names come only now, limited to this site.
    expect(to('/units/items')).toHaveLength(1)
    expect(to('/units/items')[0].searchParams.get('monitoringSiteId')).toBe(
      fixtures.monitoringSites.public.id
    )
    await cards.first().getByRole('button', { name: 'View all metadata' }).click()
    await expect(details.getByText('1 of 10')).toBeVisible()
    await next.click()
    await expect(heading('Sensor 11')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(search).toHaveValue('Sensor 1')
    await expect(cards).toHaveCount(10)

    await search.fill('')
    await expect(cards.first()).toContainText('Sensor 01')
    requests.length = 0
    await expect(async () => {
      await toBottom()
      await expect(cards).toHaveCount(60, { timeout: 300 })
    }).toPass()
    expect(pages()).toEqual([
      { ...page1, offset: '25' },
      { ...page1, offset: '50' },
    ])

    // Filtering asks the server by id.
    requests.length = 0
    await body.evaluate((element) => element.scrollTo(0, 0))
    await page.getByRole('button', { name: 'Filter by method' }).click()
    await page.locator('.hs-table-filter-menu__option').first().click()
    await expect.poll(() => pages().length).toBe(1)
    expect(pages()[0]).toEqual({ ...page1, methodId: expect.any(String) })
  })

  test('datastream details link to the task that feeds the datastream', async ({
    page,
    browser,
  }) => {
    await authenticateSession(page, users.owner.email, users.owner.password)
    const siteId = fixtures.monitoringSites.private.id
    const list = async (path: string, params: Record<string, string>) => {
      const response = await page.request.get(
        `${apiBaseUrl}/api/ogc/collections/${path}/items`,
        { params }
      )
      expect(response.ok(), await response.text()).toBeTruthy()
      return (await response.json()).data
    }
    const tasks = await list('data-product-tasks', {
      workspaceId: fixtures.workspaces.private.id,
    })
    const task = tasks.find(
      ({ name }: { name: string }) =>
        name === fixtures.orchestration.aggregationTaskName
    )
    const [{ outputDatastreamId: id }] = await list(
      'data-product-transformations',
      { taskId: task.id }
    )

    await page.goto(`/sites/${siteId}?details=${id}`)
    const strip = page.getByTestId('datastream-details-task')
    await expect(strip.getByRole('link', { name: task.name })).toBeVisible()
    await strip.getByRole('link', { name: 'Manage task' }).click()
    await expect(page).toHaveURL(new RegExp(`task_id=${task.id}`))
    await expect(page.getByRole('heading', { name: task.name })).toBeVisible()

    const visitorContext = await browser.newContext()
    try {
      const visitor = await visitorContext.newPage()
      await visitor.goto(
        `/sites/${fixtures.monitoringSites.public.id}?details=${fixtures.datastreams.public.id}`
      )
      await expect(visitor.getByTestId('datastream-details')).toBeVisible()
      await expect(
        visitor.getByTestId('datastream-details-task')
      ).toHaveCount(0)
    } finally {
      await visitorContext.close()
    }
  })

  test('site links into visualization preserve site and datastream selection', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 500, height: 900 })
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)

    await page.getByRole('link', { name: 'Visualize', exact: true }).click()
    await expect(page).toHaveURL(
      new RegExp(
        `/visualize-data\\?sites=${fixtures.monitoringSites.public.id}`
      )
    )
    await expect(
      page
        .getByRole('region', { name: 'Datastreams', exact: true })
        .getByText(fixtures.datastreams.public.name, { exact: true })
    ).toBeVisible()

    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)
    const datastreamRow = datastreamEntriesByName(
      page,
      fixtures.datastreams.public.name
    ).first()
    await datastreamRow.locator('[data-testid^="datastream-actions-"]').click()
    await page
      .getByTestId(`visualize-datastream-${fixtures.datastreams.public.id}`)
      .click()

    await expect(page).toHaveURL(
      new RegExp(
        `/visualize-data\\?sites=${fixtures.monitoringSites.public.id}&datastreams=${fixtures.datastreams.public.id}`
      )
    )
    await expect(
      page.getByTestId('clear-selected-datastreams')
    ).toBeVisible()
    await expect(
      page
        .getByRole('region', { name: 'Datastreams', exact: true })
        .getByText(fixtures.datastreams.public.name, { exact: true })
    ).toBeVisible()
    await expect(
      page.getByTestId(`plot-datastream-${fixtures.datastreams.public.id}`)
    ).toBeChecked()
  })

  test('owner can add, edit, and delete a rating curve inline on the site page', async ({
    page,
  }) => {
    const name = `E2E rating curve ${Date.now()}`
    const renamed = `${name} renamed`
    const ratingCurvesTab = page.getByTestId('site-tab-rating-curves')

    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(
      `/sites/${fixtures.monitoringSites.mutablePublic.id}?tab=rating-curves`
    )
    await expect(ratingCurvesTab).toContainText('0')

    await page.getByTestId('add-rating-curve-button').click()
    const createForm = page.getByTestId('rating-curve-create-form')
    const dropArea = createForm.getByText('or drag and drop a file here')
    const unsupportedFile = await page.evaluateHandle(() => {
      const transfer = new DataTransfer()
      transfer.items.add(new File(['1,2'], 'curve.txt', { type: 'text/plain' }))
      return transfer
    })
    await dropArea.dispatchEvent('drop', { dataTransfer: unsupportedFile })
    await expect(
      createForm.getByText('Choose a supported file type (CSV (.csv)).')
    ).toBeVisible()

    const csvFile = await page.evaluateHandle(() => {
      const transfer = new DataTransfer()
      transfer.items.add(
        new File(
          ['stage,discharge\n0.5,1.2\n1.0,3.4\n1.5,7.8\n'],
          'stage-discharge.csv',
          { type: 'text/csv' }
        )
      )
      return transfer
    })
    await dropArea.dispatchEvent('drop', { dataTransfer: csvFile })
    await expect(
      createForm.getByRole('status').filter({ hasText: 'stage-discharge.csv' })
    ).toBeVisible()
    await createForm.getByLabel('Rating curve name').fill(name)
    await createForm.getByTestId('rating-curve-create-save').click()

    const entry = page.locator('[data-testid^="rating-curve-"]').filter({
      hasText: name,
    })
    await expect(entry).toBeVisible()
    await expect(createForm).toHaveCount(0)
    await expect(ratingCurvesTab).toContainText('1')

    // The edit form replaces the row's text, so pin the row by its test id.
    const entryTestId = await entry.getAttribute('data-testid')
    const pinnedEntry = page.getByTestId(entryTestId!)
    await pinnedEntry.locator('[data-testid^="edit-rating-curve-"]').click()
    await pinnedEntry.getByLabel('Rating curve name').fill(renamed)
    await pinnedEntry.getByRole('button', { name: 'Save' }).click()
    const renamedEntry = page
      .locator('[data-testid^="rating-curve-"]')
      .filter({ hasText: renamed })
    await expect(renamedEntry).toBeVisible()

    await renamedEntry.locator('[data-testid^="delete-rating-curve-"]').click()
    await renamedEntry.getByTestId('confirm-delete-rating-curve').click()
    await expect(
      page.getByText('No rating curves have been added to this site yet.')
    ).toBeVisible()
    await expect(ratingCurvesTab).toContainText('0')

    // Everything above happened inline; no dialog was ever opened.
    await expect(page.getByRole('dialog')).toHaveCount(0)
  })
})
