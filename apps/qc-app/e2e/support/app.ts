/**
 * Flow helpers shared by every mocked e2e spec.
 *
 * Specs should usually go through these so the "boot → pick workspace
 * → Edit a row → start a session" preamble doesn't get copy-pasted
 * across 15 files. The helpers assume `installMocks()` has been
 * called; they do not install mocks themselves.
 */

import { expect, type Page } from '@playwright/test'
import {
  DATASTREAM_ID,
  MANAGED_DATASTREAM_ID,
  WORKSPACE_ID,
} from './fixtures'

/** Wait for the datastreams table to become visible on Home. */
export async function waitForHomeReady(page: Page): Promise<void> {
  await expect(page.getByTestId('datastreams-table')).toBeVisible({
    timeout: 30_000,
  })
}

/**
 * Pre-seed the workspace store so the router's `hasWorkspaceGuard`
 * passes on the very first navigation and the picker is skipped
 * entirely. Relying on the UI to click the Select button is fragile
 * cross-browser (Firefox in particular sometimes swallows the click
 * when the v-list-item row and its nested Select button both register
 * click handlers). Seeding storage sidesteps the picker entirely,
 * equivalent to a user who already chose a workspace in a previous
 * session.
 *
 * The payload shape mirrors what pinia-plugin-persistedstate writes
 * for the `workspaces` store (configured in `store/workspaces.ts`
 * with `key: 'qc:selectedWorkspace:v1'`, `pick: ['selectedWorkspace']`).
 */
export async function seedWorkspaceSelection(page: Page): Promise<void> {
  const workspace = {
    id: WORKSPACE_ID,
    name: 'E2E Test Workspace',
    isPrivate: false,
    owner: { name: 'Test User', email: 'test@example.com' },
    collaboratorRole: {
      name: 'owner',
      permissions: [{ action: '*', resource: '*' }],
    },
  }
  await page.addInitScript(
    ({ ws }) => {
      try {
        localStorage.setItem(
          'qc:selectedWorkspace:v1',
          JSON.stringify({ selectedWorkspace: ws })
        )
      } catch {
        // storage disabled: fall back to UI flow
      }
    },
    { ws: workspace }
  )
}

/**
 * Pick the seeded e2e workspace if the router landed us on the
 * `/workspaces` picker. With `seedWorkspaceSelection` running in an
 * init script before `page.goto`, the picker is usually skipped and
 * the datastreams table shows up directly. This helper remains as a
 * belt-and-braces fallback for cases where the seed didn't land
 * (e.g. a test running in a context without localStorage).
 */
export async function pickWorkspaceIfNeeded(page: Page): Promise<void> {
  const pickButton = page
    .getByRole('listitem')
    .filter({ hasText: 'E2E Test Workspace' })
    .getByRole('button', { name: /^Select$/ })
  const table = page.getByTestId('datastreams-table')
  await Promise.race([
    pickButton.waitFor({ state: 'visible', timeout: 30_000 }),
    table.waitFor({ state: 'visible', timeout: 30_000 }),
  ])
  if (await pickButton.isVisible().catch(() => false)) {
    // `force: true` bypasses Firefox's occasional "actionability"
    // stall on Vuetify buttons that sit inside clickable list items.
    await pickButton.click({ force: true })
  }
}

/** Navigate to `/`, pick the workspace, wait for Home to render. */
export async function gotoHome(page: Page): Promise<void> {
  await seedWorkspaceSelection(page)
  await page.goto('/')
  await pickWorkspaceIfNeeded(page)
  await waitForHomeReady(page)
}

/**
 * Plot the canonical fixture datastream (`DATASTREAM_ID`) and wait
 * for observations to finish loading. Multi-datastream specs use
 * `plotDatastreamById` to add companions on top.
 */
export async function plotFirstDatastream(page: Page): Promise<void> {
  await plotDatastreamById(page, DATASTREAM_ID)
}

/**
 * Plot a specific datastream by id. Use for multi-datastream specs
 * where the row order in the virtualised table isn't predictable
 * across reloads.
 */
export async function plotDatastreamById(
  page: Page,
  id: string
): Promise<void> {
  const plotBtn = page.getByTestId(`plot-checkbox-${id}`)
  await expect(plotBtn).toBeVisible({ timeout: 15_000 })
  await plotBtn.click()
  await page
    .getByTestId('data-loading-indicator')
    .waitFor({ state: 'hidden', timeout: 30_000 })
}

