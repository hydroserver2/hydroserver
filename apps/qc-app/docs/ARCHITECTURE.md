# Architecture &amp; Software Stack

This document covers the technology choices, the reasoning behind them, the
system topology, and the invariants you should preserve when making changes.
For a "what the app does" walkthrough, see the [README](../README.md). For
the end-user perspective, see [USER_GUIDE.md](./USER_GUIDE.md).

## Stack at a glance

| Layer            | Technology                                   | Why this choice                                                                 |
|------------------|----------------------------------------------|---------------------------------------------------------------------------------|
| UI framework     | Vue 3 (Composition API, `<script setup>`)    | Same framework as `hydroserver-data-management-app`; lets HydroServer maintainers move between apps without re-learning the runtime. Composition API + `<script setup>` keeps components small and testable. |
| UI kit           | Vuetify 4 + MDI SVG icons (shared design system) | Material Design, accessible primitives, theming, and a ready-made navigation drawer pattern. Cuts custom CSS to a minimum. |
| State            | Pinia (+ `pinia-plugin-persistedstate`)      | Pinia is the official Vue 3 store; tree-shakeable, fully typed, no boilerplate. The persistence plugin handles `localStorage` rehydration for workspace + UI prefs. |
| Routing          | vue-router 5                                 | Only two routes; vue-router is the standard.                                    |
| Charting         | Plotly.js (`plotly.js-dist`)                 | Multi-axis synchronized plotting, lasso + box selection, programmatic restyle, mature in the science community. ECharts and uPlot were prototyped; Plotly's mature selection model was the deciding factor. |
| QC engine        | `@uwrl/qc-utils`                             | Worker-parallelized typed-array kernels with a replayable history. Lives in `packages/qc-utils/` so non-Vue consumers can reuse it. |
| Backend client   | `@hydroserver/client`                        | Generated typed REST client around the HydroServer Django + django-ninja API. Keeps endpoint shapes in sync with the backend. |
| Build / dev      | Vite 7                                       | Fast cold start, native ESM, first-class TypeScript + Vue SFC support. The dev server is also what serves the COOP/COEP headers `SharedArrayBuffer` needs. |
| Type system      | TypeScript 5 (strict)                        | Surfaces shape errors early; eliminates a class of regressions around `ObservationRecord` API drift. |
| Unit tests       | Vitest + Vue Test Utils (`jsdom`)            | Shares the Vite build pipeline, runs in-process, transparent ESM. |
| E2E tests        | Playwright (chromium + firefox)              | Cross-browser, headless-or-headed, intercepts network requests cleanly. WebKit excluded (see [QUALITY.md](./QUALITY.md)). |
| Auth             | HydroServer session cookies                  | Authentication is owned by the data-management app; QC consumes the existing session. |
| Package manager  | npm                                          | Matches CI and the local `@uwrl/qc-utils` and `@hydroserver/client` links.     |

### Database technology

**The QC App itself runs no database.** It is a static SPA. Persistent state
lives in three places, in increasing order of authority:

1. **In-memory typed arrays**: every loaded observation window is held in a
   pair of `Float64Array` (datetimes, ms epoch) + `Float64Array` (values),
   backed by a `SharedArrayBuffer` when COOP/COEP are on so worker kernels
   can scan the same memory without copying. Lives in `ObservationRecord`
   (qc-utils). Lost on reload, by design.
2. **`localStorage`**: workspace selection, drawer widths, persisted
   operator inputs (`pinia-plugin-persistedstate`). Per-browser, never
   sent to the backend. Use only for ephemeral UI prefs; **never** persist
   observation data here.
3. **HydroServer backend**: the system of record. It holds the QC work
   itself: each managed datastream's QC history, its sessions, and every
   saved operation with who applied it. A commit writes the session's
   observations to the managed datastream with the `@hydroserver/client`'s
   `replace`-mode bulk POST. The backend stores
   everything in HydroServer's Postgres-compatible store, and is the
   place to look for archival, ACID, retention, and migration concerns.
   The QC App does not own any of that.

This split is deliberate: keeping the QC app stateless makes it trivial to
host (any object store + CDN works) and means a corrupted local cache can
always be recovered by a hard refresh.

## System context

