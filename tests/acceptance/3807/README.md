# Acceptance tests for #3807: the app's 3D view draws maps, insets, arrangements and overlays, and takes the session's rate

Written first, blind, from issue #3807 (its opening, `Runs on:`, Scope, six acceptance criteria and Proof line; it has
no comments), the design sections it links and the base commit `85163f49e1` ("Merge pull request #5800 …", main), by a
job that never saw an implementation, a plan for one or another agent's notes; no other worktree, branch, pull request
or session was read. The issue was written on #3760's head (`338f982df`); this suite reads the base as it is now and
says, per criterion, what the base does (`BASE-FAILURE.txt`). The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one test a document the
criteria name, and one for each planted wrong program. The test files carry no comments (AGENTS.md); what they would
say is here.

This suite extends #3517's (`tests/acceptance/3517/`) and imports its `helpers.ts`: the app's window through
`deep-app --canvas`, a hub in a temporary home, `deep show --snap` as render-back's frame, `canvas.user` calls made as
the app, `replies`, `slots[].t`, `reasons`, the GPU lease, the PNG reader and the pixel hash. Its README says how each
was chosen; nothing of it is copied here.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-map.test.ts` | `#3807.f2f02eb9` | a box whose material's base color is a checker map, in the app's window, its slot captured |
| `ac2-inset.test.ts` | `#3807.6eccf98b` | a panel with an inset, in the app's window, as shipped and under its plant |
| `ac3-arrange-overlays.test.ts` | `#3807.8a35bd40` | a document with `arrange@1`, one with `overlay.view@1` and one with `overlay.frame@1`, each in the app's window |
| `ac4-rate.test.ts` | `#3807.c8e185c3` | a sliding box, the session's rate set to 2 and a seek to 0, as shipped and under its plant |
| `ac5-moving-text.test.ts` | `#3807.1ab3525e` | a word sliding over a box, the session paused at 4 s, as shipped and under its plant |
| `ac6-view-count.test.ts` | `#3807.c0fb8367` | the kept count's refused documents, and `node scripts/view-count.mjs` on the checkout |
| `helpers.ts` | | the criterion tags, the doc IDs, the proof folder, a still document staged and shown in the app, and the two comparisons with render-back's frame |
| `fixtures/` | | the documents and the checker image (Fixtures, below) |
| `lane.json` | | the folder runs alone (`shared: the GPU`) |
| `BASE-FAILURE.txt` | | what each file read at the base |

## What was read

- The issue, live (`gh issue view 3807 --repo windoliver/deepbuild`).
- `docs/canvas-primitives.md` (`node scripts/design-section.mjs --issue 3807`): Draw path: GPUI or the GPU layer;
  Render-back; Transport (the run-time `rate: rational = 1`, preview only).
