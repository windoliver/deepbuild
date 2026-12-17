# Acceptance tests for #5916: a driver on a builder's outline point

Written first and blind, from issue #5916 and base commit `d9d8601feb`, by a job that never saw an implementation, any
other worktree, branch, commit after the base, pull request or issue comment. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5916: a driver whose target is a point of a `lathe@1`'s `outline` (`items/vase/params/outline/2/0`) gets the
  document refused, `bad_doc at items/vase/params/outline: marks2d.frame can't evaluate this`, where a driver on
  `at/scale/1` presents. Its repro: `crates/deep-show/gallery/scene3d_02_potter.json` with the `rise` driver replaced by
  one on `items/vase/params/outline/2/0`, expression `0.27 + 0.1 * h`, `h` = `game.height`.
- Design: `docs/canvas-primitives.md` Driver (a driver writes any numeric path a channel may; a list index past its end
  is refused, so point 2 of a five-point outline is a valid target); `docs/technical-design.md` Driver.
- At the base, for surfaces only: `crates/deep-show/src/frames.rs` (`op_issue`, the source of `… can't evaluate this`;
  `eval`'s `paths`, `track` and `issues`), `crates/deep-show/src/hub/call.rs` (`Eval`), `crates/deep-play/src/read.rs`
  (`values`: an item path reads the frame's evaluated fields, or the frame's document for a 3D kind's params),
  `crates/deep-canvas-marks/src/scene/placed.rs` (`group@1` with an `outline` goes to `union_outline`),
  `crates/deep-show/gallery/scene3d_02_potter.{json,wat,wasm}` (the program: each `pull` press more than 30 steps after
  the last adds 0.2 to `height`, capped at 1), `crates/deep-show/tests/logic_canvas.rs` and
  `physics_bake_fires_1075.rs` (a `deep-show run` scenario, a gallery program in the evidence store, presses on an
  `eval`'s `track`), and `tests/acceptance/5710/` and `5327/` (building through `scripts/lease`, `lane.json`).

## Files

- `helpers.mjs`: builds `deep-show` (`scripts/lease cargo build --locked -p deep-show --bin deep-show`) into
  `$CARGO_TARGET_DIR` or `target/` and copies it to a temporary folder; writes the potter's program into a temporary
  evidence store under its SHA-256; makes the repro document; runs one `deep-show run` scenario of a `deep_show` and
  the given calls.
- `outline-driver.test.mjs`: the two tests.
- `lane.json`: the folder runs alone, since it builds the binary.

## Criterion

The ID is the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space collapsed.

| ID | Criterion | Test titles |
| --- | --- | --- |
| `#5916.b1c21445` | a driver may move a builder's outline points, as it moves any other number in an item's params, and marks2d leaves scene3d's builder items alone. | `#5916.b1c21445 the potter whose driver targets items/vase/params/outline/2/0 presents with no issue at the vase's outline, and at h = 0 the point reads 0.27`; `#5916.b1c21445 after five pulls raise game.height to 1 the driver moves the vase's outline point 2 to 0.37 as the clay ball's driver moves its radius to 0.05, with no issue at the vase's outline` |

## Expected values, from the issue

- The document: the potter gallery example with `rise` removed and the driver `swell` added, target
  `items/vase/params/outline/2/0`, expression `0.27 + 0.1 * h`, `h` = `game.height`. The other two drivers stay.
- It presents (`deep_show` outcome `presented`), and no issue in the presentation or a frame names
  `items/vase/params/outline` (the issue's `bad_doc` and `bad_paint` both did).
- At h = 0 (t = 0) outline point 2 reads `[0.27, 0.3, …]`; at h = 1 it reads `[0.37, 0.3, …]`: the driver's
  expression at those `h`, the point's height untouched.
- "As it moves any other number in an item's params": in the same frames the `clay_r` driver on
  `items/clay/params/radius` reads 0.16 and 0.05.

## Readings where the issue leaves a choice

- The surface is `deep-show run`'s `eval` with `paths` (#1918: item paths whose values it answers), the smallest real
  one where a driven param is read; no picture, so no GPU is needed.
- h = 1 comes from five `pull` presses on the eval's `track`, at 0.5 s, 1.5 s, … 4.5 s (60 steps apart, past the
  program's 30-step slump window), read at t = 6 s within the 10 s span.
- "marks2d leaves scene3d's builder items alone" is read as: neither the presentation nor a frame raises an issue at
  the vase's outline, and the driven point reaches the evaluated params.
- Numbers compare within 1e-6.

## The wrong program

The base itself: the issue reports the repro refused there. No twin.

## Run it

```sh
npm ci --ignore-scripts
node scripts/throttle.mjs test --wait 60 -- node --test 'tests/acceptance/5916/*.test.mjs'
```

Every folder the tests make is under the OS temp folder and removed after. Nothing leaves the machine.