```
                ┌──────────────────────────────────────────┐
                │  Operator's browser                      │
                │                                          │
                │  ┌────────────────────────────────────┐  │
                │  │ HydroServer QC App (this repo)     │  │
                │  │  Vue + Vuetify UI                  │  │
                │  │  Pinia stores  ·  Plotly chart     │  │
                │  │  ──────────────────────────────    │  │
                │  │  @uwrl/qc-utils                    │  │
                │  │    ObservationRecord (SAB)         │  │
                │  │    Worker pool (per-op kernels)    │  │
                │  │    History  ·  QC History I/O       │  │
                │  └─────────────┬──────────────────────┘  │
                │                │ REST (JSON)             │
                └────────────────┼─────────────────────────┘
                                 │
                                 ▼
                ┌──────────────────────────────────────────┐
                │  HydroServer backend                     │
                │   same-origin /api via Data Management   │
                │                                          │
                │  Django + django-ninja  ·  Postgres      │
                │  Workspaces · Sites · Datastreams        │
                │  Observations (bulk read / replace)      │
                │  QC histories · sessions · operations    │
                │  Result qualifiers · Auth (AllAuth)      │
                └──────────────────────────────────────────┘
```

All QC computation runs in-browser. The backend stores the operations, not
the edited data: Save writes a session's operations as a draft, and Commit
writes the observations they produce to the managed datastream.

## Source layout

```
src/
├─ App.vue, main.ts             Entry point, plugin wiring (Pinia, router). Vuetify (theme, button role
│                               aliases, mdi-svg icons) and the fonts and CSS tokens come from
│                               @hydroserver/design-system; icons are @mdi/js paths bound with :icon.
├─ pages/                       Top-level routed views (Home, Workspaces).
├─ components/
│  ├─ Navigation/               NavigationRail, PerformanceCalibration.
│  ├─ VisualizeData/            DataVisualization (Plotly host, empty states), PointsMenu (data points counter and menu), PlotTools (plot tools in the toolbar), TimeRangeMenu, data table, filter bar, info card.
│  ├─ FilterPoints/             One panel per filter op (ValueThreshold, GapFinder, Persistence, …).
│  ├─ EditData/                 One panel per edit op (FillGaps, ChangeValues, Interpolate, …),
│  │                            EditHistory and its session list, the Start editing chooser,
│  │                            the session window and leave dialogs, the operations ribbon
│  │                            (EditRibbon), and the operation registry.
│  └─ base/                     Generic Vuetify wrappers (Notifications,
│                               SessionExpiredNotice).
├─ composables/
│  ├─ useDataSelection.ts       Bridges Plotly's selectedpoints into the Pinia store.
│  ├─ useFilterDispatch.ts      Shared "open panel → dispatch op → highlight result" flow.
│  ├─ useFilterWithinSelection.ts  Filters that search only the selected points.
│  ├─ useEditEntry.ts           Entering and leaving the editor.
│  ├─ useEditSession.ts         Open, save and commit a QC session.
│  ├─ useLeaveSession.ts        The one question asked before any exit.
│  ├─ useManagedDatastreams.ts  The chooser's managed datastreams, and deleting them.
│  ├─ useWorkspaceCatalog.ts    The Select view's lists for a workspace, every page.
│  ├─ useHistorySnapshots.ts    History snapshots plotted as comparison lines.
│  ├─ useWorkspacePermissions.ts Role checks that gate editing, Save and Commit.
│  ├─ useQcHistory.ts           Download the QC history (qc-utils' serializeHistory).
│  ├─ useResizable.ts           Generic drag-to-resize hook used by drawers + the plot.
│  └─ useBufferedNumber.ts      Debounced numeric input wrapper for filter panels.
├─ services/qualityControl/     The QC API workflow, with dependencies passed in so it tests
│                               without Pinia: creating a managed datastream, a session's base,
│                               saving operations, commit, and replaying a past session.
├─ store/                       Pinia stores. See "State stores" below.
├─ utils/
│  ├─ plotting/                 Plotly integration (trace builders, event handlers, selection, staging,
│  │                            and plotTime.ts, the boundary that puts x values in the chosen zone).
│  ├─ dateMath.ts               Time-range arithmetic for presets ("1w", "1m", "All", …).
│  ├─ timeRangePresets.ts       Preset definitions, resolved back from the context data's end, or around the session window while editing.
│  ├─ observations.ts           Observation fetch helpers (paged columnar fetch).
│  ├─ sessionWindow.ts          Rules and presets for a new session's window.
│  ├─ sessionGraph.ts           Session commit order.
│  ├─ share.ts                  Share-link encoding.
│  ├─ snapshotId.ts, contextSeriesId.ts  Ids for series that are not datastreams.
│  ├─ qcHistory.ts              Typed reads off QC history and session shapes.
│  ├─ plotCap.ts                How many datastreams can be plotted.
│  ├─ rules.ts                  Vuetify form validation rules.
│  ├─ timeZone.ts               The chosen display time zone and wall-time conversion.
│  └─ time.ts                   Date formatting in that zone.
├─ router/                      vue-router setup, auth + workspace guards.
├─ models/, types/              TypeScript models and ambient declarations.
└─ testHooks.ts                 `window.__vbwTestHooks` for Playwright (gated on VITE_APP_E2E_HOOKS).
```