- `tests/acceptance/3517/` (README, `helpers.ts`, the test files), whose surfaces this suite uses as they are.
- At the base, for surfaces and facts, never for an expected value: `crates/deep-app/src/scene_view.rs` (`HOSTED`,
  `lacks`, `dressed`, `load`, `evaluated`, `undrawn`, `Session`, `SceneView::steer`), `scene_view/painter.rs` (an
  inset's picture, a 3D layer's 2D items), `canvas_fixture.rs` (the scenario keys, the report, `DEEP_CANVAS_PLANT`,
  `count`), `show.rs` (`took`); `crates/deep-canvas/src/scope.rs` (`control`: `playhead`, and a control it doesn't
  know, which changes nothing); `crates/deep-canvas-scene3d/src/inset.rs` and `inset/schema.rs`, `views.rs` (a view
  overlay's place), `light.rs` (`map_uses`); `crates/deep-canvas-motion/src/arrange.rs` (the relations);
  `crates/deep-show/src/over3d.rs` and `hub.rs` (`arranged`: render-back draws an arranged item where its session
  solved it), `probe.rs` (`gpu_drawn_back_3d`, render-back's 3D frame), `frames.rs` (`eval`'s pixels); `scripts/view-count.mjs`, `crates/deep-app/view-count.json`, `scripts/proof-change.mjs` (`criterionId`),
  `scripts/benchmark.mjs`.
- Prior suites, for shapes only (nothing imported but #3517's helpers): #1729's (a material's map and its asset entry),
  #506's (an inset set into a face, a view overlay), #298's and #378's `anchored.json` (an `overlay.frame@1` with an
  anchor), #1732's (`arrange@1` and its relations).

## What the base does

Read at `85163f49e1`, and seen on the base's run (`BASE-FAILURE.txt`):

- **Maps.** `evaluated` refuses a frame whose solids sample a map no inset pictures: `feature_absent: maps`.
- **Insets.** `load` refuses only what `inset::refusals` names (too many projected insets, a nested view), and the
  painter rasters each inset's picture with the 2D renderer and hands it to the frame. The issue's `feature_absent:
  insets`, read on #3760's head, is gone at this base.
- **`arrange@1`, `overlay.view@1`, `overlay.frame@1`** are refused by kind (`HOSTED`): `feature_absent: <kind>`.
- **Render-back's frame of the three.** `deep show --snap` draws a 3D document through the hub's `shown3d` (the 3D
  frame and its insets) with its 2D items laid over (`gpu_drawn_back_3d` in `deep-show/src/probe.rs`). It draws the
  crate on the floor where `arrange@1` puts it; it draws no view overlay; and it draws an overlay frame's `frame@1`
  as a 2D item at its own box, the window's top left, not pinned to the anchor. Only `over3d.rs`'s `frame3d` draws
  view overlays and anchored frames, and it is reached through the hub's `eval` with `pixels`, export and `view3d`,
  not through `deep show`. Probed once (not kept): `eval` with `pixels` at 640 × 480 draws the view overlay, leaves
  the crate floating, and draws the tag at twice its anchor's place in px, off the frame. So at the base render-back's
  frame of `view-overlay.json` and of `overlay-frame.json` is its frame of the same document without the overlay.
- **Rate.** The canvas core's scope takes `playhead` (a value pauses the transport there, `null` plays on) and ignores
  any control it doesn't know, `rate` among them, changing nothing. The view's clock runs at 1.
- **A 3D layer's 2D items** are evaluated at the time of the frame the view draws (`draw_items` takes the motion state
  at `t`).
- **The count** keeps 13 refused documents; `scripts/view-count.mjs` builds the app's fixture build on macOS only.

## Run them

```sh
npm ci                                                     # once, if node_modules is missing
node scripts/throttle.mjs build --wait 60 -- npm run build --workspaces --if-present
node node_modules/typescript/bin/tsc -p tests/acceptance/3807/tsconfig.json
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3807 \
  --no-file-parallelism --silent=false --reporter=verbose --testTimeout=3600000
```

