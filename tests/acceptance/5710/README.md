# Acceptance tests for #5710: the app's 3D view declares the operators of the document it draws

Written first, blind, from issue #5710 (Background, Scope, three acceptance criteria) and base commit `d4164943b0`, by a
job that never saw an implementation; no other branch, worktree or pull request was read. The issue links no design
section (`node scripts/design-section.mjs --issue 5710`). The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job.

## What was read

- At the base, for surfaces: `crates/deep-app/src/scene_view.rs` (`open`, `render`, `Told`, the view kept per layer),
  `crates/deep-app/src/show.rs` (`Presented::from_json`, `keep_views`, the panel's `reasons`),
  `crates/deep-app/src/canvas_fixture.rs` and `probes/canvas.rs` (#1485's `deep-app --canvas <scenario.json>`, macOS
  only, with #2494's slot captures), `crates/deep-gpu/src/view.rs` (`render`'s `undeclared_pass` refusal) and
  `crates/deep-gpu/tests/noop.rs` (the noop lane's probe module), `crates/deep-effects-render/src/frame.rs` (`Shared`'s
  `passes`, `operator_marks`) and `docops.rs` (`mark_of`: `op.<item>`).
- For conventions and fixtures: `tests/acceptance/2494/` (the window run, its probe, PNG reading, the sliding-box scene),
  `tests/acceptance/429/` (the composed `field` compute operator and the `stripes` pass that reads it), `5351/` and
  `5310/` (README, lane, BLOCKED off macOS, a Rust test run from a node test), `4619/` (twins in line form),
  `scripts/proof-change.mjs` (`criterionId`).

## Criteria

IDs are `#5710.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, white space collapsed, as
`criterionId` works it out. The issue writes its criteria as a numbered list, not `- [ ]` boxes, so the proof scripts
read none from it until they are boxes; with the text unchanged the IDs stay these.

| AC | ID | Criterion, short | Test | Expected base reading | Planted twin |
|---|---|---|---|---|---|
| 1 | `#5710.c1df6f19` | a document with a `gpu.compute@1` and a `gpu.pass@1` reading it draws in the app's window, the pass's effect in the picture | `ac1-window-draws-operators.test.mjs` | BLOCKED off macOS; on a Mac FAIL: the layer's reason is ``undeclared_pass: `op.rows` isn't one of scene3d@1's passes`` | the merge base itself |
| 2 | `#5710.89d8df32` | a revision adding an operator to a document on screen draws with it, the view not reopened | `ac2-revision-adds-operator.test.mjs` | BLOCKED off macOS; on a Mac FAIL: the same reason once the second revision is handed | the merge base itself |
| 3 | `#5710.9da31b5d` | a module handing back a pass it doesn't declare is still refused with `undeclared_pass`, naming it | `ac3-undeclared-pass.test.mjs` over `undeclared.rs` | PASS | `view-takes-undeclared-pass` |

Test titles:

- `AC1 #5710.c1df6f19 in the app's window a document with a gpu.compute@1 item and a gpu.pass@1 item reading its rows draws with no reason, and the pass's stripes are in the picture where the document without them has none`
- `AC2 #5710.89d8df32 a revision that adds a compute and a pass operator to a document already on screen draws with them in the same view, its frame numbers running on, with no reason`
- `AC3 #5710.9da31b5d a module that hands back on the first frame an operator pass it never declared is refused with undeclared_pass naming it`
- `AC3 #5710.9da31b5d a module that hands back an undeclared pass after frames that drew is refused with undeclared_pass naming it`

## The surfaces

**The app's window (AC1, AC2).** `deep-app --canvas <scenario.json>` in a release build with the `canvas-fixture`
feature: the canvas panel alone in the app's real window, handed each scenario revision as `follow` hands the hub's.
The scenario's `evidence` folder holds each document under its SHA-256, and each revision presents one writer layer
`main` whose `scene` is that hash, so the panel opens one 3D view for the layer and keeps it across revisions. The
report's frames give each layer's `reasons` and its painted `slots`, and a frame at or after each `capture_ms` writes the
slot's own bytes as a PNG. Before each run a run with no revision checks that the window draws on this machine; if it
doesn't, the test fails `INCONCLUSIVE`. `--canvas` exists only on macOS, so off macOS both tests fail `BLOCKED` before
building anything. Nothing passes there.

The documents (`helpers.mjs`): #2494's 512 × 256 scene of a red unlit box sliding under a flat blue sky
(`plainScene`), and the same with two operator items (`sceneWithOperators`): `rows`, a `gpu.compute@1` writing each of
its 64 u32 elements its own index, and `stripes`, a `gpu.pass@1` in the effects chain reading `rows` by
`pixel.x mod 64` and showing it as grey (429's `field` and `stripes`). The pass's effect is judged on a row an eighth of
the way down, in the sky: along it, in every 64 px period (or 128 or 256, should the meter draw the pass at a reduced
resolution), luma late in the period exceeds luma early in it by more than 40. The plain scene's flat sky has no such
ramp.

- **AC1**: the operator document alone; no frame of the run gives the layer a reason, and the slot captured at 3 s is
  striped. Then the plain document alone: no reason, and its slot is not striped.
- **AC2**: the plain document at 0 ms, then a revision of the same document and layer with the two operators at
  2500 ms. No frame gives a reason; the slot captured at 2 s, before the handover, is not striped; the slot captured at
  5.5 s is. "Without reopening the view" is read from the slot's `frame_seq`, the view's own frame count, which a new
  view starts again from 1: across the run it never falls, and the striped frame's is past the one before the handover.
  The sliding box makes the first revision draw every frame, so a reopened view would show a fall.

**The GPU layer's view (AC3).** `deep_gpu::view::View` on the noop backend (as `crates/deep-gpu/tests/noop.rs` makes
one), over a module that declares one geometry pass `draw` and hands back `draw` plus an undeclared pass: `op.sneak` on
the first frame, or `op.late` on the fourth after three frames that drew. The frame is refused with an error starting
`undeclared_pass` and naming the pass in backticks, and the refused frame gives its slot back. The Rust tests live in
`undeclared.rs`, built as deep-gpu's `[[test]] acceptance_5710_undeclared`; `ac3-undeclared-pass.test.mjs` builds and
runs it once and passes each node test when its Rust test is `ok`. The module's `passes()` answers the same every
frame, so the tests hold whether the view reads the plan once or again each frame.

## Planted twins

`twins.json`: AC3 to `view-takes-undeclared-pass` (`twins/view-takes-undeclared-pass/lines.json`), a `View::render`
that files a pass no module declares after the declared ones instead of refusing it: both AC3 tests fail, the frame
drawing. AC1 and AC2 have no twin: a program that declares a document's operators only on its first frame can't be
written blind against the base, whose view declares none; the merge base itself is their failing program, refusing
the frame with `undeclared_pass` naming `op.rows`.

## Run them

```sh
npm ci --ignore-scripts
node scripts/throttle.mjs test --wait 60 -- node --test 'tests/acceptance/5710/*.test.mjs'
```

ac1 and ac2 run on macOS with the screen unlocked: each file builds `scripts/lease cargo build --locked --release -p
deep-app --bin deep-app --features canvas-fixture` once into `$CARGO_TARGET_DIR` or `target/`, copies the binary out,
and opens the window, not focused, for about 4 to 6 s a run (three runs in ac1 with the probes, two in ac2). ac3 runs
anywhere: `scripts/lease cargo test --locked -p deep-gpu --test acceptance_5710_undeclared --no-run`, then the binary.
Every folder the tests make is under the OS temp folder and removed after. The suite runs alone (`lane.json`).

## Base run

See `BASE-FAILURE.txt`.