## State stores (Pinia)

Each store owns a slice of UI / domain state. Every cross-store dependency
goes one direction.

| Store                 | Responsibility                                                        |
|-----------------------|-----------------------------------------------------------------------|
| `workspaces.ts`       | Workspace list, current selection (persisted).                        |
| `hydroserver.ts`      | The `@hydroserver/client` instance + session state.                   |
| `user.ts`             | Logged-in user and auth state.                                         |
| `observations.ts`     | Fetch + cache observation windows per datastream.                     |
| `dataVisualization.ts`| Selected datastream, plotted streams, QC datastream, selectedData.    |
| `plotly.ts`           | Plot ref, edit history, redraw, `suppressedEchoSelection` sentinel.    |
| `qualifiers.ts`       | Result qualifier codes per workspace.                                 |
| `userInterface.ts`    | Drawer state (Select/Edit), persisted prefs, current view, `isPlotPreview`. |
| `operationParams.ts`  | Per-operation form inputs, persisted so they survive panel re-opens.  |
| `uiLayout.ts`         | Drawer widths, table heights: persisted UI geometry.                  |
| `workingCopies.ts`    | Working copy per managed datastream, keyed by its in-progress session.|
| `qcSession.ts`        | The open history's sessions, which one is current and which viewed, the saved-edits baseline, and the resume pointer. |
| `qcPreferences.ts`    | Persisted preferences: create-form processing level, display zone, data-points mode, range presets, source context. |
| `editResume.ts`       | The managed datastream to reopen after a reload (persisted).          |

The persisted stores use `pinia-plugin-persistedstate` with explicit
`storage: localStorage` and an explicit `paths` list. **Never** persist
ephemeral state (drawer open flags during a single session are fine; the
current plot ref or fetched observations are not; they belong in memory).

**Never persist a store that holds data.** Persisting deep-watches the
store's entire state on every change, not just the picked keys, so a store
holding series, records or selections walks the whole dataset each time
(with 400k points and a selection, every zoom stalled the page for
seconds). Put the preference in `qcPreferences` (or a store like
`editResume`) and expose its ref from the data store.

## Data flow: a QC edit

```
 ┌──────────────────────────┐
 │ User opens an op panel   │
 │ (e.g. ValueThreshold)    │
 └──────────────┬───────────┘
                ▼
 ┌──────────────────────────────────────┐
 │ Panel collects args                  │
 │ (e.g. { filters: [...], match })     │
 └──────────────┬───────────────────────┘
                ▼
 ┌──────────────────────────────────────┐
 │ useFilterDispatch                    │
 │   selectedSeries.data.dispatch(...)  │  ──►  qc-utils ObservationRecord
 └──────────────┬───────────────────────┘            · routes inline vs worker (calibration)
                │                                    · mutates typed arrays
                │                                    · appends HistoryItem
                ▼
 ┌──────────────────────────────────────┐
 │ plotly store: redraw()               │
 │   pushes new x / y into Plotly       │
 │   restyles selection / staging       │
 └──────────────────────────────────────┘
```

Invariants:

- **The UI never mutates typed arrays directly.** Every change goes through
  `ObservationRecord.dispatch` / `dispatchAction` / `dispatchFilter`. This
  is what makes the history replayable, the worker fast-path correct under
  SharedArrayBuffer, and the QC History export round-trip safe.
- **Selection is dispatch-driven.** When the user clicks or lassoes points,
  `useDataSelection` converts the Plotly event into a `SELECTION` dispatch,
  which appends a `HistoryItem`. Selection-consuming edits (Change Values,
  Interpolate, etc.) read from `history[length - 2].selected`.
- **`suppressedEchoSelection` exists for a reason.** Plotly emits
  `plotly_selected` events both for user gestures and for our programmatic
  `Plotly.restyle({ selectedpoints })` calls. The sentinel in `plotly.ts`
  drops the echo so we don't append a duplicate `SELECTION` entry.
- **The plot draws `seriesDatastreams`, not `plottedDatastreams` directly.**
  While editing it's `[edit target, its source, ...plotted]`; otherwise it's
  `plottedDatastreams` as-is. Dispatch only ever runs against
  `selectedSeries.data`, the edit target's series; without an edit target
  `selectedSeries` is undefined.