The verbose reporter prints each skipped test's note, which is where `BLOCKED` and `INCONCLUSIVE` are said; a run
whose tests all skip exits 0 and proves nothing. `PATH` only needs the line where cargo isn't on it already. The
builds are #3517's: each file but `ac6` builds the app's `canvas-fixture` build, `deep-show` and `deep-hook` once
(#3517's `useApp` and `hubShowing`), into the checkout's own `target/`; `ac6`'s check builds the app itself.

Each test starts hubs of its own under `/tmp/dh3517-*` (#3517's `tempDir`) with `HOME` there, so the real
`~/.deepbuild` is never touched, and stops them by PID. The app's window opens on this Mac's screen, not focused, for 5
to 8 s each run, and once a file for a third of a second to read the display's scale. The proof (the issue's Proof
line) is written to `$TMPDIR/deep-3807-proof/`, rewritten on each run and never read back: render-back's frame of
each document, the slot's and the window's frame beside it, each report; the tests also print it as lines starting
`PROOF #3807`, with each pixel hash. Nothing in it is personal.

## The surface under test

The issue names the surfaces: the real app, render-back, the session's rate, the count. The tests go through them end
to end. What #3517 fixed is used as it is; what this job chose is marked *(chosen)*.

### Used as the base and #3517 have them

- **The hub**, **`deep show --doc <doc ID> --document <file> [--t <n>s] --size <w>x<h> --snap --json`** and its first
  snapshot as **render-back's frame**, **`canvas.drawn`** as the app, the hub's evidence store holding a document's
  assets (`hubShowing(placed, kept)`), as #3517's README says.
- **`canvas.user`** as the app: `{"call": "input", "panel", "event"}` with `{"type": "control", "control":
  "playhead", "value": <flicks> | null}`; each result handed to the app's fixture untouched (`replies`).
- **`deep-app --canvas <scenario.json>`** in a `canvas-fixture` build: `evidence`, `window`, `decode_ms: 0`, `run_ms`,
  `revisions`, `replies`, `capture_ms`, `out`; of the report, `scale`, each frame's `at_ms`, `slots[] {layer,
  frame_seq, t, pixels}`, `reasons` and `capture` (the window as the compositor received it).
- **`node scripts/view-count.mjs`** and **`crates/deep-app/view-count.json`**, #3517's.

### Fixed with the task, for the work to build

- **The session's rate** *(chosen)*: an input entry on the panel's view controls, `{"type": "control", "control":
  "rate", "value": 2}`, made as the app through `canvas.user` like the playhead's. Its result is handed to the app's
  fixture untouched (`replies`); no test reads what in it carries the rate to the view, which is the work's to settle.
  A seek is the base's playhead control: `value: 0` pauses the transport at 0, and `value: null` plays on from there.

### Planted programs *(chosen: the names, and what each does)*

Each is selected by `DEEP_CANVAS_PLANT=<name>`, read only in a `canvas-fixture` build
(`crates/deep-app/src/canvas_fixture.rs`), as #3517's are. Each is the shipped program but for the one thing it names.

| Name | The wrong program | Criterion |
|---|---|---|
| `leaves_insets_out` | The view draws a document's frame with every inset's picture left out: each inset's window draws as the face it is set into would without it, and nothing else changes. It paints a frame from a slot, and reports no reason | 2 |
| `ignores_the_rate` | The view plays the session's time at rate 1 whatever rate the session's replies carry: a seek and a pause reach it, the rate never does. `slots[].t` is the time it drew at | 4 |
| `draws_items_at_zero` | The view draws a 3D layer's 2D items as they stand at t = 0, the issue's "a still at t = 0", while its 3D frame is drawn at the view's time. It paints the frame from a slot and the items over it, and reports no reason | 5 |

Criterion 4 names its planted view. Criteria 2 and 5 name none, and the base already passes their tests (`What the
base does`; `BASE-FAILURE.txt`), so each has the planted twin above, which fails there because the base has no such
plant. Criteria 1, 3 and 6 fail on the merge base and need no plant. Criterion 4's plant test passes on the merge
base, whose view ignores the rate as the plant does; its first test fails there.

## Fixtures

Writers' payloads for `deep show` (no `id`, no `layers`, no item `layer`), in the shapes #3517's, #1729's, #506's,
#298's and #1732's documents use. Every one has an opaque sky or ground, so a slot's premultiplied bytes are its
straight ones. Each is a `.json` file under `tests/acceptance/`, so `scripts/view-count.mjs` counts it, as #3517's
fixtures are counted.

| File | Document |
|---|---|
| `map-box.json`, `checker.png` | 320 × 240, still: a box turned 30° toward the camera, unlit white, its material's `maps.base_color` the 16 × 16 px checker image (red and yellow blocks of 4 px, made by this job), listed in `assets` by its hash; the image is put in the hub's evidence store |
| `inset-panel.json` | 320 × 240, still: a dark panel turned 20°, an `inset@1` on its front face (2.8 × 1.6 m at 100 px a metre) whose content is a ground in `ground` and a block in `ink` (the base's look paints them white and graphite) |
| `arranged-crate.json` | 320 × 240, still: a green floor and a red crate written floating 1.5 m above it, and an `arrange@1` with `crate on floor` |
| `view-overlay.json` | 320 × 240, still: a red box and a blue post on a grey ground from the front, and an `overlay.view@1` from a second camera above them, at 0.4 × 0.4 of the safe frame in the bottom-right corner, bordered in `ink` |
| `overlay-frame.json` | 320 × 240, still: a red box on a grey ground, and an `overlay.frame@1` pinning a 48 × 32 px `frame@1` (a ground in `ink`, a block in `accent`) to the box's top right front corner |
| `rate-box.json` | 320 × 240, 10 s: a red box that slides from x = −3 to 3 over 0 to 5 s, rests at 3 from 5 to 7 s, and slides back to −3 by 10 s |
| `moving-text.json` | 480 × 360, 8 s: #3517's word over a box, its `at.pos[0]` sliding from 40 to 280 px over 8 s |

A document shows on a panel of its own size in points, and the app's window is that size, so the layer's place is the
whole window and its slot is the document's size times the display's scale. Render-back is asked for at that size.

## Criteria to tests

IDs are `#3807.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed and whitespace collapsed
(`criterionId` in `scripts/proof-change.mjs`). Every test's name starts with its criterion's tag.

