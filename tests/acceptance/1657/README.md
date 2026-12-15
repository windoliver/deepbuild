# Acceptance tests for #1657: pass times read after their passes finish

Written first, blind, from issue #1657 (its text, Scope, three acceptance criteria and Proof line, and its one comment),
the design sections it links and the base: this worktree's HEAD `2787cb642` (the merge of #4992), by a job that never
saw an implementation; none existed, and no other worktree, branch, PR or stash was read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live (`gh issue view 1657 --repo windoliver/deepbuild`). Each test's title starts `AC<n> #1657.<id>`, the
  first 8 hex digits of SHA-256 of the checkbox's text, trimmed, white space collapsed (`scripts/proof-change.mjs`,
  `criterionId`): AC1 `#1657.3a6cb97c`, AC2 `#1657.51856ca4`, AC3 `#1657.81cae513`.
- `node scripts/design-section.mjs --issue 1657`: Meter and degrade ladder ("A frame's GPU time is the time covered by
  at least one of its passes, read from their timestamps") and GPU surface, in `docs/canvas-primitives.md`.
- #404's text, for its frame-budget rule (its part #1899: "unresolved frames never PASS").
- At the base, for call shapes only: `crates/deep-gpu-layer/src/{live,liveview,budget,calibrate,opframe,testgpu}.rs`,
  `crates/deep-gpu/src/frame_budget.rs`, `crates/deep-show/src/efficiency.rs`, `crates/deep-effects-render/src/docops.rs`
  (an operator item's pass is named `op.<item>`), deep-show's `--planted` parse in `main.rs`, `benchmarks/canvas.mjs`
  (how `settle` is driven) and the sibling suites `4744/` (build and run helpers, style), `2742/` (README), `483/` and
  `484/` (a `gpu.compute@1` item's fields). Nothing is imported from another suite.

## What the base does

- **The live meter** (`live.rs`, `run`): at this base the frame's main timer already resolves in a submission of its
  own after `memory::drain` (`Timer::resolve_after`, #239); the issue's line `live.rs:1726` is from main 9f2f5507 and
  has moved. A held frame's timer still resolves in the held frame's own encoder (`tim.resolve(&mut enc)`). An end at
  or before its begin is read as `max(end, begin)`, a zero-length interval: no pass is marked missing.
- **deep_show's pass time** (`efficiency.rs`, `View2d::draw` and `pass_time`): the bench pass's two timestamps are
  resolved and copied in the same encoder as the pass, and read as `end.saturating_sub(begin)`, so a zero or stale end
  reads 0 ns. The `settle` sample reports only `gpu_ms`, that pass's time plus GPUI's frame; the pass time alone isn't
  in the reply.
- **The calibration code** (`calibrate.rs`, `Clock::run`) and `opframe.rs` resolve in a submission of their own after
  polling the device. `calibrate` reports each graph's `measured_ns` (per element for the compute fixture
  `fixture.fbm_elements@1`, at 1,048,576 elements).
- **The frame budget** (`budget.rs`, `measure`; `deep_gpu::frame_budget::reading`): a frame is `reversed` only when an
  end is strictly before its begin, and then the frame is invalid without naming the pass; an end equal to its begin
  adds nothing to the covered time and the frame reads the other passes' time as valid.

## Run

```sh
npm ci                                   # once, if node_modules is missing
NO_COLOR=1 NODE_OPTIONS=--conditions=development node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run tests/acceptance/1657 --configLoader runner --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1657/tsconfig.json   # type-check (exits 0)
```

Each file builds what it drives once, in `beforeAll`, through `scripts/throttle.mjs build`, with the pinned 1.99.1
toolchain first on PATH and `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0` (`helpers.ts`, `buildEnv`):

- `deep-gpu` with `cargo build --locked -p deep-gpu-layer --bin deep-gpu --features test-meter` (AC1, AC3);
- `deep-show` with `cargo build --locked -p deep-show --bin deep-show` (AC2),

and copies it out of `target/debug` (`CARGO_TARGET_DIR` honoured). `lane.json` runs the folder alone: every file reads
GPU times on the Metal device. Off an Apple silicon Mac every test fails with a message starting `INCONCLUSIVE:`, as
does any reply answering `unsupported_platform`; a live meter that doesn't read pass timestamps fails `BLOCKED:`.

## The surfaces under test

| Criterion | Surface | At the base |
|---|---|---|
| AC1 | `deep-gpu run`: `calibrate`, then `live` (`report: ["passes"]`), each frame's `passes[]` `{name, start_ns, end_ns}` | as it is |
| AC2 | `deep-show run`: `settle`, each sample's `pass_ms` and the reply's `calibration.pass_ms` | both new (below) |
| AC3 | `deep-gpu run`: `frame_budget` (`report: ["frames"]`), each frame row `{run, frame, gpu_ms, …}` | the plant is new (below) |

### What the implementer adds for these tests to reach

1. **deep-show `settle`: `pass_ms` on each sample.** deep_show's pass time: the frame's bench pass, from its own
   timestamps, in ms; `null` when it has no reading. It is the pass alone, without GPUI's frame (`gpu_ms` keeps both).
2. **deep-show `settle`: a call field `calibrate: true`, and the reply's `calibration: {pass_ms}`.** The calibration
   code's reading of the last patch's frame pass: that pass drawn again back to back in submissions of its own, each
   bracketed by its timestamps and resolved after they complete, as `calibrate.rs`'s `Clock::run` times a graph (or
   through the one helper the Scope asks every caller to share), the median of its frames in ms.
3. **deep-show `--planted resolves_in_pass_encoder`** (a scenario's `planted`): deep_show's bench pass resolves and
   copies its timestamps in the pass's own encoder, as the base does, and reads them through the same reader.
4. **deep-gpu `frame_budget`: a test build's call field `stub_pass_ends`,** `[{run, frame, pass, end: "at_begin" |
   "before_begin"}]`: after the timer reads frame `frame` of run `run` (run 0 is the warm-up, 1 to 5 are timed), the
   pass named `pass` has its end tick set to its begin tick (`at_begin`) or to its begin tick less one
   (`before_begin`). A shipped build refuses the field, as it does the other `stub_*` fields.
5. **deep-gpu `--planted reader_saturates_to_zero`**: the pass-time reader reads an end at or before its begin as
   0 ns for that pass, so the frame reads the time the other passes cover.

For AC3 the tests look for, in the planted frame's row (`report: ["frames"]`): `gpu_ms` `null`, the word
`INCONCLUSIVE` and the pass's name (`op.c1`, `op.c2`) anywhere in the row. Which fields carry them is the implementer's
choice.

## The fixture

- **Three compute passes** (`helpers.ts`, `threePassPayload`): a `scene` document, 256 × 256, budget class `showpiece`
  (10 ms, so three passes of about 1 ms sit inside it), a camera, one box and three `gpu.compute@1` items `c0`, `c1`,
  `c2` (passes `op.c0`, `op.c1`, `op.c2`). Each is the calibration run's own compute fixture `fixture.fbm_elements@1`
  (six octaves of fbm per element, written to storage), with `elements` set to 1 ms ÷ the calibration run's
  `measured_ns` for that graph, rounded to its 64-wide workgroup. Each declares the larger of that per-element time and
  the check's `estimate_ns` (from `check_operator`), so no declaration is understated.
- **AC1** runs `calibrate`, then `live` at 60 fps for 130 frames, and judges frames 31 to 130: the first 30 let the
  session open and its pipelines compile. Every one of `op.c0`, `op.c1`, `op.c2` in each judged frame must read
  `end_ns − start_ns` from 0.5 to 2 ms.
- **AC2**: a `board` of full-surface `rect@1` washes (1280 × 800) in one agent's layer; 12 patches, each creating or
  deleting one small rect, so every frame changes the layer's mark count and redraws the whole board in one pass. A
  first `settle` at 100 washes reads the calibration code's time for the pass; the second, sized to `100 ÷ that time`
  washes, is judged. Its calibration reading must fall from 0.5 to 2 ms (else INCONCLUSIVE: the pass isn't "such a
  pass"), and every sample's `pass_ms` within 25% of it.
- **AC3**: the same three compute passes at a fixed 65,536 elements (the criterion names no time);
  `frame_budget` with 0.5 s a run at 60 fps (30 frames), 10 warm-up frames; `op.c1`'s end planted at its begin in run 1
  frame 3, and `op.c2`'s end before its begin in run 2 frame 5.

## Criteria → tests

| Criterion | Test (file: title) | What fails it |
|---|---|---|
| AC1 | `ac1-live-passes.test.ts`: "on the M1, 100 live frames of three compute passes, each sized to about 1 ms by the calibration code, read every pass between 0.5 and 2 ms" | a pass of a judged frame reading under 0.5 ms (a zero or stale end) or over 2 ms, or missing; then, with every reading in range, any machine but the M1 (INCONCLUSIVE, the readings in the message) |
| AC2 | `ac2-deep-show-pass-time.test.ts`: "deep_show's pass time for a pass of about 1 ms is within 25% of the calibration code's reading of it, every frame" | a sample's `pass_ms` missing or more than 25% off the calibration reading; no calibration reading |
| AC2 twin | the same file: "the planted same-encoder resolve reads 0 and fails" | under `resolves_in_pass_encoder`, no pass time reading 0, or every one within the bound |
| AC3 | `ac3-budget-missing-end.test.ts`: "a planted end at or before its begin makes that frame's budget reading INCONCLUSIVE, naming the pass" | a planted frame's row with a `gpu_ms`, or without `INCONCLUSIVE` and the pass's name; run 1 frame 4, unplanted, without a positive `gpu_ms` |
| AC3 twin | the same file: "a reader that saturates a planted end to 0 passes that frame's budget and fails" | under `reader_saturates_to_zero`, the planted frame without a `gpu_ms`, or the criterion's check passing |

## Deviations and open points

- **The M1.** AC1 says "On the M1". This job's machine is a Mac17,10 (Apple M5 Max); no M1 is attached. The test runs
  on any Apple silicon Mac and judges the readings there: out of range is a failure anywhere; in range off the M1
  (`sysctl machdep.cpu.brand_string` other than `Apple M1`) fails `INCONCLUSIVE:` with the readings, never a pass.
  AC2 and AC3 name no machine and are judged on any Apple silicon Mac.
- **The base and AC1.** AC1 says the merge base must read a zero or repeated end at least once in 100 frames, "if the
  base never does in 100 frames, the issue is BLOCKED with that reading". At this base the live meter's main timer
  already resolves after the frame (#239's `resolve_after`); `BASE-FAILURE.txt` records what the base read here. That
  base clause is a reading for the implementer's report, not a test: the test judges the branch.
- **"100 live frames"** is read as 100 frames after 30 opening frames, all 100 judged; a pass missing from any of them
  fails.
- **"Sized to about 1 ms by the calibration code"** is read as the calibration run's per-element time for its own
  compute fixture, scaled to 1 ms; the passes run that fixture's steps.
- **AC2's "one such pass"**: deep_show's pass time exists only for the `settle` bench pass, a render pass of 2D marks,
  never a compute pass, and the base's calibration code times operator graphs, never that pass. So "such a pass" is a
  bench pass the calibration reading puts at 0.5 to 2 ms, and both readings are new surfaces (items 1 and 2 above). If
  the owner meant a compute pass timed by deep_show, AC2 needs a redraft and a deep_show surface that runs one.
- **AC2 is judged on every sample**, not one: the issue's title asks that deep_show's pass time never read a zero or
  stale end.
- **AC3's "that frame's budget reading"** is read as the frame's row under `frame_budget`'s `report: ["frames"]`. The
  live meter's half of the Scope ("the meter marks that pass missing") has no criterion and no test here.
- **AC3's planted end** is a call field, not a `--planted` program, because the twin's saturating reader takes the one
  `--planted` slot and must run on the same planted end.
- No test checks "through one helper every caller shares" (Scope): it is code structure, not behaviour.