## Views and the shared plot

`VisualizeData.vue` renders two layouts, Select and Edit, and `userInterface`
holds which one is showing. A view is chrome only: `dataVisualization` owns the
edit target (`qcDatastreamId`), so switching views never touches the session,
the working copy or unsaved edits. Only `useEditEntry.leaveEdit` ends a
session, and `useLeaveSession` is the one place that decides whether an open
session may be left behind (see "Leaving a session").

Consequences of that split:

- The Edit layout stays mounted whenever an edit target is set, hidden with
  `v-show` while the Select layout shows. The open operation panel, its staged
  range and every panel's own state are component state, and a round trip
  through Select must not reset them.
- Both layouts share **one** `DataVisualization` instance, teleported into the
  active layout's plot host (`#qc-plot-host-select` / `#qc-plot-host-edit`).
  Moving the Plotly graph div keeps its zoom, its live `layout.shapes` and its
  WebGL traces; rebuilding it would drop all three. The teleport renders after
  this component mounts, since the target is resolved with
  `document.querySelector` and the hosts are still detached before then.
- `isPlotPreview` (Select view, nothing being edited) drives the plot's
  preview chrome. An edit target keeps the full plot in both views, so the
  Select view shows the same series, the session band and the Context control.
  The overview strip is the one piece kept to the Edit view.
  The flag only flips together with a rebuild (`setEditTarget` /
  `clearEditTarget`), so no extra redraw is needed for it.
- `PointsMenu` (the data points counter and menu) and `TimeRangeMenu` render in
  the Select view's card header (`VisualizeData.vue`) and, in the Edit view,
  in the `Plot` toolbar. The plot toolbar never holds them in the Select view.
- `PlotTools` (navigation tools, a divider, then box and lasso) fills the `Plot`
  toolbar wherever it shows. It drives the plot through `setDragMode`,
  `zoomAxesBy`, `resetAxes`, the fit helpers and the zoom history, and tracks
  the drag tool from `plotly_relayout`. Plotly's own modebar is on only in the
  Select preview, which has no toolbar (`createPlotlyOption`).

## Plotly integration

`src/utils/plotting/` is split by concern so each file has isolated mocks
in tests.

| File             | Concern                                                                |
|------------------|------------------------------------------------------------------------|
| `plotly.ts`      | Barrel over the modules below (`internal.ts` stays private).           |
| `events.ts`      | `plotly_click` / `plotly_relayout` / `mousemove` handlers.             |
| `relayout.ts`    | Debounced viewport recomputation, tick alignment.                      |
| `selected.ts`    | Translates Plotly selection events into a `SELECTION` dispatch.        |
| `staging.ts`     | Ghost-fill markers + drag-resizable stage shape (Add Points, Fill Gaps). |
| `shapes.ts`      | Composes `layout.shapes` by name so each writer keeps the others' shapes. |
| `interaction.ts` | High-level "user clicked a point" / "user dragged the stage" wiring.   |
| `operations.ts`  | Per-op redraw concerns (highlighting after a filter, fading after delete). |
| `zoom.ts`        | Synchronized multi-axis zoom + scroll-zoom handling.                   |
| `internal.ts`    | Shared private helpers (not exported through `plotly.ts`).             |

## qc-utils boundary

This app is the only in-tree consumer of `@uwrl/qc-utils`, but qc-utils
itself has zero Vue / Pinia / Plotly dependencies. The contract:

- The qc-app holds a `GraphSeries` per plotted datastream. The `data` field
  is an `ObservationRecord` from qc-utils.
- All editing happens via `series.data.dispatch(...)`. The app reads
  `dataX` / `dataY` only to hand them to Plotly via `redraw()`.
- Save / load uses `serializeHistory` / `parseHistory` / `applyHistory`. The
  app supplies the wall-clock window (begin/end of the current Plot range)
  on save and fetches the script's window on load.
- Performance routing (`shouldUseWorker`) is opt-in. The app calls
  `ensureCalibration()` on first idle so the first real op already has a
  decision. The `PerformanceCalibration` nav-rail entry exposes manual
  re-benchmark.

Side-stepping `dispatch` breaks undo / redo, breaks QC History export, and
silently breaks the worker fast-path. Don't.

## QC history / session service

Editing is persisted as a session DAG through the HydroServer QC API
(`/api/ogc/collections/quality-control-histories/items/{id}/sessions/{id}/operations`).

