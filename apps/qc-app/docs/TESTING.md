# Testing

How to run, write, and debug tests in `hydroserver-qc-app`.

For _what is and isn't covered_ (and the rationale behind the
exclusion list), see [QUALITY.md](./QUALITY.md). This document is
the operator's manual; QUALITY.md is the policy. For what each e2e spec
checks, written for acceptance testers, see
[E2E_COVERAGE.md](./E2E_COVERAGE.md).

---

## Test layers

| Layer      | Runner                          | Where                        | Count    |
| ---------- | ------------------------------- | ---------------------------- | -------- |
| Unit       | Vitest                          | `src/**/__tests__/*.spec.ts` | 98 files  |
| End-to-end | Playwright (Chromium + Firefox) | `e2e/*.spec.ts`              | 44 files  |

There is no separate "integration" tier; component tests live in the
unit tier and mount real Vue components with the Vue Test Utils
`mount()` helper, mocking only the store boundary.

---

## Running tests

```bash
# Unit, watch mode (interactive)
npm test

# Unit, one-shot with v8 coverage report
npm run coverage

# E2E, one-shot headless on Chromium + Firefox
npm run e2e

# E2E, Playwright UI mode (recommended interactive flow)
npm run e2e -- --ui

# E2E against a live HydroServer through the Data Management same-origin entrypoint
npm run e2e:live

# Type-check the whole app (no emit)
npx vue-tsc --noEmit
```