| Criterion | File (tests) | What it asserts | Fails on |
|---|---|---|---|
| AC1 `#3807.f2f02eb9` In the real app a document whose box samples a base-color map is painted from a GPU-layer slot, equal by pixel hash to render-back's frame. On the merge base the layer shows `feature_absent: maps` | `ac1-map.test.ts` (1) | Some frame's `slots` holds the box's layer; the captured slot's bytes hash to render-back's frame of that revision | The merge base, which paints no slot; the failure gives what the panel painted in the layer's place, `"feature_absent: maps"` |
| AC2 `#3807.6eccf98b` A document with an inset is painted, equal by pixel hash to render-back's frame. On the merge base the layer shows `feature_absent: insets` | `ac2-inset.test.ts` (1 + 1 plant) | The captured window's frame hashes to render-back's frame. Under the plant the one finding is a frame that differs, with the layer painted | `leaves_insets_out`. The merge base passes the first test (What the base does) |
| AC3 `#3807.8a35bd40` A document with `arrange@1`, one with `overlay.view@1` and one with `overlay.frame@1` are each painted, equal by pixel hash to render-back's frame | `ac3-arrange-overlays.test.ts` (3) | For each document, render-back's frame is not its frame of the same document without the item of that kind (`arrangement`, `from-above`, `tag`), and the captured window's frame hashes to render-back's frame | The merge base, which paints `feature_absent: <kind>` in each layer's place; and, for the two overlays, whose render-back draws nothing of them (`BLOCKED` in the failure, Readings) |
| AC4 `#3807.c8e185c3` With the session's rate at 2, the frame on screen 3 s after a seek to 0 is the frame at 6 s. A planted view that ignores the rate fails, naming both times | `ac4-rate.test.ts` (1 + 1 plant) | The rate's, the seek's and the play's replies handed to the app at 0.5 s, 1 s and 1 s; the slot captured at 4 s hashes to render-back's frame at 6 s. Under the plant the one failure names the session's time, 6 s in flicks and seconds, and the time the frame on screen was evaluated at | The merge base, which has no rate; `ignores_the_rate` |
| AC5 `#3807.1ab3525e` A 3D document whose text item moves is painted with the text within 0.5 px of where render-back draws it at that time | `ac5-moving-text.test.ts` (1 + 1 plant) | Render-back's frame at 4 s holds the word; the layer is painted from a slot; the window's capture holds the word, and the two ink centres are within 0.5 px in x and in y. Under the plant they are more than 0.5 px apart | `draws_items_at_zero`. The merge base passes the first test (What the base does) |
| AC6 `#3807.c0fb8367` The kept count's refused documents fall below 13, and `node scripts/view-count.mjs` passes | `ac6-view-count.test.ts` (1) | `crates/deep-app/view-count.json` lists fewer than 13 paths under all its reasons together, and the check exits 0 on the checkout | The merge base, which keeps 13, and whose check fails once this suite's fixtures are in the tree (the count leaves out the four the base refuses, and `counted` moves) |

## Readings where the issue leaves a choice

- **"In the real app."** #3517's: the shipped `deep-app` binary's own `CanvasPanel` in its real window, through the
  `canvas-fixture` build's `--canvas` mode.
- **"Render-back's frame."** #3517's: the snapshot `deep show` answers with, of the revision the app is handed, at the
  slot's size and, where a time is set, at that time.
- **"Painted from a GPU-layer slot, equal by pixel hash"** (criterion 1). #3517's: some frame's `slots` holds the
  layer, and the captured slot's bytes hash to render-back's frame (SHA-256 of width, height and RGBA bytes).
- **"Is painted, equal by pixel hash"** (criteria 2 and 3). The window as the compositor received it, captured 6 s
  into the run, against render-back's frame at the same size. The Draw path gives an overlay frame's 2D items to GPUI
  unless GPUI can't draw them exactly, so what is painted is the slot and whatever the panel paints over it; the
  window holds both, and a view judged on it may draw on either path. A failure also says whether the layer was
  painted from a slot, or what the panel painted in its place, and the proof lines give the slot's hash beside the
  window's.