The API client itself lives in **`@hydroserver/client`**, split across three
SDK services on the `hs` instance: `qualityControlHistories`,
`qualityControlSessions` (with `commit`), and `qualityControlOperations`. They
are normal SDK services built on the shared `apiMethods` layer, so they inherit
the session auth (CSRF cookie -> `X-CSRFToken`, `credentials: 'include'`) and
the `ApiResponse` return shape: methods never throw on HTTP errors. Bodies are
camelCase (`by_alias`), and so are query parameters (`rangeStart`,
`managedDatastreamId`, `ancestorOf`, ...). A session's operations come from
their own endpoint: `withOperations` loads them for each session the editor
reads, and fails rather than show a session without them.

`src/services/qualityControl/` holds only the **app-side orchestration** that
composes those services with `@uwrl/qc-utils` and the datastream/observation
APIs: `createManagedDatastream`, the session lifecycle (`session.ts`),
`persistOperations`, `commitSession`, `reconstructSession`, `findHistory`, and
the `observationsBulkBody` serializer. `unwrap` bridges `ApiResponse` to the
thrown errors this glue surfaces. None of it is a transport; swapping the QC
client out is a `@hydroserver/client` change, not an app one.

**Edit entry.** The row Edit button on a source (`StartEditingFlow.vue`)
picks the managed datastream to edit and, through `useEditEntry()`, sets it
as the edit target and switches to the Edit view, resuming an in-progress
session, or opening the session-window step when one is needed. Session
window validity (inside the source's extent, no gap before or after
committed history) is a pure util, `utils/sessionWindow.ts`, used by the
session-window dialog. The same util builds the dialog's preset chips
(disabled with a reason when they break a rule) and the one-click fix on
its warning, which moves only the endpoint at fault. `startSession` only clamps the chosen window to the
source's extent (`clampSpecToSource`) as a backstop. Once editing, context refresh
(`refreshGraphSeriesArray`) never fetches the edit target: its data is
owned by the session (working copy, `startSession`, `viewSession`,
`resumeWorkingCopy`).

Two contract notes worth keeping in mind:

- **The backend stores the operation DAG as metadata only; it never replays
  operations.** The app applies ops locally (qc-utils), pushes the edited
  series to the managed datastream via `bulk-create` (replace mode over the
  session window), then calls `/commit`, which only records checksums and
  extends the history window. `/commit` verifies nothing; that is the
  client's job. Before pushing, `commit()` reads the source window's current
  `X-Checksum` and refuses to commit if it differs from the session's
  `sourceChecksum`. The managed-side check is not implemented yet.
- **Vocabulary differs across the boundary.** qc-utils serializes operations as
  `{ method, args }`; the QC API speaks `{ operationType, arguments, order }`.
  The enum values are identical, so `persistOperations`/`reconstructSession`
  rename the fields when crossing between qc-utils and the API.
- **Operation comments are part of the history, not app-side metadata.**
  `HistoryItem.comment` is authored in the operations panel, so it rides
  through `serializeHistory` into `persistOperations` and lands on the API's
  `comment` field, and exported QC History files carry it. Comments are the one
  part of a persisted operation that is patched in place, since they are
  written after the operation ran; everything else stays append-only. The API
  refuses updates on committed sessions, so the panel renders their comments
  read-only.
- **Sessions start/resume from the latest committed state, not the raw source.**
  Each commit replaces its window in the managed datastream, so the managed
  datastream carries every committed session, but only over the ranges those
  sessions covered. `loadLatestBase` builds a window's base from the managed
  datastream inside committed session windows and from the source everywhere
  else, so a window that reaches past the last commit still gets the new
  source data, and points deleted inside a committed range stay deleted.
  `startSession`/`reconstructSession` replay just the current session's own
  draft operations on top. `loadLatestBase` hands back a standalone record,
  not the observation store's cached record,
  so editing, resuming, and viewing a committed session never modify the
  store's cached records. The raw line stays unedited regardless of what a
  session does to its working copy.
- **A reload resumes from the last save, not from memory.** Only
  `qcSession.resumeDatastreamId` is persisted; on load the editor replots that
  datastream and re-runs `beginEditing`, which rebuilds the working copy from
  the server via `workingCopies.rebuild`. Edits made since the last save are
  not recoverable, so `useUnsavedChangesWarning` raises the browser's native
  confirmation while `hasUnsavedChanges` is true. A deliberate exit clears the
  pointer, so only an interrupted session reopens.
