# Blind redraft of #1657's AC1 and AC2

Written blind, from issue #1657 (its text, Scope, three acceptance criteria, Proof line and its one comment), the design
sections it links, the first blind draft at `tests/acceptance/1657/` and the base: this worktree's HEAD `baccfe4bf`
(main's `2787cb642` plus that first draft). No implementation was read: no other commit, branch, worktree, PR, stash
or reflog. The implementing agent doesn't edit these files (AGENTS.md, Proof). AC3 isn't disputed and stays with the
first draft; this folder replaces the first draft's `ac1-live-passes.test.ts` and `ac2-deep-show-pass-time.test.ts`.

Titles start `AC1 #1657.3a6cb97c` and `AC2 #1657.51856ca4`, as in the first draft.

## What was read

- The issue, live (`gh issue view 1657 --repo windoliver/deepbuild`), and `node scripts/design-section.mjs --issue
  1657`: Meter and degrade ladder, GPU surface (`docs/canvas-primitives.md`).
- The first draft: README (its "What the implementer adds" list is this redraft's contract too), `helpers.ts`, the
  three test files, `lane.json`, `BASE-FAILURE.txt`.
- At the base, for call shapes only: `crates/deep-gpu-layer/src/calibrate.rs` (the fixture `fixture.fbm_elements@1`,
  `measured_ns` per element at 1,048,576 elements), `crates/deep-canvas-effects/src/check.rs` (`MAX_ELEMENTS`
  1,048,576; `repeat@1` with a constant `count` up to 64, at most 256 trips an invocation; the estimate multiplies a
  step's cost by its trips), `crates/deep-canvas-effects/src/graph.rs` (`repeat@1`'s `count`, `index`, `accumulate`,
  `body`), `crates/deep-canvas-effects/src/shipped.rs` (a shipped `repeat@1`), `crates/deep-gpu-layer/src/live.rs`
  (each frame's `passes[]`; an end is read as `max(end, begin)`), `crates/deep-gpu-layer/src/main.rs` (`--planted`
  names), `crates/deep-show/src/efficiency.rs` (`settle`, `View2d::upload`, `upload_all`, `draw`, `pass_time`,
  `Painter::open`), `crates/deep-replica/src/{lib,scene3d}.rs` (`headless_context_with`), `benchmarks/canvas.mjs`
  (the #854 board and how `settle` is driven).

## Why the first draft's AC1 and AC2 couldn't read

- **AC1.** It sized each pass as `elements = 1 ms ÷ measured_ns`. On an M5 Max the calibration run reads
  `fixture.fbm_elements@1` at under 1 ns an element, so that is past `check_operator`'s 1,048,576-element limit and the
  operator is refused (`operator_limit`, `elements is 1 to 1048576`) before any live frame.
- **AC2.** Its `flip` rect had no `layer`, `at` or `paint`, so it never became a mark: every patch left the layer's
  mark count and key as they were, `View2d::upload` found no damage and the frame redrew nothing (`uploaded_bytes` 0,
  `marks` `{"marks2d.frame": <washes>}`), and the bench pass read about 0.005 to 0.015 ms whatever the wash count.

## What this redraft changes

- **AC1's passes** (`helpers.ts`, `sizedByCalibration`, `fbmRepeatOperator`): each of `c0`, `c1`, `c2` is a
  `gpu.compute@1` operator whose element takes the calibration fixture's step, six octaves of `fbm@1`, `trips` times at
  points shifted by the trip's index, sums them in a `repeat@1` accumulator and writes the sum to storage. With `ns` the
  calibration run's `measured_ns` for `fixture.fbm_elements@1`, `trips` is the fewest from 1 to 64 that keeps
  `1 ms ÷ (trips × ns)` within 1,048,576 elements, and `elements` is `1 ms ÷ (trips × ns)` rounded to the 64-wide
  workgroup. The operator declares `trips × ns` a element, or the check's `estimate_ns` when that is larger. On any
  Apple silicon Mac this stays within the operator limits: 64 trips cover a GPU 64 times faster than the one that
  needs one. The document also carries a channel that slides the box across the transport span, so every live frame
  draws and runs the three passes (a still scene draws nothing; below).
- **AC1's twin** is new: the first draft had none. Under `deep-gpu --planted resolves_in_pass_encoder` (contract
  addition 6 below) the same 100 frames must read at least one judged pass 0, missing, or ending at or before its begin
  (a stale end, the previous frame's, is before this frame's begin), and fail the 0.5 to 2 ms check. If that plant never
  misreads in 100 frames, the test is `BLOCKED` with the readings, as the criterion says of the merge base.
- **AC2's board** (`helpers.ts`, `washBoard`, `layerCountFlips`): full-surface `rect@1` washes in one layer, and 12
  patches that create and delete one 8 × 8 rect `flip` **in that layer, with `at` and `paint`**, so each frame changes
  the layer's mark count. At the base that is how a patch makes the bench redraw the whole board:
  `View2d::upload` replaces only damaged marks when every layer's mark count is what the GPU holds; when a count moves
  it calls `upload_all`, and `draw` clears the surface and draws every instance (`Redraw::All`). Every judged frame
  then draws the same pass, the washes (plus the 8 × 8 flip on odd patches), which the calibration code's re-draw of the
  last patch's pass reads too. Sizing is the first draft's: a first `settle` at 100 washes, the judged one at
  `100 ÷ its calibration reading` washes (at most 20,000), INCONCLUSIVE unless that reading is 0.5 to 2 ms.

## What the base does (probed on this Mac)

December 7 2026, Mac17,10 (Apple M5 Max), debug builds of the base, run through `scripts/throttle.mjs test`. The probe
scripts were scratch files, not part of this suite.

- **deep-gpu `calibrate`**: `fixture.fbm_elements@1` `measured_ns` 0.1874 an element (five p95s 0.18732 to 0.18736;
  `estimate_ns` 0.2174). The redraft sizes that to 6 trips × 889,536 elements, and `check_operator` accepts the
  operator (`outcome` `accepted`, reached naga, pipeline and gpu).
- **The live call needs motion.** With the first draft's still scene, compute passes appeared in 2 of 130 frames (1
  and 122): a still scene draws nothing (#421, `liveview.rs` `draw`, `frames.changed()`). A time input on the operator
  didn't change that (2 of 130). A channel that slides the box `b0` across the transport span (`helpers.ts`,
  `threePassDoc`) made every one of the 130 frames run the passes. The redraft's document carries that channel.
- **What the base's live meter reads for these passes** (60 fps, frames 31 to 130): `op.c0` 3.0 to 9.2 ms (median
  4.5), `op.c1` 1.6 to 8.2 ms (median 2.0), `op.c2` 2.2 to 9.1 ms (median 4.8). These are too long, not zero or stale:
  this base resolves the main timer after the frame (#239). In each frame `op.c0` and `op.c2` start together (about
  0.01 ms) and end together: the GPU runs the two independent passes at once, so each interval spans both passes'
  work, and `op.c1` starts at `op.c0`'s end. At 240 fps the readings were the same. Chaining the passes (c1 reads c0's
  storage, c2 reads c1's, each `after` the one before) moved the overlap to c1 and c2 and was dropped. One trip at
  1,048,576 elements, which the calibration code puts at 0.196 ms, read a steady 0.95 ms in the live view. So on this
  Mac the live view runs the same graph about 5 times slower than the calibration run times it. **AC1 therefore
  fails here on passes over 2 ms, whatever the resolve does** (see Deviations).
