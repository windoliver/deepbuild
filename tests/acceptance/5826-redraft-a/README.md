# Blind redraft of #5826 AC1: read the app's view where it holds the 2D items

Written blind at base `dd5bb7de3` for one criterion of issue #5826 ("The app shows a blank window for the
energy-stores lesson ..."). The implementing agent doesn't edit these files (AGENTS.md, Proof). A person approves the
swap.

The criterion, AC1 `#5826.bd000a48`:

> A document whose shots name its camera draws in the app's view with no `ref_unresolved`, equal by pixel hash to
> render-back's frame at a set `t`. A planted view that drops the camera from a shot's items fails, naming the shot

`ac1-stage-shot.test.ts` here replaces `../5826/ac1-stage-shot.test.ts`, and `fixtures/stage-shot.json` here replaces
`../5826/fixtures/stage-shot.json`. `../5826/ac2-lesson-not-blank.test.ts` stays where it is, with `../5826/helpers.ts`.
`helpers.ts` here is a trimmed copy of `../5826/helpers.ts` (nothing imported across folders).

## What was read

The issue, AGENTS.md, the design section it links (`node scripts/design-section.mjs --issue 5826`: "Draw path: GPUI or
the GPU layer"), the original suite at `2737bae862` (README, `ac1-stage-shot.test.ts`, `helpers.ts`, the fixture, lane,
tsconfig), the dispute, and at the base, for facts only: `crates/deep-app/src/canvas_fixture.rs` (what a frame reports:
`slots[] {layer, frame_seq, path, t, pixels}`, `reasons`, and `capture`, "the window as the compositor received it", and
the report's `scale`), `crates/deep-app/src/gpu_view.rs` (`take_frame`), `crates/deep-canvas-marks/src/scene.rs` and
`scene/placed.rs` (where a `text@1` is placed), `crates/deep-show/src/forms.rs` (the `text@1` params: no `at`),
`tests/acceptance/3517/fixtures/text-over-box.json` and `tests/acceptance/3517/ac4-text-over-box.test.ts` (a `text@1`
placed by `at.pos`, read from the window's capture over the slot); `../1015-redraft-4609/` and `../1016-redraft-4578/`
for a redraft's shape.

## The dispute, weighed

1. **The note was not off the frame.** Upheld. `text@1` has no `at` param (`forms.rs` lists its fields; `at` isn't one),
   and the marks place a `text@1` at the item's `at.pos` (`placed.rs`, `scene.rs`), as #3517's `text-over-box.json`
   does. With `params.at: [-400, -400]` and no `at.pos`, "Stage" draws at the frame's top left, so the original
   fixture's claim that neither 2D item draws a pixel is false.
2. **The slot is the wrong surface.** Upheld. The design section draws every 2D mark through GPUI and the 3D scene
   through the GPU layer; a GPU-layer surface is composited by GPUI. So the slot holds the 3D layer only, and the text
   reaches the window over it, which is what #3517's AC4 reads (the text in the window's capture, the slot beside it).
   Render-back's frame holds both. A slot compared with render-back's whole frame then fails on a correct view as soon
   as any 2D item draws, which the issue's case is about (2D items beside staged shots). The dispute's Mac reading
   (run mac5826b: window capture equal to render-back's, 0 of 307,200 pixels; the slot 959 pixels off, the text) fits
   this; it was not rerun here.

## What changed from the original

| | Original (`../5826/`) | Here |
|---|---|---|
| The fixture's `note` | `params.at: [-400, -400]`, meant to be off the frame, drawn at the top left | `"at": { "pos": [0, 0, 0] }` on the item, no `params.at`: drawn at the top left on purpose, where the original drew it, so a 2D item the 2D raster draws is in both frames |
| The app's view read | the captured frame's slot bytes (`slots[].pixels`) | the captured frame's window (`frames[].capture`), which holds the slot and the 2D items GPUI draws over it |
| Its size | the slot's | the window's at its scale: the window is the panel's 320 × 240, render-back is asked for `slotSize` of it at the report's display scale (640 × 480 at 2×), so the two are the same size where the panel fills the window |
| Unchanged | | the hub, `deep show --t 6s --size --snap`, the 0.5 s playhead reply pausing at 6 s, the 8 s capture, the slot's `t` checked against 6 s (4,233,600,000 flicks), no `ref_unresolved` in any frame, a painted slot for the layer, the plant name and meaning, the failure line `shot "<name>": ...` naming `shots/<name>/camera`, the BLOCKED/INCONCLUSIVE legs |

The fixture keeps a camera `cam`, a timeline shot `opening` (0 to 2 s), a shot `close` named by the default stage of the
`stages` control `beat`, both naming `camera: cam`, a group, two boxes (3D items), the drawn `text@1` and the hidden
`overlay.text@1`.

## Run it

```sh
npm ci                                   # once, if node_modules is missing
scripts/lease npm run build --workspaces # the test runs the built CLI: deep hub run, deep show
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5826-redraft-a/tsconfig.json
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5826-redraft-a --no-file-parallelism --silent=false --reporter=verbose
```

As the original: the file builds `deep-app` (`--release --features canvas-fixture`), `deep-show` and `deep-hook`; hubs
run under `/tmp/dh5826-*` and are stopped by PID; proof goes to `$TMPDIR/deep-5826-redraft-a-proof/` (render-back's
frame, each report, each window capture) and lines starting `PROOF #5826`. `lane.json` runs the folder alone (the GPU).

## Report fields and scenario keys relied on

Scenario: `evidence`, `window`, `decode_ms`, `run_ms`, `revisions: [{at_ms, presented}]`, `replies: [{at_ms, reply}]`,
`capture_ms`, `out`; `DEEP_CANVAS_PLANT=drops_camera_from_shot_items` (the work adds it). Report: `scale`, and each
frame's `at_ms`, `slots[] {layer, frame_seq, path, t}`, `reasons[] {layer, reason}` and `capture`. The compared frame is
the first frame with a `capture`; its slot for the layer must be there and its `t` must be 6 s.

## Outcomes

- Pass: no frame's reasons start `ref_unresolved`, some frame paints the layer's slot, the captured window frame's
  slot was evaluated at 6 s, and the window's capture hashes to render-back's frame of that revision at 6 s.
- The plant passes only when the check finds a `ref_unresolved` reason naming `shots/opening/camera` or
  `shots/close/camera`, in a line starting `shot "<that name>":`.
- Off macOS: skipped `BLOCKED`; a Mac that isn't a reference model: skipped `INCONCLUSIVE`; the GPU lease, a window that
  draws nothing, missing hub parts or CLI, or a blank render-back: `BLOCKED`. None is a pass.

## Runs

None. This is Linux, where the test skips `BLOCKED` before any build, and this worktree has no `node_modules`, so
neither vitest nor the typecheck ran. Both are for the Mac.