- **The editor and the Select-view plot share one working copy per managed
  datastream**, cached in `workingCopies` (`store/workingCopies.ts`). It is
  built on a copy of the base (`loadLatestBase`), never the observation
  store's cached record, so the raw
  datastream's cached observations are never edited. It is invalidated when
  the edit target is cleared (`dataVisualization.clearEditTarget`, which every
  exit reaches through `useEditEntry.leaveEdit`), on commit, when its session
  or managed datastream is deleted, and when a managed datastream other than
  the edit target stops being plotted; `resetState` clears every copy when the
  page unmounts or the workspace is reset. Switching to
  the Select view keeps the copy untouched, unsaved edits and all: it does not
  end the session. The next preview or resume rebuilds it from what was
  actually saved.
- **Editing never starts over saved draft operations without replaying
  them.** The save reconciles operations by position, so a base without the
  replayed draft would delete the server's operations on the next save.
  `startSession` resumes an existing in-progress session through
  `workingCopies.rebuild` like `beginEditing` does, and a resume whose rebuild
  is superseded (`null`) throws `ResumeSupersededError` instead of falling
  back to starting a session; the editor then returns to the Select view.
- **Viewing a past session replays its ancestor chain from the source.**
  The managed datastream carries every commit, so it cannot be the base for a
  historical view: replaying an older session's operations on top of it would
  reproduce the final state. `reconstructCommittedSession` instead fetches the
  ancestor closure (`ancestorOf`), loads the raw source once over the chain's
  windows, and replays the chain in **commit order** (`committedAt`, falling
  back to `createdAt`): committing is what writes observations into the
  managed datastream, so it is commit order, not authoring order, that decides
  what a later session built on. Each session replays on the base its own
  window had when it was edited (`composeBase`: the simulated managed data
  where an earlier session committed, source elsewhere), and its result then
  replaces its window in the simulated managed data (`replaceWindow`), as a
  commit does. Operations replay against array indices, so any other base
  would misalign a session's selections and corrupt the result silently.
  The panel then shows just the viewed session's own operations; the
  ancestors produced the data, but the history is about what this session
  did.
- **Operations are attributed by the server.** Every `QCOperation` carries a
  `created_by`, stamped from the authenticated user on create, and the
  response resolves a deleted account to a placeholder contact rather than
  null. `reconstructSession`/`reconstructCommittedSession` map it onto
  `HistoryItem.performedBy` (name, falling back to email), shown in a row's
  expanded detail rather than on the row itself so the collapsed list stays
  scannable. It is never sent back: the field is
  provenance, not input. Operations applied in the current session show no
  attribution until they are saved and reloaded. Comments have no author of
  their own (`comment` is a plain nullable column that can be rewritten
  later), so "who wrote this note" is a pending backend ask.
- **A commit is terminal.** The API rejects updating, adding operations to,
  or re-committing a committed session, and its PATCH body carries only
  `description`. Continuing work after a commit means starting a new session;
  the backend links it to every committed session its window overlaps, which
  is how the DAG gets built.
- **Only an in-progress session can be deleted.** A committed session's edits
  are already on the managed datastream, and deleting the session would not
  roll them back, so the API refuses it. `StartEditingDialog.vue` only offers
  the trash icon on the in-progress session, and
  `useManagedDatastreams().deleteSession()` removes it. An in-progress session
  never has dependents, since new sessions only depend on committed ones.
  Reopening the most recent commit
  is a pending backend ask (see the TODO in `store/qcSession.ts`) and needs
  more than lifting the status guard, since a commit also writes observations
  to the managed datastream and rolls the history's checksum and extent
  forward.

Tests stub the three services with `makeQcFake()` (a stateful in-memory double
under `services/qualityControl/__tests__/` that returns
`{ histories, sessions, operations }`); the production client lives in the
package, not the app.

**Permission gating.** QC editing writes to the source datastream's workspace
(creates the managed datastream, pushes observations), so the editor's entry
points are gated on the signed-in user's workspace role via
`useWorkspacePermissions()`, which checks what the API enforces for each
step: datastream edit for sessions and Save, plus observation create for
Commit, plus datastream create for the create form. A collaborator without
them sees disabled controls with an explanation instead of a mid-flow 403,
and each workspace's role is marked on the picker. The role rides along on the
`Workspace` object (`collaboratorRole.permissions`; owners have a null role;
admins override), so no extra request is needed.

**History snapshots.** A snapshot is a session's state at one operation,
plotted as an extra comparison line. `useHistorySnapshots()` drives it;
`buildSnapshotRecord()` builds the record by replaying `0..k`, delegating
committed sessions to `reconstructCommittedSession(..., opLimit)` and
replaying the live record for the in-progress one so unsaved drafts count.