- **AC1's frames.** In the sliding runs `op.c2` was in all 100 judged frames but `op.c0` and `op.c1` in only 60 to 76
  of them, so the check also reads some judged frames as missing a pass. That wasn't traced further.
- **deep-show `settle`** panics at the base before answering (the `Painter::open` device mismatch the brief
  describes). With that one-line change in a scratch build (never committed):
  - the first draft's flip (no `layer`): `uploaded_bytes` 0 and `marks` `{"marks2d.frame": <washes>}` on every
    sample, at 100 and 2,000 washes;
  - the redraft's flip (in the layer, with `at` and `paint`): every sample uploads the whole board,
    `(washes + 1 or 2) × 32` B (3,264 and 3,232 B at 100 washes, 64,064 and 64,032 at 2,000), and `marks` alternate
    `{"marks2d.item":1,"marks2d.frame":101}` and `{"marks2d.frame":100}`. The frame's `gpu_ms` (pass plus GPUI's
    frame) grows with the washes: GPUI's frame alone (1 wash) reads 0.34 to 0.70 ms; at 100 washes most samples read
    0.68 to 0.76 ms and two read 2.94 and 3.09; at 500, 0.61 to 0.77 or 5.1 to 11.8 ms; at 2,000, 9.2 to 21.2 ms, with
    single samples at 0.23 and 0.63 to 0.76. Samples that read only GPUI's time with the washes drawn are the base's
    same-encoder pass time reading 0, the misreading AC2's twin plants. A pass of about 1 ms is therefore near 45
    washes here, which the two-step sizing reaches from a 100-wash calibration reading of about 2.2 ms.

