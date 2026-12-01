# End-to-end test coverage

What the automated browser tests (Playwright, `e2e/`) check, written for
acceptance testing. Use it to decide what you can skip and what still needs
a person.

For how to run and write the tests, see [TESTING.md](./TESTING.md).

---

## How these tests run

Read this first. It sets the limits on everything below.

- **The backend is faked.** Every spec except the live golden path
  answers HydroServer requests with canned data in the browser. They
  prove the app sends the right request and handles the answer, not that
  the server stores it, enforces permissions or copes with real data.
- **Browser and screen.** All specs run in desktop Chrome at 1280 x 720,
  and a few also at 1440 wide or on a narrow screen. Firefox runs only
  `smoke`, `navigation`, `all-operations` and `submit`. Safari, Edge and
  mobile devices are not tested.
- **No login.** The tests start already signed in.
- **Small test data.** The fixture datastreams hold about 120 points each,
  so the tests say nothing about speed on large datastreams.
- **When they run.** On every pull request in CI (`QC App E2E` job). A
  change that breaks one of these checks does not get merged.
- **Operation math is in the unit tests.** The specs below confirm that each
  filter and edit runs, selects or changes points and is recorded in
  history. The exact results of each operation are checked in `qc-utils`
  (`src/utils/plotting/__tests__/operation-cores.spec.ts`).

---

## Covered: safe to skip

Each bullet is one or more tests. The file is in brackets.

### Starting the app and moving around

- The app loads and opens the editor without a network connection. [`smoke`]
- A new browser is sent to the workspace picker, picking a workspace opens
  Home, and the current workspace offers Continue. [`navigation`]
- The Edit item in the side rail is disabled outside the editor and says
  why on hover. [`navigation`]
- The Workspaces, Time zone and Performance buttons show their tooltips
  and open their menus beside the button. The logo stays in the rail
  header. [`navigation`]
- On a narrow screen the rail becomes a row, logo first, footer last.
  [`navigation`]

### Finding and plotting datastreams (Select view)

- The site filter: typing a site shows it on the Site badge, case does not
  matter, ticking a site writes it into the search, and a site that matches
  nothing empties the table. [`select-filter-bar`]
- "Plotted only" shows just the plotted rows. [`select-filter-bar`]
- The plot source chooser lists a raw datastream and its managed version,
  plots only the one you pick, reopens with your choice and can be
  cleared. [`plot-source-dialog`]
- Time range presets plot data that is years old. A date field you leave
  alone keeps the preset. The range can be set from the plot header, and
  before anything is plotted. [`time-range`]
- An empty time window shows a hint to widen the range. [`time-range`]

### Starting, switching and leaving a QC session

- Creating a managed datastream sends the fields you entered and moves on
  to the session window step. A missing description blocks it.
  [`create-managed-datastream`]
- The session window step fills in a valid window, blocks an invalid one,
  and offers presets and a one-click fix. [`edit-selection`]
- A new session's window starts where the committed history ends, with the
  "Since commit" preset picked. [`session-start`]
- After a commit, the next session starts from the source row's Edit.
  While a session is in progress, the chooser says why a new one can't
  start and offers Continue. [`session-start`]
- The editor opens zoomed to the session window and draws the source and
  any plotted datastreams around it. Changing the Context range keeps your
  zoom. [`edit-selection`]
- Box select works in the editor, and Clear removes the selection.
  [`edit-selection`]
- A saved draft is replayed when a session is reopened, and the raw data
  can be plotted beside the working copy without being edited.
  [`managed-preview`]
- Reloading the page mid-load keeps the link and reopens the editor.
  [`reload-editor`]
- Going back to the Select view while editing keeps unsaved edits, the
  zoom, a staged range and the link, and leads back to the editor.
  [`select-while-editing`]
- Close on the edited row ends the session, and Clear plot closes it and
  unplots everything. [`select-while-editing`]
- The session list opens a session from the keyboard, asks before you
  open another session over unsaved edits, and shows Save, Discard and
  Commit on one row. A committed session shows them disabled.
  [`session-list`]
- Leaving a session asks the right question in each case: keep or discard
  an untouched session, save or discard unsaved edits, only confirm a
  fully saved one, and nothing when viewing committed history. Cancel
  stays put. [`leave-session`]
- The Home logo, switching workspace, logging out and editing another
  datastream all ask before leaving a session. [`leave-session`,
  `navigation`]

### Filters (finding points)

Each filter runs and selects points.

- Value threshold, including "match all" and replacing an earlier filter.
  [`filter-value-threshold`]
- Change threshold. [`filter-change`]
- Rate of change. [`filter-rate-of-change`]
- Find gaps finds the gap in the test data. [`filter-gaps`]
- Persistence flags a run of repeated values. [`filter-persistence`]
- Datetime range selects the default window when opened.
  [`filter-datetime-range`]