Three constraints shape the implementation:

- **Window.** The base is always the session chain's own window, never the
  plot's time range. Operations replay against array indices, so a different
  base window misaligns the replay. A snapshot is therefore frozen at
  creation and never refetched.
- **Record isolation.** `useObservationStore.fetchObservationsInRange` hands
  back one shared `ObservationRecord` per datastream, the one the plot draws,
  and the replay mutates whatever it is given. Snapshots and working copies
  build on `fetchDetachedRecord`, which fills the same cache through the same
  queue but constructs a record of its own, so a build never disturbs the
  plot's series or a previous snapshot.
- **Identity.** Snapshots ride in `plottedDatastreams` under the synthetic id
  `snap:<sessionId>:<opIndex>` so legend rendering, colour assignment,
  visibility and reorder work unchanged. `isSnapshotId()` guards the paths
  that would otherwise treat one as real: `refreshGraphSeriesArray` skips its
  fetch, `clearEditTarget` drops them when the editor closes, and
  the share encoder keeps them out of `ds` (they use their own `snap` key, so
  the `h`/`ya` bitmask indices over the plotted list still hold).

## Routing and auth

vue-router 5, two routes (Home, Workspaces). Guards run on every navigation,
in this order:

- **`hasAuthGuard`**: redirects unauthenticated users to the backend's
  `/accounts/login/` page on the same origin, with the intended QC
  destination as the return path.
- **`hasWorkspaceGuard`**: redirects users without a selected workspace
  to `/workspaces`. The picker itself sends a user who already has one on to
  the page they asked for.
- **`leaveSessionGuard`**: a change of page ends an open edit session, so it
  runs the leave flow and cancels the navigation if the user stays. It is
  the last guard, so it runs after the redirects above and a navigation they
  send back to the editor never asks. Asking first could end the session for
  a navigation that lands back in the editor.

The page title and meta tags update in `afterEach` (`updateHead`), so a
cancelled navigation leaves them as they were. From
asking the user until its navigation lands, `leaveSessionGuard` holds
`isLeavingPage` (`router/navigationState.ts`; `afterEach` clears it), and
the editor's URL writer waits: a route replace then would cancel the
navigation being answered for.

The nav rail's "Edit" entry is enabled only while an edit target is set: it
returns to the open editor and never picks one itself. Its tooltip says so,
and when the entry is disabled it says how to enable it.

The rail is the design system's `HsNavRail` inside a permanent Vuetify
drawer. Time zone, Performance, Workspaces and Log out are
`HsNavRailButton`s in its footer slot; the first two are `v-menu` activators.
At or under `HS_NAV_RAIL_NARROW_MAX_WIDTH` (700px) the rail becomes a row
across the top of the page and the drawer moves to `location="top"`.

## Leaving a session

A user never leaves an edit session without choosing to, and the choice says
what happens to the work. `useLeaveSession.requestLeave()` decides which of
four situations applies and shows the matching prompt; `LeaveSessionDialog`,
mounted once in `App.vue`, renders it, and the caller proceeds only when the
promise resolves true.

| Situation | Prompt | What it does |
|---|---|---|
| Unsaved edits | Save and close / Discard changes and close / Cancel | Save writes a draft to the in-progress session, and is disabled with no session open. Discarding that empties the session falls through to the next row. |
| The session holds nothing at all | Keep session / Discard session / Cancel | Discard deletes it with `useManagedDatastreams().deleteSession`. A failed delete keeps the user in the session. |
| Everything saved | Close / Cancel | Nothing. The session stays in progress. |
| Nothing being edited, or committed history being viewed | none | Leaves silently. |

The unsaved signal comes from `useEditSession`, whose saved-edits baseline
lives in the `qcSession` store; whether the session holds any operations at
all comes from `qcSession.hasSessionOperations`, which reads the server's
operations plus anything saved since. Neither is a guess about the UI.

Every exit routes through it: the editor footer's **Close** and the nav rail's
Home and Log out via `useEditEntry.closeEditor()`, the row Edit button on
another datastream via `enterEdit`, and in-app navigation (including the
workspace switch) via `leaveSessionGuard`. When the row Edit flow picks a
different target, `StartEditingFlow` asks through `closeEditor()` right at the
pick, before the window step or a create step opens, rather than waiting for
`enterEdit`. Asking later reads as a question about the new session, and a
create cancelled late would leave an orphan datastream and its QC history on
the server. Keeping the session returns to the chooser. The prompt names the
datastream being left (`LeavePrompt.datastreamName`). While an answer is being carried out, a second exit
request is refused rather than resolved by work the user did not answer for.
Cancelling leaves the user exactly where they were, zoom, staged band and
unsaved edits intact. The native `beforeunload` prompt still covers a reload
or a closed tab, with the browser's own wording.

