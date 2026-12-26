# Acceptance tests for #6136: the app panel plays a glTF animation at the session rate

Written first, blind, from issue #6136 (its opening, What was measured, Why, Scope and one acceptance criterion; it has
no comments), the criteria of the epic #310 and of #130, and the base commit `a98f272d5d` ("Merge pull request #6162
…"), by a job that never saw an implementation, a plan for one or another agent's notes; no other worktree, branch,
stash, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding). Lean: the criterion's case and its planted twin. The test
file carries no comments (AGENTS.md); what it would say is here.

Each test name starts `AC1 #6136.dacaddbd`: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white
space collapsed (`scripts/proof-change.mjs`, `readIssue`, `criterionId`).

## Files

| File | What |
|---|---|
| `ac1-asset-clip-plays.test.ts` | the figure played twice from 0 at rate 0.25 in the app's window, as shipped and under the plant |
| `lane.json` | the folder runs alone (`shared: the GPU`) |
| `tsconfig.json` | the type-check |
| `BASE-FAILURE.txt` | the suite run once at the base |

## What was read

- The issue, live (`gh issue view 6136 --repo windoliver/deepbuild`), and for their criteria only the epic #310 and
  #130 (which lists none). `node scripts/design-section.mjs --issue 6136` says the issue links no section; for the
  design's words, `docs/canvas-primitives.md`'s Frame clock and scheduler (a frame is armed at a `valid_until`) and
  Transport (each frame returns `valid_until`, and the app sleeps until then; `rate` is preview only).