## Run

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 NODE_OPTIONS=--conditions=development node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run tests/acceptance/1657-redraft-ac12 --configLoader runner --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1657-redraft-ac12/tsconfig.json   # type-check (exits 0)
```

Each file builds what it drives once, in `beforeAll`, through `scripts/throttle.mjs build`, with the pinned 1.99.1
toolchain first on PATH and `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`: `deep-gpu` with `cargo build --locked -p
deep-gpu-layer --bin deep-gpu --features test-meter` (AC1) and `deep-show` with `cargo build --locked -p deep-show
--bin deep-show` (AC2), copied out of `target/debug` (`CARGO_TARGET_DIR` honoured). `lane.json` runs the folder alone:
both files judge GPU times in ms. Off an Apple silicon Mac every test fails `INCONCLUSIVE:`; a live meter that doesn't
read pass timestamps fails `BLOCKED:`.

## What the implementer adds for these tests to reach

Items 1 to 3 are the first draft's, unchanged; item 6 is this redraft's one addition (items 4 and 5 are the first
draft's AC3 surfaces, not used here).

1. **deep-show `settle`: `pass_ms` on each sample**: the frame's bench pass from its own timestamps, in ms, `null`
   with no reading; the pass alone, without GPUI's frame.
2. **deep-show `settle`: a call field `calibrate: true`, and the reply's `calibration: {pass_ms}`**: the calibration
   code's reading of the last patch's frame pass, that pass drawn again back to back in submissions of its own, each
   bracketed by its timestamps and resolved after they complete, the median of its frames in ms.
3. **deep-show `--planted resolves_in_pass_encoder`** (a scenario's `planted`): the bench pass resolves and copies its
   timestamps in the pass's own encoder, as the base does, through the same reader.
6. **deep-gpu `--planted resolves_in_pass_encoder`**: the live meter resolves each frame's pass timestamps in the
   frame's own encoder, the one that recorded the passes (as main `9f2f5507` did at `live.rs:1726`), and reads them
   through the same reader. AC1's twin needs it: without it no wrong program of the live meter can be run.

The settle fix the base needs (below, `Painter::open`) is the work's, not a test surface.

## Criteria → tests

| Criterion | Test (file: title) | What fails it |
|---|---|---|
| AC1 | `ac1-live-passes.test.ts`: "on the M1, 100 live frames of three compute passes, each sized to about 1 ms by the calibration code within the operator limits, read every pass between 0.5 and 2 ms" | the operator refused; a pass of a judged frame missing, without an end, or reading under 0.5 ms (a zero or stale end) or over 2 ms; then, with every reading in range, any chip but the M1 (INCONCLUSIVE with the readings) |
| AC1 twin | the same file: "the planted same-encoder resolve in the live meter reads a pass 0, missing or ending before its begin, and fails" | under `resolves_in_pass_encoder`, no judged pass reading 0, missing or ending at or before its begin (BLOCKED), or the 0.5 to 2 ms check passing |
| AC2 | `ac2-deep-show-pass-time.test.ts`: "deep_show's pass time for a whole-board pass of about 1 ms is within 25% of the calibration code's reading of it, every frame" | a sample's `pass_ms` missing or more than 25% off the calibration reading; no calibration reading |
| AC2 twin | the same file: "the planted same-encoder resolve reads 0 and fails" | under `resolves_in_pass_encoder`, no pass time reading 0, or every one within the bound |

## Deviations and open points

- **The M1.** As in the first draft: this job's machine is a Mac17,10 (Apple M5 Max). AC1 judges the readings on any
  Apple silicon Mac and, all in range off the M1, fails `INCONCLUSIVE:` naming the chip. AC2 names no machine.
- **"Sized to about 1 ms by the calibration code"** is read as the calibration run's per-element time for its own
  compute fixture, times the trips each element takes it, scaled to 1 ms. The redraft takes it in a `repeat@1` because
  the calibration code times no other operator and a faster GPU would otherwise need more than 1,048,576 elements.
- **AC1 may not be reachable as written (owner call).** On this M5 Max the base's live meter reads passes the
  calibration code sizes to 1 ms at 1.6 to 9 ms, for two reasons the probes show, neither about when the end is read:
  independent compute passes run at once, so each one's interval spans the other's work, and the live view runs the
  calibration fixture's graph about 5 times slower than the calibration run times it. The test keeps the criterion's
  0.5 to 2 ms and fails on those readings; it doesn't widen the range, add the passes' charges, or rescale by a live
  reading. Whether the M1 reads differently hasn't been run. If the owner means the charged part, or a pass sized by
  the live view's own reading, AC1 needs a redraft that says so.
- **AC1's base clause** ("on the merge base at least one pass reads 0 or repeats the previous frame's end") is read
  through the planted twin: the same-encoder resolve the issue names, run on the branch. A reading of the merge base
  itself is the implementer's report, as the first draft says.
