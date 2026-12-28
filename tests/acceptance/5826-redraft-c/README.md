# Blind redraft c of #5826's first criterion: a shot's camera resolves in the app's view

Written blind from issue #5826 (its body), the design section it links (Draw path: GPUI or the GPU layer), the issues
it names (#3517, #4867, #917, the epic #241) and the base commit `dd5bb7de3` (origin/main), by a job that never saw an
implementation, a plan or another agent's notes. No other worktree, branch, pull request, session or
`tests/acceptance/5826*` folder was read. This folder covers criterion 1 only (`#5826.bd000a48`): one test and its
planted twin. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind
redraft. The test file carries no comments; what it would say is here.

## Files

| File | What it is |
|---|---|
| `ac1-staged-shot-camera.test.ts` | the fixture through a hub and `deep show --snap`, paused at 2 s, in the app's window, as shipped and under its plant |
| `helpers.ts` | copied and trimmed from `tests/acceptance/3517/helpers.ts`: the builds, the hub, `deep show`, calls as the app, the app's fixture mode, the GPU lease, the PNG reader and pixel hash |
| `fixtures/staged-shot.json` | the document (below) |
| `lane.json` | runs alone: it shares the GPU |

## What was read

- AGENTS.md, GLOSSARY.md, the issue, `node scripts/design-section.mjs --issue 5826`, and #3517's and #4867's suites
  for conventions (README, helpers, lane files; nothing imported).
- At the base, for surfaces and facts only: `crates/deep-app/src/scene_view.rs` (`lacks`, `load`, `evaluated`,
  `HOSTED`), `scene_view/painter.rs` (`flat`, `draw_items`, `Painter::paint`), `canvas_fixture.rs` (the plant names,
  the report's `slots` and `reasons`), `crates/deep-canvas-motion/src/doc.rs` (`controls_of`, `shot_of`, `cameras_of`),
  `shots/pose_fields.rs` (`posed_at`, the timeline's camera lookup), `crates/deep-canvas-scene3d/src/scene.rs` (the
  `camera` check), `crates/deep-play/src/access.rs` (`draws`, `knows`), `deep-canvas-marks`' `KINDS`, the lesson's
  `piece.json` (its `controls.tap` stages, its `shots`, its groups and overlay items), and, after the base run
  refused the first draft (below), the document check's `check_controls` (`crates/deep-canvas/src/document/check/
  check_assemblies.rs`: every control needs a non-empty `role`, and its fields must be among `CONTROL_FIELDS`) and
  the input module's kit (`crates/deep-canvas-input/src/kit.rs`, `role`: a stages control is a `tablist`).

## The base run that sent this draft back

The coordinator's Mac run at the base refused the first draft's fixture in `deep show`, before the app ran: `document.validate`,
`out_of_range` at `controls/view/role`, "required, and absent". The draft read `tests/acceptance/417/fixtures/knob.json`'s
stages control, which has no `role`, as a sign that none was needed; the document check needs one. The fixture's
`view` control now has `role: "tablist"`. Nothing else changed.

## What the base does

- The view evaluates a 3D layer's frame through `evaluated`, which poses the document's camera by `posed_at` (a shot
  named by a stage or a timeline), and paints the layer's 2D items through `Painter::paint`.
- `flat` keeps only the items whose kind is a 2D marks kind (`KINDS`, which holds `group@1` and `text@1`) and that
  draw, and keeps every other top-level field: `controls`, `shots`, `camera`. So the 2D items' document holds shots
  whose stages name `cam` and no `camera@1` item. `draw_items` hands it to the 2D renderer, whose motion program reads
  each stage's shot through `shot_of` against the cameras among its items, finds none and refuses
  `ref_unresolved: shots/<shot>/camera`. That is the reason the issue saw (`shots/close-balloon/camera`, a shot only a
  stage names).
- A document with shots and no 2D item (#3517's `two-shots.json`) has no 2D items' document and draws: the castle
  draws for the same reason. This job expects the base to fail the shipped test with
  `shot \`close-slab\`: … "ref_unresolved: shots/close-slab/camera"`, read from the code, not from a run.
- No program at the base reads `DEEP_CANVAS_PLANT=drops_camera_from_shot_items`.

## The surface under test

- The hub (`deep hub run` in a temporary `HOME`, #806's world file, #24's confirm stub), `deep show --doc --document
  --t 2s --size <w>x<h> --snap --json`, whose first snapshot is **render-back's frame** of the whole document at 2 s,
  `canvas.drawn` as the app, and a `canvas.user` input call pausing the playhead at 2 s, handed to the app as #3517's
  `replies`.
- `deep-app --canvas <scenario>` in a `canvas-fixture` build. Scenario keys: `evidence`, `window`, `decode_ms`,
  `run_ms`, `revisions: [{at_ms, presented}]`, `replies: [{at_ms, reply}]`, `capture_ms`, `out`. Report fields:
  `scale`, `frames[].at_ms`, `frames[].slots[] {layer, frame_seq, path, t, pixels}`, `frames[].reasons[] {layer,
  reason}`, `frames[].capture`.
- **Which app surface:** the design section puts 3D scenes on the GPU layer and 2D marks on GPUI. The GPU-layer slot
  holds the 3D frame; GPUI paints the 2D items' picture over it. Render-back's frame is the whole document, so the
  fixture's only 2D marks are a group that draws no ink of its own and a word placed below the frame: both are in the
  2D items' document that the base refuses, and neither puts a pixel in render-back's frame. Render-back's frame then
  holds exactly what the slot holds, and the test compares the captured frame's slot (`slots[].pixels`) with it by
  pixel hash, as #3517's criterion 3 does. A window capture would add GPUI's composite and scale, which no pixel hash
  survives.

### The test

As shipped: no frame's `reasons` for the layer holds `ref_unresolved`, some frame paints a slot for the layer, and the
captured frame's slot equals render-back's frame at 2 s by pixel hash. The finding for a `ref_unresolved` reason names
the shot the reason's `shots/<id>/camera` path names.

### The planted program *(chosen name, given by the coordinator)*

`DEEP_CANVAS_PLANT=drops_camera_from_shot_items`, read only in a `canvas-fixture` build: the shipped view, but the
items it evaluates a shot with hold no camera (the base's behaviour). The twin passes when the run's reasons for the
layer hold `ref_unresolved` and the finding names shot `close-slab`, taken from the reason the view painted.

## The fixture

`fixtures/staged-shot.json`, a writer's payload for `deep show` (no `id`, no `layers`, no item `layer`), 320 × 240,
4 s, requiring `scene3d` and `motion` (both held). `camera: cam`, a perspective `camera@1` at (0, 0, 30); a stages
control `view` (`role: tablist`) whose default stage `close` names shot `close-slab` (`camera: cam`, `move: hold`, target the origin,
orbit azimuth 35°, elevation 25°, distance 22) and whose stage `all` names none; a blue `sky@1`; an unlit red slab
(`mark.box@1`, 8 × 2 × 4) whose parent is the `group@1` `stand`; and a `text@1` word at (40, 600), below the frame.
The shot has no `start`, like the lesson's `close-balloon`, so only the stage names it.

## Run it

```sh
npm ci                                   # once, if node_modules is missing
scripts/lease npm run build --workspaces
node node_modules/typescript/bin/tsc -p tests/acceptance/5826-redraft-c/tsconfig.json
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 30 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5826-redraft-c --no-file-parallelism --silent=false --reporter=verbose
```

The file builds `deep-app` (`--release --features canvas-fixture`), `deep-show` and `deep-hook` with cargo, under the
checkout's `target/` (with `CARGO_TARGET_DIR` elsewhere the hub can't find them and the tests read `BLOCKED`). Off
macOS, or on a Mac that isn't a reference model, each test skips with `BLOCKED` or `INCONCLUSIVE`; a run whose tests
all skip proves nothing. The proof goes to `$TMPDIR/deep-5826-redraft-c-proof/` and lines starting `PROOF #5826`.

This job didn't build or run anything and had no `node_modules`, so the file is not type-checked here and there is
no `BASE-FAILURE.txt`.