- At the base, for surfaces and facts, never for an expected value: `crates/deep-app/src/scene_view.rs`
  (`SceneView::paint`, `sleep_until`, `steer`, `now`, `Told.valid_until`, the render thread's `until`),
  `crates/deep-app/src/canvas_fixture.rs` (the fixture's every-vsync run, `replies`, `frames[].slots[]`,
  `DEEP_CANVAS_PLANT`), `crates/deep-app/src/show.rs` (`took`), `crates/deep-canvas-motion/src/eval.rs` (`valid_until`,
  `Placement::next_change`), `src/doc/clip.rs` and `src/doc/channel_of.rs` (`UNREAD_ASSET_SPAN` for a `from_asset`
  clip with no span), `src/program.rs` (`next_change`).
- Prior suites, imported read only: `tests/acceptance/3517/helpers.ts` (a hub in a temporary home, `deep show`,
  `canvas.drawn` as the app, the canvas user's `input`, `appShowing` with hub replies replayed into the app, the GPU
  lease, `useApp`) and `tests/acceptance/1822/rig.ts` (`humanoidGlb`, through `526/evaluation/rig.ts`'s `buildGlb`).
  For conventions only: `tests/acceptance/3516/` and `docs/evidence/1822/` (the measurement the issue cites and its
  `screenLocked` probe).

## The surface under test

The issue names it: `deep-app`'s canvas panel in the real app's window. The test goes through the hub (`deep show` of
the document, then `canvas.drawn` and the canvas user's `input` as the app, as `3517/` does) and #1485's
`deep-app --canvas <scenario.json>` in a `canvas-fixture` build, in the fixture's default run, where the window draws
every vsync and the hub's replies are handed to the panel at their `at_ms`. Each record of the report's `frames` is a
frame the real window drew, with `at_ms` on the run's clock and, in `slots[]`, the GPU-layer slot the panel painted:
its `layer`, `frame_seq` and `t`, the time on the view's clock the frame in the slot was evaluated at. All of that is
at the base; the test adds no scenario key and no report field.

### The one new name, marked †

| Name | Where | The wrong program |
|---|---|---|
| `reads_unread_asset_span` † | `DEEP_CANVAS_PLANT`, read only in a `canvas-fixture` build of `deep-app`, as #2494's and #3516's plants are | The 3D view's frames take their `valid_until` as the base takes it: an active placement of a `from_asset` clip whose document gives the clip no span changes next at the end of the clip's span, which is `UNREAD_ASSET_SPAN` (1,000,000 s) from the pass's start, so a frame drawn after a play stays valid a million seconds out and the view sleeps until then. Everything else is the shipped program |

No new binary, no new hub method, no new cargo feature, no new scenario key or report field.

## The fixture

Made in code at run time. The glb is `1822/rig.ts`'s `humanoidGlb()`: 22 joints, each a 6 cm cube skinned to its
joint, with one animation, `walk`, keyed linearly at 0, 0.3, 0.6, 0.9 and 1.2 s. The document (640 × 360, `scene`
profile, transport `span: 1.2s`, `frame_rate: [30, 1]`, no loop) holds a camera, a sky, a sun, a material and the
figure as `mesh.asset@1`; its only motion is the clip `walk` (`from_asset: {asset: rig, animation: walk}`, no span)
placed on the figure from `0s`. No channel, no driver.

## How it runs

The hub is started in a temporary home with the panel `p0` at 640 × 360 and the glb in its evidence store; `deep
show` presents the document; as the app, the canvas user's `input` sets the session's `rate` to 0.25, then twice seeks
to 0 (`playhead: 0`) and plays (`playhead: null`). The hub is stopped and `deep-app --canvas` runs 9.8 s with the
presented revision at 0 ms, the rate's reply at 500 ms and each seek-and-play pair at 1,000 ms and at 6,000 ms. The
planted run is the same with `DEEP_CANVAS_PLANT=reads_unread_asset_span`.

## Criteria to tests

| Criterion | Test | What it asserts |
|---|---|---|
| AC1 `#6136.dacaddbd` | the app | For each play, over the window frames from 500 ms to 3,500 ms after it (document time about 0.125 s to 0.875 s, inside the 1.2 s span): the time the panel's frames were evaluated at, fitted by least squares against the window frames' `at_ms`, advances at 0.75× to 1.25× the session rate, and no view frame stays on screen longer than 500 ms. Both plays read `advances at the session rate` |
| AC1 `#6136.dacaddbd`, its twin | planted `reads_unread_asset_span` | Over the same window frames of each play, the panel shows one view frame. Both plays read `holds one frame` |

## Readings where the issue leaves a choice

- **The session rate, 0.25.** The issue's measurement ran at 0.25. A rate other than 1 is what tells "at the session
  rate" from at the wall clock, and at 0.25 the 1.2 s transport lasts 4.8 s, room for a 3 s judged span in each play
  that stays clear of the play's first frames and of the transport's end, which the issue leaves open.
- **"Presents frames whose time advances at the session rate."** Read per window frame from the report: the slot's
  `t` is the time of the frame on screen, not of a frame asked for. The fitted slope uses every window frame of the
  span, so one late frame moves it little; 0.75× to 1.25× allows for a loaded machine's missed vsyncs and late render
  frames, and rules out a held frame (0×) and a view that ignores the rate (4×). The 500 ms bound on one frame's time
  on screen is the "advances" part: it allows a hitch of 30 vsyncs at 60 Hz and rules out a frame held for a play.
- **"Recorded from the real window."** The readings are what the real window drew, recorded by the window as it drew
  it. The judgment is on the frames' times, not their pixels: the criterion names the time, and two nearby poses of a
  slow walk can draw the same pixels.
- **"Holds one frame per play."** Two plays, each seeked to 0 then played, as the issue's measurement played three; the
  twin's reading is one view frame over each play's judged span.
- **The base and the twin.** At the base the plant's name is unknown, and the base's program is the one the plant
  names, so the twin reads `holds one frame` at the base too. It fails on an implementation that plays the clip but
  leaves the plant unbuilt.
- **Past the span.** The bind pose past 1.2 s, which the issue notes and leaves open, is not judged.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the test runs the built CLI: deep hub run, deep show
cargo build --locked -p deep-show -p deep-hook -p deep-evidence
node node_modules/typescript/bin/tsc -p tests/acceptance/6136/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6136 --testTimeout=3600000
```

On macOS the file builds, with `cargo` from `PATH`, `cargo build --locked --release -p deep-app --bin deep-app
--features canvas-fixture` (copied out of `target/release`), and `deep-show` and `deep-hook` under the checkout's
`target/debug`, where the hub looks for them (`3517/helpers.ts`). The hub runs under `/tmp/dh3517-*` with `HOME`
there and is stopped by PID; the app's window opens on this Mac's screen, not focused, under the machine's GPU lease
(`~/.cache/deepbuild-gpu/lease`). Each run's report and its readings are written to `$TMPDIR/deep-6136-proof/` and
printed as `PROOF #6136` lines.

## Legs that read BLOCKED or INCONCLUSIVE

- The screen locked, or the app's window drawing no frame with nothing to show (no display, a hidden window, no Metal
  device), or off macOS: BLOCKED, skipped.
- The machine's GPU lease not taken within 10 minutes: BLOCKED, skipped.
- No built CLI, a hub part built outside the checkout's `target/`, a hub that doesn't start: BLOCKED, thrown.
- Fewer than 60 window frames in a play's 3 s judged span: INCONCLUSIVE, skipped; the machine starved the window.

## Not tested, and why

- The web player and the train tool, which Scope says the fix rebuilds: the criterion names `deep-app`'s panel.
- Past the transport's end (the bind pose against render-back's last key): the issue leaves it unsettled.
