# Acceptance tests for #3516: the app's 3D view arms a frame at a document's valid_until, not at every refresh

Written first, blind, from issue #3516 (its opening, `Runs on:`, Scope, five acceptance criteria and Proof line; it has
no comments), the issues it links, the design sections it links and the base commit `6c92aa7ec` ("Merge pull request
#4915 …"), by a job that never saw an implementation, a plan for one or another agent's notes; no other worktree,
branch, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). Lean: the criteria's own cases and the planted wrong
program each names. The test files carry no comments (AGENTS.md); what they would say is here.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-ac2-hold.test.ts` | `#3516.1a7472fb`, `#3516.fd332492` | a box held 2 s then jumping, in the app's window, as shipped and under two plants |
| `ac3-moving-and-still.test.ts` | `#3516.09d15816` | a sliding box, a still box, and the still box under a plant |
| `ac4-at-once.test.ts` | `#3516.4f2c0277` | a box holding toward 10 s, revised at 1.5 s and resized at 3 s, as shipped and under a plant |
| `helpers.ts` | | the builds, the hub, `deep show`, `canvas.drawn` as the app, the app's window, the GPU lease, the report |
| `fixtures/` | | the documents (Fixtures, below) |
| `lane.json` | | the folder runs alone (`shared: the GPU`) |
| `BASE-FAILURE.txt` | | what each file meets at the base |

## What was read

- The issue, live (`gh issue view 3516 --repo windoliver/deepbuild --comments`), and for their criteria only the
  epic #241, #2494 (whose suite and fixture mode this one extends) and #2679 (whose third criterion AC3 cites).
- `docs/canvas-primitives.md`: Frame clock and scheduler (arms a frame only on a commit, a changed reading, input, a
  finished GPU frame or a `valid_until`; quantized motion sleeps on a timer; per display `refresh_ns`); Draw path:
  GPUI or the GPU layer. AGENTS.md.