Auth itself is delegated to HydroServer's Django AllAuth setup; the app
keeps no credentials of its own. The browser holds a session cookie.

## Cross-origin isolation

COOP/COEP are on by default. `vite.config.ts` sets
`Cross-Origin-Opener-Policy: same-origin` and
`Cross-Origin-Embedder-Policy: require-corp` so `SharedArrayBuffer` is
available for the qc-utils worker pool. The trade-off is that any
cross-origin response without `Cross-Origin-Resource-Policy` gets blocked,
so older HydroServer deployments that don't yet serve CORP headers need
`VITE_APP_DISABLE_COOP=1` to drop the headers. When SAB is unavailable
the worker layer falls back to inline kernels, so the app keeps working
either way (just slower on large edits).

## Design system conventions

The app follows `packages/design-system` (see its `CONVENTIONS.md`).
`src/__tests__/designSystemConventions.spec.ts` enforces the rules below.

- **Buttons** use a role alias: `v-btn-page-action` (green, the one action
  that most advances the page: Commit, Open editor, New session),
  `v-btn-dialog-action` (blue: Save, Apply, dialog submit),
  `v-btn-destructive` (solid red: Discard, Delete), `v-btn-cancel` and
  `v-btn-icon`. Roles set color, variant and shape, so do not repeat them. Set a `size`
  where the layout needs one, as on `v-btn-icon` in dense rows. Any other button (toggles, row actions,
  menu triggers) stays a plain `v-btn`. There is no `v-btn-primary`.
- **Color** is a Vuetify theme role (`color="primary"`, `bg-surface-muted`)
  or an `--hs-*` token. No hex or `rgb()`/`rgba()` literals (use `rgba(var(--v-theme-<role>), x)`;
  Plotly gets `themeRgba`/`themeHex` from `utils/plotting/themeColor.ts`, which read the shared
  Vuetify instance and throw on an unknown role) and no palette names such as `teal`, `grey` or
  `white`. On a colored surface, let Vuetify pick the `on-<role>` color or name it. Selection
  stays red (`error`).
- **Plot colors** are not theme roles. `COLORS`, `LABEL_COLORS`,
  `QUALIFIER_COLORS` and the source-context colors in
  `utils/plotting/options.ts` read from `hsDataVizColors`.
- **Type** uses the `typography.css` recipes: `hs-heading`, `hs-subheading`,
  `hs-title`, `hs-label`, `hs-text-sm` and `hs-text-md`, plus `hs-font-data`
  for IDs, timestamps and values. MD3 `text-*-*` classes are not used.
- **Radius** comes from `--hs-radius-*` (`sm`, `md`, `lg`, `xl`, `pill`),
  never a px literal. Spacing (`padding`, `margin`, `gap`) uses
  `--hs-space-*`, never a px or rem literal.
- **Menus and popovers** put `qc-popover` on their card or list (hairline
  border, `--hs-radius-lg`, `--hs-shadow-popover`). **Toasts** use
  `content-class="qc-toast"` on a `surface` snackbar with a
  `qc-toast__stripe` in the message's role. Both live in
  `styles/global.scss`.
- **Dialog headers** use `components/base/DialogHeader.vue` (tonal icon
  avatar, `hs-heading` title, muted subtitle, no close X). The body below
  it lines up with `px-6`.
- **Form fields** name themselves with the `label` prop; no label element
  above a field. A sentence prompt above a field is fine; when it is the
  field's only name, tie it to the field with `aria-labelledby`.
  `DatePickerField` takes a `label` that names the date input and, with
  " time" added, the time input.

## See also

- [README](../README.md): quick start, config, scripts
- [ONBOARDING.md](./ONBOARDING.md): first-day setup checklist + doc gaps
- [DEPLOYMENT.md](./DEPLOYMENT.md): infrastructure, operations, upgrades
- [API_REFERENCE.md](./API_REFERENCE.md): store / composable / util surfaces, REST integration
- [PERFORMANCE.md](./PERFORMANCE.md): performance characteristics and scaling
- [QUALITY.md](./QUALITY.md): testing posture, code quality, tech debt
- [USER_GUIDE.md](./USER_GUIDE.md): operator-facing feature walkthrough
