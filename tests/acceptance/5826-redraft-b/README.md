# Acceptance test for #5826 AC1, blind redraft b: a shot that names its camera draws in the app's view

Written blind from issue #5826 (its body), the design section it links ([Draw path: GPUI or the GPU
layer](../../../docs/canvas-primitives.md#draw-path-gpui-or-the-gpu-layer)), AGENTS.md, GLOSSARY.md, the issues it
links (#241, #3517, #917, #4867) and the base commit `dd5bb7de3a` (origin/main, "Merge pull request #5822 …"). No other
worktree, branch, pull request, session, note or `tests/acceptance/5826*` folder was read, and no implementation was
looked for. The suites `tests/acceptance/3517/` and `tests/acceptance/4867/` were read for their conventions only;
what this folder reuses from 3517's `helpers.ts` is copied into its own `helpers.ts`, and nothing is imported across
folders. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-shot-camera.test.ts` | AC1 `#5826.bd000a48` | `fixtures/shot-by-stage.json` through a hub and `deep show --snap` at 2 s, then in the app's window (`deep-app --canvas`), as shipped and under `DEEP_CANVAS_PLANT=drops_camera_from_shot_items` |
| `fixtures/shot-by-stage.json` | AC1 | the smallest document with a camera, a shot named by a `stages` control, a 3D item and a 2D-kind item |
| `helpers.ts` | | the hub, `deep show`, the app's `--canvas` fixture mode, the PNG reader and pixel hash, the GPU lease, copied from 3517's |
| `lane.json` | | runs alone: the GPU lease, the app's window and cargo builds |

## What the base does

The app's view (`crates/deep-app/src/scene_view.rs`) holds two forms of a revision: the whole document, which the 3D
frame is evaluated from, and `painter::flat` (`scene_view/painter.rs`), the document with its items cut to the drawn
ones whose kind is one of the 2D kinds (`deep_canvas_marks::scene::KINDS`), which the 2D items' picture is drawn from.
`flat` keeps `shots` and `controls` but drops the `camera@1` item. When the document has a 2D-kind item that draws,
`draw_items` hands `flat` to `deep_marks_raster::Renderer::prepare_typed`, whose `Program::compile` reads each shot a
`stages` control names (`deep-canvas-motion/src/doc.rs`, `controls_of` → `shot_of`) against the cameras in `flat`'s
items, finds none, and refuses with `ref_unresolved: shots/<shot>/camera`. The layer paints that reason in place of
its frame. The lesson in the issue has top-level `group@1` items (`page-hinge`, `shelf-h`), which are 2D kinds; the
castle has no shots, so it draws. 3517's `two-shots.json` has shots but no 2D-kind item, so it draws too.

Expected at the base: the first test fails with a `ref_unresolved` finding naming shot `close-box` and an unpainted
layer. The planted test passes at the base, because the base's view is itself a view that drops the camera from the
items it evaluates a shot with: the check fails on it and names the shot, which is what the twin asserts. After the
fix, the plant must put that wrong program back.

## The surface

Per the design section, GPUI draws the 2D marks and the GPU layer draws 3D scenes, so render-back's one frame is held
in the app by two surfaces: the GPU-layer slot (3D) and the 2D items' picture GPUI composites over it. The fixture's
2D-kind item is a `group@1` with empty params and one 3D child (the box). In 2D it draws nothing (no `outline`, no
`backdrop: below`, and its only child is not a 2D kind), so render-back's frame holds only what the slot holds, and
the slot's own bytes (`frames[].slots[].pixels`, written for the frame captured at `capture_ms`) are compared with
render-back's snapshot by pixel hash (SHA-256 of width, height and RGBA). In 3D the group is the box's parent, as the
lesson's groups are.

The fixture: a perspective camera `cam` whose own pose (straight on from 40 units) differs from the shot's; a flat blue
`sky@1`; an unlit red `material@1`; the `stand` group; a 6 × 3 × 3 `mark.box@1` at the origin under it. The shot
`close-box` names `camera: cam`, `move: hold`, target the origin, orbit azimuth 35°, elevation 25°, distance 20, with
no `start`/`end`; the `stages` control `view` has default stage `close`, which names the shot, so at every `t` the
frame is the shot's. At distance 20 with a 30° field of view the box fills the middle of the 320 × 240 frame.

## How it runs

On a Mac of a reference model (`scripts/benchmark.mjs`), with the CLI built (`npm run build --workspaces`):

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/5826-redraft-b
```

It builds `deep-app` (release, `--features canvas-fixture`), `deep-show` and `deep-hook`, takes the GPU lease
(`~/.cache/deepbuild-gpu/lease`), starts a hub with one panel `main` at `[0, 0, 320, 240]`, presents the fixture with
`deep show --doc 01JB5826B00000000000000001 --document … --t 2s --size <slot> --snap --json`, pauses the playhead at
2 s, and runs the app's window for 10 s with that revision and the pause handed at 500 ms, capturing at 8 s. Proof files
go to `$TMPDIR/deep-5826-proof/`.

On any other machine each test skips as `BLOCKED` (not macOS: no Metal device) or `INCONCLUSIVE` (a Mac that is not a
reference model); a window that draws nothing, a hub that doesn't start or a build that fails is `BLOCKED`. Nothing
here passes without the frame drawn and compared.

## What the test reads

- Report fields: `scale`, `frames[].at_ms`, `frames[].slots[]` (`layer`, `frame_seq`, `path`, `t`, `pixels`),
  `frames[].reasons[]` (`layer`, `reason`), `frames[].capture`.
- Scenario keys: `evidence`, `window`, `decode_ms`, `run_ms`, `revisions[].at_ms`, `revisions[].presented`,
  `replies[].at_ms`, `replies[].reply`, `capture_ms`, `out`.
- Hub: `canvas.drawn` (`presented[].doc`, `rev`, `rect`, `layers[].doc`, `layers[].layer`) and `canvas.user` input
  `control: playhead`.
- `deep show` reply: `outcome: presented`, `issues`, `rev`, `snapshots[0].sha256`.

## The test and its planted twin

| Test | Passes when | Fails on |
|---|---|---|
| shipped | no reason for the layer contains `ref_unresolved`, the layer is painted from a slot, the report gives reasons, and the captured slot's pixel hash is render-back's at 2 s | the base (`ref_unresolved: shots/close-box/camera`, nothing painted); a view that draws the camera's own pose or a frame unlike render-back's |
| planted `drops_camera_from_shot_items` | a reason for the layer contains `ref_unresolved` and names `shots/close-box/camera`; the failure text names shot `` `close-box` ``, read from the app's reason | a fix with no plant; a plant that fails without naming the shot |

The planted program is selected by `DEEP_CANVAS_PLANT=drops_camera_from_shot_items` in the app's environment: a view
that drops the camera from the items it evaluates a shot with. The implementing agent adds it under the
`canvas-fixture` feature, as `draws_at_first_camera` and the other plants are.
