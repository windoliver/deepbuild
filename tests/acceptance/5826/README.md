# Acceptance tests for #5826: a shot's camera resolves in the app's view, and the energy-stores lesson is never a blank window

Written first, blind, from issue #5826 (its opening, What was seen, Scope, two acceptance criteria and Depends on; it
has no comments), the design section it links (Draw path: GPUI or the GPU layer), the issues it names (#241, #3517,
#917, #4867) and the base commit `dd5bb7de3` (origin/main, "Merge pull request #5822 …"), by a job that never saw an
implementation; no other worktree, branch, pull request, session or note was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). The test files carry
no comments; what they would say is here.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-stage-shot.test.ts` | `#5826.bd000a48` | `fixtures/stage-shot.json` through a hub and `deep show`, paused at 6 s, in the app's window, as shipped and under its plant |
| `ac2-lesson-not-blank.test.ts` | `#5826.8f30ccaf` | the energy-stores lesson's `piece.json` through a hub and `deep show`, its `track.json` played as control inputs, followed by the app's panel, as shipped and under its plant |
| `helpers.ts` | | #3517's suite's helpers, copied (nothing imported): the builds, the hub, `deep show`, calls made as the app, the app's window, the GPU lease, PNG and pixel hash |
| `fixtures/stage-shot.json` | | the document for criterion 1 (below) |
| `lane.json` | | the folder runs alone (`shared: the GPU`) |

## What was read

- The issue, live, and #241, #3517, #917 and #4867 for context.
- `docs/canvas-primitives.md`: Draw path: GPUI or the GPU layer (the only section `design-section.mjs --issue 5826`
  prints). AGENTS.md, GLOSSARY.md.
- At the base, for surfaces and facts, never for an expected value: `crates/deep-app/src/canvas_fixture.rs` (the
  scenario keys, the report, the plants and `count`), `crates/deep-app/src/scene_view.rs` (`lacks`, `HOSTED`,
  `evaluated`, `undrawn`), `crates/deep-app/view-count.json`, `crates/deep-show/src/main.rs` (`canvas`),
  `packages/hub/src/show.ts` (the `deep show` flags), `scripts/proof-change.mjs` (`criterionId`), and the lesson's
  `piece.json` and `track.json`, and `crates/deep-show/gallery/energy_book.look.json` (the look the piece names by
  hash).
- Prior suites, for conventions only: `tests/acceptance/3517/` (README, helpers, `ac3`, `ac7`, `ac1`, lane, tsconfig)
  and `tests/acceptance/4867/` (README, lane).

## What the base does

- The fixture mode (`deep-app --canvas`, `canvas-fixture` build) already reads `evidence`, `window`, `decode_ms`,
  `run_ms`, `revisions`, `capture_ms`, `out`, `replies`, `follow`, and reports each frame's `slots[] {layer, frame_seq,
  path, t, pixels}`, `reasons[] {layer, reason}` and `capture`; the hub already records `layer.refused@1` (#3517).
- The view refuses a document whose `requires` names a module it doesn't hold: the lesson, as committed, is in
  `crates/deep-app/view-count.json` under `module_missing: physics`, and the issue saw every frame paint that reason.
- The issue saw that with `physics` and `popup` taken out every frame reads `ref_unresolved:
  shots/close-balloon/camera` and the window stays blank. That is the reading this suite's criterion 1 fails on at the
  base, if the base fails as the issue says.
- `DEEP_CANVAS_PLANT` names at the base: `decodes_in_place`, `reads_every_frame_back`, `keeps_own_clock`,
  `keeps_old_picture`, `paints_reason_records_nothing`, `draws_in_default_look`, `drops_color_transform`,
  `draws_at_first_camera`, and three timing plants. Neither plant this suite names exists.

## Run them

```sh
npm ci                                   # once, if node_modules is missing
scripts/lease npm run build --workspaces # the tests run the built CLI: deep hub run, deep show
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5826/tsconfig.json
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5826 --no-file-parallelism --silent=false --reporter=verbose
```

Each file builds, as #3517's suite does, `cargo build --locked --release -p deep-app --bin deep-app --features
canvas-fixture` (copied out of `target/release`), and `deep-show` and `deep-hook` under the checkout's `target/`, where
the hub looks for them. Hubs run under `/tmp/dh5826-*` with `HOME` there and are stopped by PID. Proof goes to
`$TMPDIR/deep-5826-proof/` and lines starting `PROOF #5826`.

## The surface under test