- At the base, for surfaces and facts, never for an expected value: `crates/deep-app/src/scene_view.rs`
  (`SceneView::paint`, `t`, the render thread, `Told.valid_until`), `canvas_fixture.rs` (#1485's, #2494's and #3517's
  fixture mode, `DEEP_CANVAS_PLANT`), `show.rs` (a view per layer and rect, `show` on a new revision, `slots`,
  `follow`), `main.rs`; `crates/deep-canvas-motion/src/eval.rs` (`valid_until`), `curve.rs` (`next_change`, `Hold`),
  `doc.rs` and `doc/channel_of.rs` (`interp: hold`, `loop` none by default); `scripts/proof-change.mjs`
  (`criterionId`), `scripts/lanes.mjs` (a suite's own lane file).
- Prior suites, for conventions only (nothing imported): `2494/` and `3517/` (the app's window, a hub in a temporary
  home, `deep show`, `canvas.drawn` as the app, the GPU lease; `helpers.ts` here is cut down from `3517/`'s).

## What the base does

Read at `6c92aa7ec`; not run (`BASE-FAILURE.txt`).

- **The view asks for a window frame each refresh while the last frame has a `valid_until`.** `SceneView::paint` ends
  with `let moving = playing && told.valid_until.is_some(); if due || under_way || moving || … {
  window.request_animation_frame(); }`. The issue quotes the same rule from `5a81b58de` as `told.valid_until.is_some()`.
  For a document that holds until 2 s, the frame at t < 2 s has `valid_until = 2 s`, so the window draws every refresh
  through the hold while `due` stays false and no 3D frame is drawn. A frame is asked for at the first window frame
  whose view clock reads at or past `valid_until`, then shown on the next window frame after the render thread
  answers.
- **A still document draws 0 window frames** once its frame is shown: `valid_until` is none, so `moving` is false.
- **The fixture draws the window every vsync itself.** `canvas_fixture::live::next` calls `window.refresh()` and
  `on_next_frame` for each frame of `run_ms`, so each record of `frames` is one vsync the fixture asked for, whatever
  the view asks. **The window's own frame count can't be read at the base**: no surface counts the frames the window
  draws because something in it asked. The report has no refresh period, no view clock and no time a slot finished.
  Revisions are handed over on frames, and there is no resize.

So the tests need a small fixture surface (below), and at the base each fails at the report's parse with the missing
field named.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the tests run the built CLI: deep hub run, deep show
node node_modules/typescript/bin/tsc -p tests/acceptance/3516/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/3516 --no-file-parallelism
```

On macOS each file builds, with `cargo` from `PATH`: `cargo build --locked --release -p deep-app --bin deep-app
--features canvas-fixture` (copied out of `target/release`), and `deep-show` and `deep-hook` under the checkout's
`target/debug`, where the hub looks for them; with `CARGO_TARGET_DIR` elsewhere the hub can't find them and the tests
read `BLOCKED`. Each run starts a hub under `/tmp/dh3516-*` with `HOME` there, stops it by PID, and opens the app's
window on this Mac's screen, not focused, for 4 s or 6 s under the machine's GPU lease
(`~/.cache/deepbuild-gpu/lease`). The proof (the issue's Proof line: the window's frame count over the hold, the
lateness at the change and each plant failing) is written to `$TMPDIR/deep-3516-proof/` as each run's report and
printed as `PROOF #3516` lines.

Criterion 5 (`#3516.2ada874a`, "#2494's suite passes unchanged") is #2494's own run, with its files unchanged, as
#2494's README has it for its criterion 4; this suite writes no copy of it:

```sh
git diff --quiet "$(git merge-base HEAD origin/main)" -- tests/acceptance/2494
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2494 --no-file-parallelism
```

## The surface under test

The issue names it: the app's 3D view in the real app's window, "counted on the window". The tests go through the
hub (`deep show`, then `canvas.drawn` as the app, as `2494/` and `3517/` do) and #1485's `deep-app --canvas
<scenario.json>` in a `canvas-fixture` build, and add as little as the criteria need. New names are *(chosen)*.

### Scenario keys the implementer adds *(chosen)*

| Key | Meaning |
|---|---|
| `draws: "on_ask"` | The fixture asks for no window frame itself. It still waits for the window to be visible as today; from then on it hands each of `revisions` over at its `at_ms` on the run's clock by a timer, as `follow` hands the hub's (`present`, then whatever `follow` does to redraw), applies each of `resizes` at its `at_ms` by a timer, and ends the run by a timer at `run_ms`, adding no frame of its own. Absent, or `"every_vsync"`, the fixture behaves as at the base, so #1485's, #2494's and #3517's suites are unchanged |
| `resizes: [{at_ms, window: [w, h]}]` | Optional. At `at_ms` the window's content is resized to `[w, h]` points |

### Report fields with `draws: "on_ask"` *(chosen)*

| Field | Meaning |
|---|---|
| `frames` | One record per frame **the window draws**, whatever asked for it (the view's request, a timer, a hand-over, a resize), in order, and no other record: counted where the window draws (each GPUI draw of the window, which paints the panel since it fills the window) |
| `frames[].at_ms` | When that window frame was drawn, on the run's clock (ms from the run's start, as `at_ms` is today) |
| `frames[].slots[]` | As #2494 has it: `{layer, frame_seq, path, t}` for each slot the panel painted in that frame, `t` being the time on the view's clock (flicks) the frame in the slot was evaluated at |
| `frames[].slots[].view_t` | The view's clock, in flicks, when the panel painted that slot in this window frame: the clock the view asks its frames at (`SceneView::t` at the base) |
| `finished: [{layer, frame_seq, done_ms}]` | One per frame a GPU-layer view finished drawing during the run (the render thread's draw of its slot done, `wait_done` at the base), with when, on the run's clock |
| `handed: [{rev, at_ms}]` | Each revision handed over, with when, on the run's clock |
| `resized: [{at_ms, window}]` | Each resize applied, with when |
| `refresh_ns` | The refresh period of the display the window is paced by (the design's per-display `refresh_ns`), in ns |

### Planted programs *(chosen)*, by `DEEP_CANVAS_PLANT`, read only in a `canvas-fixture` build

| Name | The wrong program | Criterion |
|---|---|---|
| `arms_every_refresh` | The view asks for a window frame at every refresh, whatever its last frame's `valid_until` (#2679's "clock that arms a frame each refresh"; on the hold it is the merge base's rule) | AC1's twin and AC3's |
| `sleeps_past_valid_until` | The view's timer fires 250 ms after the last frame's `valid_until` | AC2 |
| `waits_for_its_timer` | Once its first frame is on screen, the view asks for a window frame only when its timer fires at the last frame's `valid_until`: it asks for a frame when a revision or a resize makes one due, but nothing draws the window when that frame finishes | AC4 |

No new binary, no new hub method, no new cargo feature.

## Fixtures

All 480 × 360 scenes in the shapes `3517/`'s use: a perspective camera at (0, 0, 24), a blue sky with no ambient, an
unlit red `mark.box@1` 8 × 4 × 1 m. Each shows in a 480 × 360 panel and window.

- `hold-2s.json`: one channel on the box's x, keys at 0 s (−1.5) and 2 s (1.5), both `hold`, span 6 s, no loop. Its
  frames before 2 s have `valid_until` = 2 s = 1,411,200,000 flicks (`Curve::next_change`), and after it none.
- `hold-10s.json` and `hold-10s-revised.json`: the same with the key at 10 s; the revised one holds the box at 0
  first. Both shown to one document, so the second is a new revision of the same layer.
- `sliding-box.json`: `3517/`'s, linear over 60 s, so every frame moves.
- `still-box.json`: no channel.

## Criteria to tests

| Criterion | Test | What it asserts |
|---|---|---|
| AC1 `#3516.1a7472fb` | honest; `arms_every_refresh` | `hold-2s` shown at 0, 4 s run. From the first window frame that paints the layer's slot (F0), the window frames after it whose slot `view_t` is before 2 s: **0**. The plant draws at least half of one a refresh over that span, and the failure names the count |
| AC2 `#3516.fd332492` | honest; `sleeps_past_valid_until` | Same run. The first window frame after F0 painting a slot with `t` ≥ 2 s: its `view_t` − 2 s ≤ `refresh_ns`. The plant is at least 250 ms late and the failure names how late, in ms |
| AC3 `#3516.09d15816` | moving; still; `arms_every_refresh` | `sliding-box`, 4 s: window frames in the 2 s from 500 ms after F0 are within 0.75× and 1.1× (+2) of 2 s / refresh. `still-box`, 4 s: **0** window frames after F0. The plant on the still box draws at least half of one a refresh and the failure names the frames |
| AC4 `#3516.4f2c0277` | honest; `waits_for_its_timer` | `hold-10s` at 0, its revision at 1.5 s, a resize to 400 × 300 at 3 s, 6 s run. For the revision and the resize, the first window frame painting a frame that finished after it is on screen within 1,000 ms of it; every frame that finished by 5.5 s is on screen within 100 ms (a frame painted later counts). The plant fails naming the new revision, the resize and a finished slot |
| AC5 `#3516.2ada874a` | none here | #2494's suite, unchanged (Run them) |

## Readings where the issue and design leave a choice

- **"Counted on the window."** Frames the window draws, not vsyncs and not 3D frames: the fixture must stop driving
  the window (`draws: "on_ask"`) for the count to be the view's.
- **"Between its first frame and that change."** From the first window frame painting the layer's slot (frames
  before it are the view's first frame under way, which Scope keeps "as today") to the view's clock reaching
  `valid_until`. The view's clock is read per painted slot (`view_t`), so a timer frame at 2 s is not in the hold. A
  first frame later than 1 s on the view's clock leaves too little hold: INCONCLUSIVE.
- **"On the merge base it draws one a refresh, and the test fails, naming the count."** At the base the window's
  count can't be read (What the base does), so the honest test fails there at the report's parse, naming the field.
  The merge base's rule on the hold is planted as `arms_every_refresh`, which fails naming the count.
- **"Presented within one refresh of its valid_until on the view's clock."** The view's clock when the window frame
  that first paints the frame at the change is drawn, less `valid_until`, at most one `refresh_ns`. Presentation
  follows that draw at the display's next latch; the report has no presentation time, and the paint time is the
  reading on the view's own clock.
- **"One window frame a refresh."** Counted over 2 s after a 500 ms settle; 0.75× to 1.1× of one a refresh, +2,
  allows for a loaded machine's missed vsyncs without letting a timer-paced view through.
- **"Drawn at once."** For a revision or a resize, its frame on screen within 1,000 ms: the new frame must be
  evaluated and drawn, and the view's timer is 8.5 s away or more. For a finished slot, within 100 ms of finishing,
  several refreshes at 60 Hz. A view that waits for its timer shows none of them within the 6 s run.
- **The still case's 60 s and wakeups** (#2679's third criterion) are #2679's to measure; here 0 window frames over
  at least 3 s is the criterion's "a still document draws 0".

## Legs that read BLOCKED or INCONCLUSIVE

- Off macOS, or where the app's window draws no frame with nothing to show (no display, a locked screen, a hidden
  window, no Metal device): BLOCKED, skipped.
- The machine's GPU lease not taken within 10 minutes: BLOCKED, skipped.
- No built CLI, a hub part built outside the checkout's `target/`, a hub that doesn't start: BLOCKED, thrown.
- A first frame too late to judge the hold or the still span: INCONCLUSIVE, skipped.

## Not tested, and why

- The display link stopping when idle, and wakeups: the design's cost line, #2679's criterion.
- 2D layers, the view's clock and the proof binary's live view: out of Scope.