- Filtering within a selection keeps only matches inside it.
  [`filter-within-selection`]
- The optional date range on a filter appears only when it applies, can
  be closed, and is remembered after a reload. [`filter-range-toggle`]

### Edits (changing data)

Each edit runs on the selection and is recorded in history.

- Change values: add to the values, or set them to a constant.
  [`edit-change-values`]
- Delete points. [`edit-delete-points`]
- Interpolate. [`edit-interpolate`]
- Drift correction. [`edit-drift-correction`]
- Shift datetimes, including a month shift in a chosen time zone.
  [`edit-shift-datetimes`]
- Add points, one or several rows. [`edit-add-points`]
- Fill gaps, and refusing a step that would add too many points.
  [`edit-fill-gaps`]
- Every filter and edit, one after another in one session.
  [`all-operations`]

### History, saving and committing

- Undo and redo from the toolbar and from a history entry, and showing an
  entry's arguments. The history column fits at 1440 wide. [`history`]
- An edit's details list the times of the points it changed, and clicking
  the selection step highlights those points again. [`history`]
- Save is enabled only when there is something to save. A save after the
  login expired says so and keeps the edits. [`submit`]
- Commit is disabled while an earlier step is previewed, and a commit
  sends the full replacement data. [`submit`]
- Exporting the QC history saves the window and every operation.
  [`qc-history`]

### The plot

- The plot fills its space and the toolbar stays on one row. [`plot-layout`]
- The right column folds Plotted datastreams while an operation is open,
  and the split between history and the form can be dragged and is kept.
  [`plot-layout`]
- Fit Y fits the points on screen, and fitting X twice keeps the range.
  [`fit-y`]
- The datastream being edited is never cut off by the Y range.
  [`editor-y-range`]
- A datastream with no expected time spacing is drawn as points only.
  [`plot-no-intended-spacing`]
- The data points setting: auto shows a live count, manual turns markers on
  and off, and the threshold has a minimum of 100. [`tooltip-threshold`]
- Locking a y axis makes it pan with the primary axis, and double-clicking
  the axis of the same variable takes the primary axis's scale.
  [`axis-lock`]
- Times on the plot and in the editor follow the chosen time zone, and the
  choice is kept. [`time-zone`]
- A long zone label such as UTC+09:00 does not hide the time in date
  fields. [`time-zone`]
- Across the end of daylight saving, a fixed UTC offset keeps one label and
  one clock, where the browser's zone switches from MDT to MST.
  [`daylight-saving`]

### The data table

- Only editable cells look editable. [`data-table`]
- Running an operation drops edits typed into the table, and the selection
  survives switching to the table and back. [`data-table`]

### Sharing a link

- The page link records the view, the edited datastream, the tab, the zoom
  (including each Y axis), the data points setting, hidden lines and the
  search. Opening the link restores them. [`share-url`]
- Reset axes after opening a zoomed link returns to the full data.
  [`share-url`]

### Smaller layout checks

- The date picker dialog opens at full width. [`date-picker-dialog`]
- A long operation description is cut short and its close button stays
  visible. [`operation-panel-header`]

---

## Not covered: still needs a person

- **Anything that depends on the real server.** Signing in, permissions
  per workspace, saves and commits actually landing in the database,
  several people working on the same datastream, and server errors other
  than an expired login.
- **Real data.** Large datastreams, years of data and speed. The tests use
  small fixtures.
- **Correct results on real data.** Spot-check that filters and edits give
  sensible results on real datastreams.
- **Browsers and devices.** Firefox beyond the four specs above, Safari,
  Edge, tablets and phones, and screen sizes other than those listed.
- **How it looks.** There are no screenshot comparisons, so colors,
  spacing and overall polish need a look.
- **Result qualifiers.** The qualifier tools are turned off until the
  backend supports them (see [QUALITY.md](./QUALITY.md)).

---

## Off by default

These run only when asked for, so do not count them as covered.

- **Live golden path** (`qc-golden-path`): filter, edit, save and commit
  against a real HydroServer. Needs `E2E_LIVE=1` and test account
  details.
- **Docs screenshots** (`screenshots`): regenerates the images in
  `docs/images/`. It checks nothing. Needs `CAPTURE_SCREENSHOTS=1`.

---

## Asking for more tests

If you find yourself checking the same thing by hand on every release,
send it to the QC app team as a short scenario: what you click and what
you expect to see. Anything on the covered list that you still find broken
is worth reporting too, since it means a test is missing a case.

---

## Keeping this page current

When a spec is added, removed or changes what it checks, update the
matching section here in the same pull request.