/**
 * Enter the editor the way a user does: the row's Edit button, the managed
 * datastream's "Start new session", then Start in the window step. Needs
 * `installMocks(page, { qcHistories: true })`.
 */
export async function setupEditView(page: Page): Promise<void> {
  await gotoHome(page)
  await startSessionFromRow(page)
  await expect(ribbonTab(page, 'filter')).toBeVisible()
}

/**
 * From Home: the source row's Edit button, "Start new session" on the managed
 * datastream, then Start with the default window. That lands on the Select
 * view's preview; `openEditor` then opens the editor. Waits for it to be
 * ready.
 */
export async function startSessionFromRow(page: Page): Promise<void> {
  await page.getByTestId(`edit-datastream-${DATASTREAM_ID}`).click()
  await page.getByTestId(`edit-managed-${MANAGED_DATASTREAM_ID}`).click()
  await page.getByTestId('session-window-start').click()
  await openEditor(page)
}

/** From the Select view's preview of an edit target, open the editor. */
export async function openEditor(page: Page): Promise<void> {
  await page.getByTestId('open-editor-btn').click({ timeout: 30_000 })
  await waitForEditorReady(page)
}

/**
 * Wait for the Edit view to be ready: its session and edit record loaded, and
 * every plot load and draw finished, including the context reload around the
 * session window that follows the session load (see `isEditorReady` in the
 * data visualization store). Acting earlier can race the view switch or that
 * reload, e.g. after a reload resumes the session.
 */
export async function waitForEditorReady(page: Page): Promise<void> {
  await expect(page.getByTestId('edit-plot-column')).toHaveAttribute(
    'data-editor-ready',
    'true',
    { timeout: 30_000 }
  )
}

/** A view button in the nav rail, by its label. */
export const railItem = (page: Page, label: 'Select' | 'Edit') =>
  page.getByTestId('nav-rail').getByRole('button', { name: label, exact: true })

/** Show the Select view from the nav rail. */
export async function goToSelect(page: Page): Promise<void> {
  await railItem(page, 'Select').click()
  await expect(page.getByTestId('datastreams-table')).toBeVisible({
    timeout: 30_000,
  })
}

/** The dialog asking what should happen to the session being left. */
export const leaveDialog = (page: Page) => page.getByTestId('leave-session-dialog')

/** The ribbon tab each operation sits under (the `group` in operations.ts). */
const OP_GROUPS: Record<string, 'filter' | 'edit' | 'add'> = {
  valueThreshold: 'filter',
  datetimeRange: 'filter',
  change: 'filter',
  rateOfChange: 'filter',
  gaps: 'filter',
  persistence: 'filter',
  driftCorrection: 'edit',
  interpolate: 'edit',
  changeValues: 'edit',
  shiftDatetimes: 'edit',
  deletePoints: 'edit',
  qualifyingComments: 'add',
  addPoints: 'add',
  fillGaps: 'add',
}

/** A tab of the operations ribbon. */
export const ribbonTab = (page: Page, group: 'filter' | 'edit' | 'add') =>
  page.getByTestId(`ribbon-tab-${group}`)

/** Open an operation panel by id: its ribbon tab, then its button. */
export async function openOp(page: Page, id: string): Promise<void> {
  const group = OP_GROUPS[id]
  if (!group) throw new Error(`Unknown operation: ${id}`)
  await ribbonTab(page, group).click()
  await page.getByTestId(`op-${id}`).click()
  await expect(page.getByTestId(`operation-panel-${id}`)).toBeVisible()
}

/**
 * Wait until at least `minLength` points are selected by reading the
 * dev-only `__vbwTestHooks.waitForSelectedData` installed from main.ts.
 * Use after applying a filter that should populate the store's
 * `selectedData`.
 */
export async function waitForSelection(
  page: Page,
  minLength = 1,
  timeoutMs = 10_000
): Promise<void> {
  await page.waitForFunction(
    () => typeof window.__vbwTestHooks?.waitForSelectedData === 'function',
    undefined,
    { timeout: 5_000 }
  )
  await page.evaluate(
    ([min, t]) =>
      window.__vbwTestHooks!.waitForSelectedData(min as number, t as number).then(() => { }),
    [minLength, timeoutMs]
  )
}

declare global {
  interface Window {
    __vbwTestHooks?: {
      waitForSelectedData: (
        minLength?: number,
        timeoutMs?: number
      ) => Promise<number>
    }
  }
}