The issue names "the app's view", "render-back's frame", "the real app window" and "the record". The tests use, as the
base has them: the hub (`deep hub run`, #806's world file), `deep show --doc --document [--t --size --snap] --json`
(render-back's frame is its first snapshot), `canvas.drawn` and `canvas.user` `input` calls made as the app,
`events.read` as the app, and `deep-app --canvas <scenario.json>` with `revisions`, `replies`, `follow`, `capture_ms`.

### Planted programs *(chosen: the names, and what each does)*

Each is selected by `DEEP_CANVAS_PLANT=<name>` in a `canvas-fixture` build. Neither exists at the base: the work adds
them.

| Name | The wrong program | Criterion | Must fail with |
|---|---|---|---|
| `drops_camera_from_shot_items` | The view evaluates a shot with items that hold every item of the document but its camera, so the shot's `camera` lookup can't resolve: the issue's own failure. The panel paints and reports the resulting reason | 1 | a frame `reasons` entry starting `ref_unresolved` whose path is `shots/<name>/camera` for a shot of the fixture (`opening` or `close`); the failure line starts `shot "<name>":` |
| `paints_nothing_for_the_layer` | The panel paints neither a slot nor a reason for the lesson's layer (whatever it would have done), reports neither, and records nothing: a blank window | 2 | a line naming the layer and "a blank window" |

## Fixture

`fixtures/stage-shot.json`, a writer's payload for `deep show`: 320 × 240, still, an opaque blue sky, a red slab and a
green post in a `group@1` (`scene`, their `parent`, as the lesson groups its objects), the document's camera `cam`
(`camera@1`) at its own pose, a timeline shot `opening` (0 to 2 s) and a shot `close` named by the default stage of a
`stages` control `beat` (as the lesson's `tap` names its `close-*` shots), both naming `camera: cam`. Two 2D items sit
beside the 3D ones: a `text@1` placed off the frame and an `overlay.text@1` with `show: false` (as the lesson's
captions are). Neither draws a pixel, so the slot's bytes and render-back's frame can be compared whole by pixel hash
whether the view draws 2D items into the slot or over it (#3517's reading). It is the smallest document with a camera,
shots named by a stage and a timeline, a group, a 3D item and a 2D item; the castle (no shots) already draws, per the
issue.

## Criteria to tests

| Criterion | Test | Asserts | Fails on |
|---|---|---|---|
| AC1 `#5826.bd000a48` | `ac1-stage-shot.test.ts` (1 + 1 plant) | No frame's `reasons` holds a reason starting `ref_unresolved`; some frame paints the layer from a slot; the slot captured at 8 s was evaluated at `t` 4,233,600,000 flicks (6 s, the session paused there through a `playhead` input reply handed at 0.5 s) and hashes to render-back's frame of that revision at 6 s | The base as the issue describes it (`ref_unresolved: shots/…/camera`); `drops_camera_from_shot_items`, whose failure names the shot |
| AC2 `#5826.8f30ccaf` | `ac2-lesson-not-blank.test.ts` (1 + 1 plant) | Over the frames from 4 s of a 14 s run (at least 30), every frame paints the lesson's layer from a slot or a reason for it; each reason painted is in the record as `layer.refused` with `doc:<doc ID>`, the revision, the layer and that reason; a slot captured at 12 s, if the layer draws, is not blank | A panel that leaves the layer blank, or paints a reason it doesn't record; `paints_nothing_for_the_layer` |

## Readings where the issue leaves a choice

- **"A document whose shots name its camera"**: the fixture above, not the lesson, since the lesson requires `physics`
  and `popup`. **"At a set `t`"**: 6 s, the session paused there, as #3517's AC3 does; at 6 s the timeline shot is over
  and the stage's shot applies, if the stage's default applies with no input; render-back's frame is the oracle either
  way.
- **"Naming the shot"**: the failure line starts `shot "<name>"`, the name read from the reason's path. A reason that
  names no shot of the fixture doesn't count.
- **"Draws in the real app window or is in the record as refused with its reason"**: the shipped app's panel in its
  window, fed by `revisions` and by `follow` (so the app's own hub path records a refusal). Either outcome passes, frame
  by frame. **"Never a blank window"**: a frame that paints neither the layer's slot nor a reason for it, or a drawn
  slot that is blank (#3517's blank rule: 98% of pixels at luma ≤ 0.06).
- **"Its `track.json`"**: `deep show` takes no track, so each entry of the track is played in order as an `input`
  control event (`{type: "control", control, value}`) through the hub as the app before the app runs, and each reply
  handed to the app's fixture 0.4 s apart from 1 s on, so the lesson's stages (and the `close-*` shots they name) are
  walked during the run. A refused input reads BLOCKED.
- **The lesson's look**: `energy_book@1`, put in the hub's evidence store by its hash from
  `crates/deep-show/gallery/energy_book.look.json` (whose SHA-256 is the piece's `assets.energy_book.sha256`).
- The base may already pass criterion 2's shipped test, by recording `module_missing: physics` (#3517); the criterion
  accepts that outcome, and its plant is what the check must catch.

## Legs that read BLOCKED or INCONCLUSIVE

As #3517's: off macOS every test skips `BLOCKED` (no Metal device); AC1 on a Mac that isn't a reference model
(`scripts/benchmark.mjs`) skips `INCONCLUSIVE`; the GPU lease held ten minutes, a window that draws nothing, no built CLI
or hub parts, a hub refusing a call, read `BLOCKED`; a blank render-back snapshot fails with a message starting
`BLOCKED`. AC2 with fewer than 30 judged frames skips `INCONCLUSIVE`. None of these is a pass.

## Base

Not run at the base. This Linux machine has no Metal device, so every test here would skip `BLOCKED` before any build.
`GO b5826a` came for that one vitest run, but this worktree has no `node_modules` and the GO didn't cover `npm ci`, so
vitest and the typecheck could not run; there is no `BASE-FAILURE.txt`. Both are for the Mac run.