- **"Each painted"** (criterion 3). A frame equal to render-back's shows the item painted only where render-back draws
  it, so each test also asks render-back for the same document with the item of that kind deleted (a doc ID of its
  own, `01JB3807D…41` to `…43`, on a hub of its own) and needs the two frames to differ. Where they don't, the
  failure says `BLOCKED: render-back … draws nothing of the <kind>`: the app's frame can't show the item painted by
  equalling it. At the base this is so for `overlay.view@1` and `overlay.frame@1` (What the base does): the work has
  to make render-back's snapshot draw them as well as the app, or the criterion goes to a redraft.
- **"On the merge base the layer shows `feature_absent: …`."** The report's `reasons`, given in the failure's message.
  For insets the base shows no reason and draws the inset; the test is kept, and its twin is the plant.
- **"With the session's rate at 2."** The rate control above, made before the seek. **"A seek to 0"**: the playhead
  at 0, then `null`, so the session plays from 0; both replies are handed to the app in the same frame, 1 s into the
  run. **"3 s after"**: the frame captured 4 s into the run. **"Is the frame at 6 s"**: the slot captured then hashes
  to render-back's frame at 6 s. The box rests from 5 to 7 s, so a view at rate 2 shows the frame at 6 s whatever
  few frames its clock and the capture lag by, and a view at rate 1 shows a box mid-slide at about 3 s. A still frame
  may have been evaluated anywhere in the rest, so the test reads the time only to name it.
- **"Naming both times."** One failure sentence holds the session's time, 4,233,600,000 flicks (6 s), and the time the
  frame on screen was evaluated at (`slots[].t`), in flicks and seconds.
- **"A 3D document whose text item moves … at that time."** The session paused at 4 s (#3517's way to set a time),
  the word then at x = 160 px, and render-back's frame at 4 s. Where the text is: #3517's AC4 reading, the centre of
  its ink in the window's capture against render-back's frame, each pixel weighing by how far its luma falls below
  110, which only the word does in this fixture; both centres' x and y within 0.5 px.
- **"The kept count's refused documents."** Every path listed under every reason of the kept file, counted once each.
  The test reads the file at the checkout and runs the check there; it doesn't hold `counted` to a number, since this
  suite's own fixtures are in the population.

## Legs that read BLOCKED or INCONCLUSIVE

The states are #3506's: `BLOCKED`, a reading is missing or unrun; `INCONCLUSIVE`, what was read can't decide. Neither
is a pass. They come from #3517's helpers, as its README lists them:

- Off macOS: criteria 1 to 5, `BLOCKED` (a skip whose note starts so); criterion 6's check exits 3, `BLOCKED`.
- On a Mac that isn't a reference model (`scripts/benchmark.mjs`): criteria 1 to 5, `INCONCLUSIVE` (the issue's `Runs
  on:`).
- The machine's GPU lease held by another live process for ten minutes: `BLOCKED`.
- Where the app's window draws no frame (no display, a locked screen, a sleeping display, a hidden window, no Metal
  device): criteria 1 to 5, `BLOCKED`.
- A render-back snapshot that is blank or black: `BLOCKED`.
- No built CLI, a `deep-show` or `deep-hook` built outside the checkout's `target/`, a hub that doesn't start or
  refuses the app's hello or a call: `BLOCKED` (thrown, naming which).
- AC6: `scripts/view-count.mjs` exiting 3: `BLOCKED` (thrown, with its line).
- AC3: render-back's frame of a document equal to its frame without the item of that kind: `BLOCKED`, a finding in
  the test's failure (Readings), not a skip. It reads so at the base for `overlay.view@1` and `overlay.frame@1`.

## Not tested, and why

- **A look's operator finish and lens dirt**: the Scope names them ("or the design says the live view never does"),
  no criterion does.
- **The count on a machine other than macOS**: the issue's opening names it; no criterion does.
- **That the count falls with each part**: the Scope's; criterion 6 asks for below 13 and a passing check.
- **A text item over a playing session**: criterion 5 asks for the text at a time; the session is paused there.

## Base

`BASE-FAILURE.txt` holds each file's run at the base, `85163f49e1`, with a line per criterion first. In short: AC1,
AC3 (all three), AC4's first test and AC6 fail for the reasons their rows give; AC2's and AC5's first tests pass, and
their twins fail there; AC4's plant test passes there. For the inset panel the window's frame, the slot's and
render-back's were one pixel hash, so the window reading adds nothing to a 3D frame that the panel draws nothing
over.
