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

    const row = page.locator(`[data-datastream-id="${id}"]`)
    await row.locator('[data-testid^="datastream-actions-"]').click()
    await page.getByText('Edit datastream metadata', { exact: true }).click()
    await page.getByLabel('Datastream name').fill(name)
    await page.getByRole('button', { name: 'Update datastream' }).click()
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
    const tagKey = siteFormDialog.getByRole('combobox', { name: 'Key' })
    await tagKey.fill('E2E')
    await tagKey.press('Enter')
    const tagValue = siteFormDialog.getByRole('combobox', { name: 'Value' })
    await tagValue.fill('Registration')
    await tagValue.press('Enter')
    await siteFormDialog
      .getByRole('button', { name: 'Add', exact: true })
      .click()
    await page.getByRole('button', { name: 'Save' }).click()

    const siteRow = page.locator('.site-row').filter({ hasText: siteName })
    await expect(siteRow).toBeVisible()
    await siteRow.locator('.site-row-main').click()
    await page.getByRole('link', { name: 'View details' }).click()

    await expect(
      page.getByRole('heading', { name: siteName, exact: true })
    ).toBeVisible()
    await expect(page.getByText(siteCode, { exact: true })).toBeVisible()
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
    await page.getByRole('button', { name: 'Save' }).click()

    await expect(
      page.getByRole('heading', { name: renamedSiteName, exact: true })
    ).toBeVisible()
    
    await page.getByTestId('edit-site-button').click()
    const editDialog = page.getByRole('dialog')
    const tagKeyField = editDialog.getByRole('combobox', { name: 'Key' })
    await tagKeyField.fill('E2E-Live')
    await tagKeyField.press('Enter')
    const tagValueField = editDialog.getByRole('combobox', { name: 'Value' })
    await tagValueField.fill('Reactive')
    await tagValueField.press('Enter')
    await editDialog.getByRole('button', { name: 'Add', exact: true }).click()
    await editDialog.getByRole('button', { name: 'Save' }).click()

    await expect(page.getByTestId('site-tag-E2E-Live')).toContainText('Reactive')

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
      await dialog.getByRole('button', { name: 'Save' }).click()
      await expect(dialog.getByText('Select a resource type.')).toBeVisible()
      await dialog.getByLabel('Name', { exact: true }).fill('Site notes')
      await dialog
        .getByRole('combobox', { name: 'Resource type' })
        .press('Enter')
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
      await dialog.locator('input[type="file"]').setInputFiles({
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
    for (let i = 1; i <= 13; i++) {
      const response = await request.post(collection, {
        headers,
        multipart: {
          name: i === 13 ? 'A report' : `Photo ${String(i).padStart(2, '0')}`,
          type: i === 13 ? 'Report' : 'Photo',
          link: `https://example.com/${i}.png`,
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
    expect(photoLimits).toEqual(['1', '1'])
    await dialog.getByRole('button', { name: 'Close' }).click()

    // From the table, the viewer follows the table's order, skipping non-photos.
    await page.getByRole('tab', { name: 'Linked resources' }).click()
    await page.getByRole('button', { name: 'Preview Photo 11' }).click()
    await expect(dialog).toContainText('11 of 12')
    expect(photoLimits).toEqual(['1', '1'])
    await dialog.getByRole('button', { name: 'Next' }).click()
    await expect(dialog).toContainText('Photo 12')
    await dialog.getByRole('button', { name: 'Next' }).click()
    await expect(dialog).toContainText('Photo 01')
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

  test('site datastream metadata modal exposes sections and csv download', async ({
    page,
  }) => {
    await authenticateSession(page, users.owner.email, users.owner.password)
    await page.goto(`/sites/${fixtures.monitoringSites.public.id}`)

    await page
      .getByTestId(`datastream-metadata-${fixtures.datastreams.public.id}`)
      .click()
    const metadataDialog = page.getByRole('dialog')
    await expect(
      metadataDialog.getByText('Datastream information')
    ).toBeVisible()
    await expect(
      metadataDialog.getByText('General', { exact: true })
    ).toBeVisible()
    await metadataDialog.getByText('Observed property', { exact: true }).click()
    await expect(metadataDialog.getByText('Code')).toBeVisible()

    const csvDownload = page.waitForEvent('download')
    await metadataDialog.getByRole('button', { name: 'Download' }).click()
    const download = await csvDownload
    expect(download.suggestedFilename()).toBe(
      `datastream_${fixtures.datastreams.public.id}.csv`
    )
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
    await createForm.getByTestId('rating-curve-create-file').setInputFiles({
      name: 'stage-discharge.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('stage,discharge\n0.5,1.2\n1.0,3.4\n1.5,7.8\n'),
    })
    await createForm.getByLabel('Rating curve name *').fill(name)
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
    await pinnedEntry.getByLabel('Rating curve name *').fill(renamed)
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