`npm run coverage` is what CI runs and what gates merges (see
[CI](#ci)).

### Running a single file or test

```bash
# Unit: file or pattern
npx vitest run src/utils/plotting/__tests__/options.spec.ts
npx vitest run -t "createPlotlyOption"

# E2E: file, project, repeat
npx playwright test tooltip-threshold.spec.ts
npx playwright test --project=firefox-smoke --workers=1 --headed
npx playwright test history.spec.ts --repeat-each=5 --retries=0
```

For interactive debugging of a Playwright spec, prefer `--ui` over
`--headed` (see [E2E pitfalls](#e2e-pitfalls)).

---

## Unit tests

### Runner config

Vitest is configured in [`vite.config.ts`](../vite.config.ts) under
the `test` key; there is no separate `vitest.config.ts`. The
notable knobs:

- `environment: 'jsdom'` globally; `src/components/**` matches
  `jsdom` again via `environmentMatchGlobs` for symmetry.
- `setupFiles: ['@vitest/web-worker', './src/utils/test/setup.ts']`:
  the worker plugin lets `?worker&inline` imports resolve in
  Vitest; `setup.ts` stubs `HTMLCanvasElement.prototype.getContext`
  because jsdom doesn't implement it and Vuetify's mount cycle
  spams "Not implemented" warnings without the stub.
- `server.deps.inline: ['vuetify']`: Vuetify ships ESM that
  Vitest's default externalization mishandles; inlining lets it
  load.
- `env: { TZ: 'UTC' }`: every unit test runs in UTC, so the browser's
  zone, the app's default display zone, is the same on every machine. A
  test about a zone sets it explicitly (`displayZone.spec.ts` passes a
  `DisplayZone`). The offset math itself is tested in qc-utils.
- Specs that mock all of `@uwrl/qc-utils` hand back the real `offsetMs`,
  `toWall`, `fromWall` and `toWallArray` from `importOriginal`, since the
  app's date helpers run on them.

### Test scaffolding

Live in `src/utils/test/`:

- `pinia.ts`: `createTestPinia()` creates a fresh Pinia and calls
  `setActivePinia()`. No `pinia-plugin-persistedstate` is wired so
  unit tests don't read or write `localStorage`.
- `vuetify.ts`: `createTestVuetify()` returns the shared design-system
  Vuetify instance (same theme, defaults and aliases as the app) for
  `mount()` plugin lists.
- `setup.ts`: the canvas stub described above.

Use them in component specs:

```ts
import { mount } from '@vue/test-utils'
import { createTestPinia } from '@/utils/test/pinia'
import { createTestVuetify } from '@/utils/test/vuetify'

beforeEach(() => createTestPinia())

const wrapper = mount(MyComponent, {
  global: { plugins: [createTestVuetify()] },
})
```

### Conventions

These patterns recur across every spec in the project. New specs
should follow them.

1. **Mock the store boundary, not the internals.** Specs `vi.mock()`
   `@/store/<name>` and `@/composables/<name>` and return plain
   refs that the spec controls. The component under test runs its
   real reactivity through the mocked store proxy. See
   `src/components/EditData/__tests__/EditHistory.spec.ts` for the
   canonical example.

2. **Refs as state vehicles.** Test-controlled mock state goes
   through `ref()`s declared at module top-level. `beforeEach`
   resets them (`isUpdating.value = false`, etc.). This keeps mock
   factories pure (idempotent on re-evaluation) and lets a single
   spec poke state mid-test.

3. **Hoisted Plotly mocks.** Files that import `plotly.js-dist`
   transitively must declare the Plotly mock with `vi.hoisted()` so
   the mock is registered before the transitive import. See
   `src/utils/plotting/__tests__/relayout.spec.ts` for the pattern.

4. **`storeToRefs` mocks must include every ref the production code
   touches.** A missing ref throws `Cannot read properties of
undefined (reading 'value')` from inside a `setTimeout` (the
   relayout debounce), which surfaces as an unhandled rejection
   plus an unrelated assertion failure. When the store grows a new
   ref read by `handleRelayout`, the relayout spec mock needs the
   ref too. Same rule for `tooltipsMode`, `tooltipsMaxDataPoints`,
   `areTooltipsEnabled`.

5. **Reset between specs.** Tests that mutate shared state
   (`beginDate`, `qcDatastream`, `tooltipsMode`, the `applications`
   array used by qualifier-band tests) should reset in `beforeEach`
   via a `resetStoreState` helper. Drift across describe blocks is
   the most common cause of order-dependent failures.

6. **Don't let a test outlive its own async work.** Components that
   defer through `setTimeout` (EditHistory's undo, redo and reload)
   read the shared mock refs when the timer fires. If a test ends
   before that, the timer runs in the next test against its mocks and
   surfaces as an unhandled rejection blamed on the wrong test. Wait
   for the settle signal (`isUpdating` back to `false`) or drain with
   `vi.runAllTimersAsync()` under fake timers. Specs for components
   that listen on `window` should also call
   `enableAutoUnmount(afterEach)`, or wrappers from earlier tests keep
   handling the events later tests dispatch.

### Design system conventions guard

`src/__tests__/designSystemConventions.spec.ts` scans every
`src/**/*.{vue,ts,scss,css}` file (tests excluded) and fails on:

- `mdi-*` icon strings. Icons are `@mdi/js` paths bound with `:icon`; the
  Vuetify instance uses the `mdi-svg` iconset, so a string renders nothing.
  Specs and e2e tests locate an icon by its path
  (`path[d="${mdiCheck}"]`), not by a `.mdi-*` class.
- Hex colors and `rgb()`/`rgba()` with numeric channels.
- MD3 type classes (`text-body-medium` and the like).
- `v-btn-primary`.
- Palette color names: a quoted name such as `'grey'` or `"white"` in any
  context, and `bg-*`/`text-*` palette classes.
- CSS named colors in a declaration, including one-line rules
  (`.a { color: white; }`), camelCase JS style keys
  (`backgroundColor: 'navy'`) and inline SVG `stroke`/`fill`.
- `border-radius` px or rem literals, CSS or `borderRadius`. Use
  `--hs-radius-*`; the only calc allowed is `calc(var(--hs-radius-*) - 1px)`
  for an inner corner inside a 1px border.
- px or rem `padding`, `margin` and `gap` literals, CSS or camelCase JS
  keys. Use `--hs-space-*`.

Each guard has planted bad and allowed examples in the same spec, so a
pattern that stops matching fails there.

It also checks the wiring: `main.ts` installs the shared Vuetify and the
design system stylesheets, there is no local `plugins/vuetify.ts`, and
`App.vue` uses the shared `HsFullScreenLoader`.

### Coverage thresholds

Configured in [`vite.config.ts`](../vite.config.ts) (`test.coverage.thresholds`). The
gate is:

- Lines / statements / functions: **80%**
- Branches: **78%** (sits two points lower because a handful of
  branches in `options.ts`'s qualifier-band path and `selected.ts`'s
  relayout-echo path require Plotly-DOM fixture setup that isn't
  worth the marginal signal)

The exclusion list (`coverage.exclude`) is the longest single bit
of config in the file. Each entry is a deliberate scope decision;
read the inline comments before adding to it. The current shape:

- **Untested stores** (`observations`, `hydroserver`, `user`) are
  excluded because they're thin REST wrappers; they're exercised
  indirectly through E2E.
- **Vuetify-shell SFCs** (most of `components/EditData/`,
  `FilterPoints/`, `Navigation/`, the bulk of `VisualizeData/`)
  are excluded because mocking the v-component surface to mount
  them in jsdom costs more than the coverage delta is worth.
  Three SFCs (`EditHistory.vue`, `DataTable.vue`,
  `DatastreamFilterBar.vue`) are unit-tested as exemplars.
- **DOM-staging seams** (`events.ts`, `interaction.ts`,
  `operations.ts`, `staging.ts`) are excluded because their work is
  mostly `Plotly.restyle` / `Plotly.relayout` calls + drag-gesture
  wiring that resists meaningful unit testing.
- **Barrels and setup** (`main.ts`, `plotly.ts` re-export barrel,
  `router/`, `types/`, `config/`, `*.d.ts`).

When you add a new file that should be tested but isn't yet,
**do not add it to the exclude list to keep coverage green**;
add a test or fail the build.

### When coverage fails

The CI gate prints uncovered line numbers per file. Common causes:

1. **A new branch introduced in production code.** Find the
   uncovered branch in the `Uncovered Line #s` column of the
   coverage report; add a targeted test that exercises the
   missing path. Helpers in `options.ts` (`findGapIndices`,
   `insertGapBreaks`) and `selected.ts`'s echo-suppression paths
   are good examples of how thin a branch test can be.
2. **A new file that should have a test.** Add a `__tests__/`
   sibling and write the spec rather than excluding the file.
3. **An exclude entry that's now wrong.** A file moved or grew
   coverage organically and no longer needs to be excluded.

---

## E2E tests

### Runner config

[`playwright.config.ts`](../playwright.config.ts) sets the QC app profile:

- `testDir: './e2e'`
- `fullyParallel: true` with `workers: 2`. The cap (instead of the
  Playwright default ~50% of cores) is **deliberate**: more workers
  overwhelm the shared Vite dev server and starve Firefox of CPU
  during boot: 12 of 24 specs used to time out on `waitForSelection`
  before this cap.
- `retries: 1`: one retry swallows the occasional dev-server
  cold-start flake.
- `projects: chromium, firefox-smoke`. Chromium runs every spec;
  `firefox-smoke` runs only `smoke`, `navigation`, `all-operations`
  and `submit`. WebKit is **excluded on
  purpose**: `SharedArrayBuffer` + COOP/COEP behavior diverges in
  Safari and would need its own validation pass.
- Firefox launches with `webgl.force-enabled`. The plots are WebGL, and
  without a GPU (CI) Firefox turns WebGL off, so Plotly covers each plot
  with a notice that swallows clicks on it and its toolbar.
- `baseURL: http://127.0.0.1:15173` (`E2E_APP_HOST` / `E2E_APP_PORT`): **never `localhost`**. The
  backend (`playground.hydroserver.org`) CORS-allowlists
  the `127.0.0.1` origins only; using `localhost` makes API requests fail
  with `net::ERR_FAILED` and the app never mounts.
- `webServer.command: npm run dev` with
  `env: { VITE_APP_E2E_HOOKS: '1' }`. The env var arms test hooks
  (see [Test hooks](#test-hooks)).
- `globalSetup: './e2e/support/global-setup.ts'`. Playwright starts
  `webServer` before global setup, so the setup boots the app once
  (same mocks, same seeded workspace) and waits for the datastreams
  table. Vite transforms the module graph on demand, and paying for
  it inside a test made the first `page.goto('/')` of a file exceed
  the 30 s test timeout; warming it once moves that cost out of the
  tests and every worker reuses the cached transform.

### Support layout

```
e2e/
├── support/
│   ├── app.ts        : flow helpers (gotoHome, setupEditView, startSessionFromRow, waitForEditorReady, openOp, waitForSelection)
│   ├── fixtures.ts   : workspace / datastream / observation fixtures
│   ├── global-setup.ts : warms the dev server before the first test
│   ├── mocks.ts      : page.route() handlers that stand in for HydroServer
│   ├── ops.ts        : op-specific preambles (selectAllPoints, applyChangeValues, expectHistoryContains)
│   └── plot.ts       : the main plot's x range and trace extents, read back as instants
└── *.spec.ts         : one file per feature
```

### How a spec is structured

```ts
test.describe('edit: delete points', () => {
  test.beforeEach(async ({ page }) => {
    await installMocks(page) // stub HydroServer routes
    await setupEditView(page) // boot → plot → switch to edit view
    await selectAllPoints(page) // seed a selection via the panel UI
  })

  test('dispatches DELETE_POINTS for the current selection', async ({
    page,
  }) => {
    await openOp(page, 'deletePoints')
    await page.getByRole('button', { name: /^delete$/i }).click()
    await expectHistoryContains(page, 'Delete Points')
  })
})
```

Everything except `qc-golden-path.spec.ts` happens against the mocked
backend. The live golden-path spec is gated by `E2E_LIVE=1`, expects both
frontends to be running, and enters QC through the Data Management
same-origin entrypoint. It edits through a QC session, so the workspace
needs a source datastream with a managed datastream and QC history: the
spec plots the first source showing the managed-count badge, clicks its
row's Edit button, and ends by saving and committing the session.

### Mocks

`installMocks(page, options?)` in `support/mocks.ts` registers a
single `page.route('**/api/**')` handler that pattern-matches on
the request path and returns fixture JSON. The shape mirrors
HydroServer's real responses (paginated, `X-Total-Pages` headers,
CORS echoed origin).

Per-spec overrides go through `options`:

```ts
await installMocks(page, {
  observations: { phenomenonTime: [...], result: [...] },
  submissions: collectedSubmissions,   // accumulates bulk POSTs for assertion
  datastreamCreates: collectedBodies,   // accumulates datastream create bodies
  authenticated: false,                 // simulate signed-out
  qcHistories: true,                    // give DATASTREAM_ID a managed datastream
  qcSessionState: sessions,             // live QC sessions, for assertions
  qcCommittedSession: false,            // leave out the fixture's committed session
})
```

`qcHistories` is off by default. When on, the catalog gains
`managedDatastream` and the QC history linking it to `DATASTREAM_ID`, so
that source row shows the managed-count badge and its plot check box opens
`PlotSourceDialog`. Leaving it off keeps a catalog where every row plots
straight from its check box, which is what the other specs assume.

The QC session and operation routes are stateful. They start from the
session fixtures and apply the app's creates, saves, commits and deletes, so
a spec can pass a `qcSessionState` array and assert on what was persisted
(see `submit.spec.ts`). They refuse what the API refuses, with the same 400:
a second in-progress session, and commits, operation changes and deletes on a
committed session. A new session
depends on the committed sessions its window overlaps, and `ancestorOf`
lists those dependencies transitively, as the API does.

The committed session's id is `COMMITTED_SESSION_ID` in
`support/fixtures.ts`. Shared steps live in `support/app.ts` (`goToSelect`,
`leaveDialog`, the entry helpers) and `support/ops.ts` (`selectAllPoints`,
`applyChangeValues`).

The fixtures include a committed session over the whole observation window,
and the app treats the managed datastream as the truth inside committed
windows. A spec whose managed observations don't match that (nothing
committed yet, or a commit over only part of the window) sets
`qcCommittedSession: false` and passes the sessions it means in
`qcSessionState` (see `managed-preview.spec.ts`, `editor-y-range.spec.ts`).

Save and Commit only appear once a session is open. `setupEditView` enters
through a row's Edit button rather than the nav rail, so it needs
`installMocks(page, { qcHistories: true })` to give the source a managed
datastream for the chooser to pick. Use `startSessionFromRow` (also with
`qcHistories: true`) when a spec needs to plot or pick a range first and
then enter from the row; `setupEditView` is `gotoHome` plus that call.

### Fixtures: "now"-anchored timestamps

`support/fixtures.ts` exports a `FIXTURE_OBS_START_MS` anchored to
`Date.now()` at module load (currently 120 observations × 15-minute
spacing ending at "now"). The datastream's `phenomenonBeginTime` /
`phenomenonEndTime` and the default `buildObservations()` series
derive from this anchor.

Specs that build custom observation series (gap fixtures, plateau
fixtures, etc.) **must** import `FIXTURE_OBS_START_MS` and derive
their timestamps from it:

```ts
import { FIXTURE_OBS_START_MS } from './support/fixtures'

function observationsWithGap() {
  const startMs = FIXTURE_OBS_START_MS
  // …
}
```

Playwright runs in the machine's zone unless a spec sets `timezoneId`.
`time-zone.spec.ts` runs in `Asia/Tokyo`, so a time read as browser-local
instead of in the chosen zone would show. `edit-shift-datetimes.spec.ts`
does too, and checks that a month shift saves `Asia/Tokyo` with the step.

### Test hooks

`src/testHooks.ts` registers `window.__vbwTestHooks` when
`import.meta.env.DEV` or `VITE_APP_E2E_HOOKS` is set. Today it
exposes one helper:

- `waitForSelectedData(minLength, timeoutMs)`: resolves when the
  Pinia store's `selectedData` has at least `minLength` entries.
  Used by `support/app.ts#waitForSelection`.

The hook is opt-in via env var so production builds never ship it.
Add new hooks here when a deterministic store-level signal is
faster / more reliable than a DOM probe.

### E2E pitfalls

These are the failure modes the suite has actually hit; cataloguing
them so the next contributor doesn't rediscover them.

1. **Use Enter on focused inputs, not `fill(...).click(button)`.**
   Vuetify's `v-text-field` debounces `update:modelValue` ever so
   slightly; Playwright on Firefox can fire the Apply / Add-filter
   click before the model commits, and the button's
   `:disabled="isUpdating || !value"` guard silently swallows the
   click. The fields' own `@keyup.enter` handlers dispatch in one
   event, removing the race:

   ```ts
   const value = page.getByLabel('Value')
   await value.fill('1')
   await value.press('Enter')
   ```

   `selectAllPoints`, `history.spec.ts`'s Change-Values preamble,
   and the tooltip-threshold spec already follow this pattern.

2. **The dev-server URL must be `127.0.0.1`, not `localhost`.**
   Configured in `playwright.config.ts` and `vite.config.ts`. If a
   spec navigates to `localhost` directly, the backend's
   CORS rejection cascades into `createHydroServer()` rejecting
   and the app never mounts. The mocked specs are immune (no
   real backend traffic) but live specs would fail invisibly.

3. **The mode menu doesn't auto-close on item click.** Vuetify's
   `v-menu` with `close-on-content-click="false"` (used for the
   data-points mode menu so the threshold form stays open during
   edits) leaves the menu open after picking a mode. Helpers like
   `pickMode` press Escape after the click and assert the menu's
   gone:

   ```ts
   await page.getByTestId('tooltips-mode-btn').click()
   await page.getByTestId(`tooltips-mode-${mode}`).click()
   await page.keyboard.press('Escape')
   await expect(page.getByTestId('tooltips-mode-menu')).toHaveCount(0)
   ```

4. **Browser windows steal focus.** Headed Vuetify components
   sometimes change behavior when the test window is not the
   foreground OS window. If a previously-green spec started
   failing only after you alt-tabbed, that's why.

5. **Wait for the editor to be ready, not just its buttons.** Entering
   the editor or reloading into it loads the sessions, places the edit
   record, then reloads the context range around the session window, and
   the plot draws its first frame after a mount delay. The footer buttons
   and a hidden loading overlay can both show before that settles.
   `waitForEditorReady` waits for `edit-plot-column` to carry
   `data-editor-ready="true"` (`useDataVisStore().isEditorReady`: the
   session window is known, the edit record is on the plot, no session is
   opening, and no plot load or tracked draw is pending).

6. **With an edit target set, the editor stays mounted behind the Select
   view.** It is hidden with `v-show`, not unmounted, so its test ids exist
   twice in the DOM: `plotted-item-*`, `history-item-*` and the rest resolve
   to two elements and a bare `getByTestId` is strict-mode ambiguous. Scope
   Select-view assertions through the panel, as `select-while-editing.spec.ts`
   does with `page.getByTestId('select-side-panel')`.

### Debugging a failure

Playwright's HTML report (`playwright-report/index.html`) opens
automatically after a local run. Per-failure trace zips
(`test-results/<name>/trace.zip`) can be replayed with
`npx playwright show-trace <path>`. They include screenshots, DOM
snapshots, console logs, and network traffic at every step. This
is the single most useful debugging tool the suite has.

For a flaky spec specifically, the recipe is:

```bash
npx playwright test path/to/spec.ts --repeat-each=5 --retries=0
```

5 repeats × 2 browsers is usually enough to surface a flake; the
fix often follows the Enter-on-input or wait-for-stable-state
patterns above.

---

## CI

`.github/workflows/ci.yml` runs on every push and on every PR
targeting `main`. The job:

1. `npx vue-tsc --noEmit`: type-check.
2. `npm run coverage`: Vitest with the 80%/78% gates above.
3. `npm run build`: Vite production build.

---

## Adding new tests

### A new unit spec for a store / composable / utility

1. Create `<module>/__tests__/<module>.spec.ts`.
2. Import `createTestPinia` if the module touches Pinia; call
   `setActivePinia(createPinia())` (or `createTestPinia()`) in
   `beforeEach`.
3. Mock collaborator stores with `vi.mock(...)` and ref-backed
   fakes (see `selected.spec.ts` for a representative shape).
4. Run `npx vitest run <file>` until green; run
   `npm run coverage` once to verify the gate still passes.

### A new component spec

1. Same layout under `src/components/<Group>/__tests__/`.
2. `mount()` the component with
   `global: { plugins: [createTestVuetify()] }`.
3. Mock `@/store/*` and `@/composables/*` imports with refs you
   control from the spec; never import the real stores in a
   component test.
4. If the component imports `@uwrl/qc-utils`, mock the enum
   constants it uses (see `EditHistory.spec.ts` line 28-77 for
   the canonical shape).

### A new E2E spec

1. Create `e2e/<feature>.spec.ts`.
2. `import { installMocks } from './support/mocks'`,
   `import { setupEditView, openOp, waitForSelection } from './support/app'`,
   `import { selectAllPoints, expectHistoryContains } from './support/ops'`.
3. Structure: `beforeEach` → install mocks → boot UI → seed
   selection. One test per feature; `expect`s on observable UI
   state (`history-item-*` testid, `selectedData` via
   `waitForSelection`).
4. If you need a custom observation series, import
   `FIXTURE_OBS_START_MS` from `support/fixtures` and anchor your
   timestamps to it.
5. Run `npx playwright test <file>` on Chromium, and on
   `--project=firefox-smoke` too if you add the file to that project's
   `testMatch`.
6. Add what the spec checks to [E2E_COVERAGE.md](./E2E_COVERAGE.md).

### A new test hook

1. Add the implementation in `src/testHooks.ts` under the
   `installTestHooks()` function, same registration pattern as
   `waitForSelectedData`.
2. Update the `Window['__vbwTestHooks']` interface in both
   `src/testHooks.ts` and `e2e/support/app.ts` (the app and the e2e specs
   are separate TypeScript projects), so callers on both sides get
   type-checking.
3. Hooks ship only when `import.meta.env.DEV` or
   `VITE_APP_E2E_HOOKS` is set; production builds never expose
   them.

---

## Maintenance checklist

When a Vuetify upgrade lands:

- Re-run the full unit suite; component specs that mock Vuetify
  internals (rare in this repo) may break.
- Re-run E2E on both projects; testid selectors may need updates
  if Vuetify reshuffles DOM internals.

When a `qc-utils` upgrade lands:

- Re-run unit specs that mock `@uwrl/qc-utils` enums. The
  canonical sites are `EditHistory.spec.ts` and any spec under
  `src/utils/plotting/__tests__/` that imports the enums.
- If a new `HistoryItem` field is added, the qc-app's `EditHistory`
  rendering may need an update; the spec coverage will catch
  that.

When a new Pinia store ref is read by `handleRelayout` or any
debounced path:

- Add it to `vi.mock('@/store/plotly')` in
  `src/utils/plotting/__tests__/relayout.spec.ts` and to
  `resetStoreState`. Missing refs throw inside a `setTimeout`
  and produce confusing unhandled-rejection failures.

When a Playwright spec starts flaking:

- Check the trace.zip first; it almost always shows the cause.
- If it's `waitForSelection` timing out, the suspect is a
  `fill('...').click(button)` pattern; switch to
  `field.press('Enter')`.
- If it's a button click that "didn't fire," the suspect is the
  `:disabled="isUpdating"` guard; wait for `isUpdating` to
  clear, or use the field's `@keyup.enter` handler.

When coverage drops below threshold after a code change:

- Add targeted tests for the new branches; do **not** lower the
  threshold or grow the exclude list to make the gate pass.
- The "Uncovered Line #s" column of the coverage report points
  directly at what's missing.

---

## See also

- [QUALITY.md](./QUALITY.md): what is covered, what isn't, and why
- [E2E_COVERAGE.md](./E2E_COVERAGE.md): what each e2e spec checks, for
  acceptance testing
- [ONBOARDING.md](./ONBOARDING.md): the wider learning path
- [`vite.config.ts`](../vite.config.ts): source of truth on
  Vitest config and coverage policy
- [`playwright.config.ts`](../playwright.config.ts): source of
  truth on Playwright config
