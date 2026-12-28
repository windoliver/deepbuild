# Blind redraft for #971's budget criterion, judged by the cores left idle

A blind redraft of the timing test for `#971.ae60e422`: "Budgets, measured in the scheduled budget window on a
reference Mac at the merged commit against its merge base; the PR says `Part of #971` until that window closes the
issue; unmeasured is never PASS: `local` adds under 0.6 ms of GPU at 1080p and under 2 ms at 3840 × 2160". Written
for #4688 from the issue, the design and base commit `98d8c9d0e`, by a job that never saw an implementation of
`local` or #971's own tests. It holds the timing rule now on main (#4609): a run counts as loaded by the cores the
machine left idle over it, not by the one-minute load.

## What was read

- Issue #971's body and issue #4609's body.
- `AGENTS.md`; `docs/parallel-proof.md` section 12a (budget windows); `docs/technical-design.md`, How we know version 0
  works and The reference Macs.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`;
  `scripts/loads-lint.mjs`; `scripts/lanes.mjs` and `scripts/lanes-lists.mjs` (lane files).
- For the surface and the documents: `tests/acceptance/418/` (README, `helpers.ts`: the look and the documents),
  `tests/acceptance/2760-redraft-ac8/` (README and `budget-timing.test.ts`: `view3d` with `timings: true` and each
  frame's `gpu_ms`), `tests/acceptance/2844/` (twins.json, lane.json), `tests/acceptance/1555-redraft-4609/` (README),
  `tests/acceptance/1832/README.md` (the line form), `crates/deep-gpu-layer/src/view3d.rs` (that `timings` gives each
  frame `gpu_ms`), `benchmarks/budgets.json` and one task under `benchmarks/tasks/`.

## Run it

Node 24, on macOS. The test times the release `deep-gpu`: it runs `cargo build --locked --release --bin deep-gpu`
itself in a `before` hook and copies `target/release/deep-gpu` (or `$CARGO_TARGET_DIR/release/deep-gpu`) out; build
it first so that step is a no-op:

```sh
npm ci
CARGO_INCREMENTAL=0 cargo build --locked --release --bin deep-gpu
node --test --test-reporter=spec tests/acceptance/971-redraft-4688/budget.test.mjs
```

It must have the machine to itself: `lane.json` puts the folder alone, its reason `timing`, and lists
`budget.test.mjs` as timed. It writes only into temporary folders it deletes.

## The tests

`budget.test.mjs`, two tests, one per size, each registered at the top level under its literal name; both call one
function of the file, `budget`, and each test's own body asserts the verdict is PASS:

- `#971.ae60e422 local adds under 0.6 ms of GPU a frame at 1920 × 1080 to the same frame without it, in five runs after a warm-up`
- `#971.ae60e422 local adds under 2 ms of GPU a frame at 3840 × 2160 to the same frame without it, in five runs after a warm-up`

Each, in order:

1. Off macOS it skips with `INCONCLUSIVE: …`. The release build must succeed.
2. **What is timed is `local` at work** (any Mac): one `deep-gpu run` draws the temple film (120 frames at 60 fps)
   with `local: {strength: 0.5, detail: 1.5}` in the look and the same film with no `local`, capturing frame 0's
   `final`. Each side draws 120 frames, each captured PNG is the test's size, and the two frames' `pixel_hash` differ:
   a program that ignores `local` or skips its pass fails here. `unsupported_platform` skips `INCONCLUSIVE`.
3. **The machine**, read before anything is timed: not one of `references` by model, chip and memory, not on mains,
   Low Power Mode on or unknown, a thermal state other than nominal, or no macOS build skips `INCONCLUSIVE: …`.
4. **The timing**: a warm-up run, then five. A run is one `deep-gpu run` process drawing both films with
   `timings: true`, the side drawn first alternating run by run. Around each run the test takes `idleMark()` and
   `idleSince(mark)` (`idle`, thousandths of a core) and `os.loadavg()[0]` at its start and end (`loads`). Each timed
   film's frame 0 must have the pixel hash checked in step 2. A run's reading is the median `gpu_ms` with `local` less
   the median without, a negative one read as 0. A run draws 240 frames, far over the 100 ms under which `idle` is
   unread.
5. **The judge**: `judgeLimit({ limit, runs, fingerprint, loads, idle })` from `scripts/benchmark.mjs`, with the
   fingerprint read after the runs. PASS passes. INCONCLUSIVE skips with a message starting `INCONCLUSIVE` only when
   the machine is unfit (step 3's reasons) or a run left under 1000 thousandths of a core idle (or unread). Anything
   else fails at the test body's assertion: FAIL, BLOCKED, and INCONCLUSIVE on a fit reference Mac with every run's
   `idle` at 1000 or more.

### The planted load

`timing.mjs` replaces `os.loadavg` with one that answers `cores × 8 + 1` and calls `module.syncBuiltinESMExports()`
before it imports `scripts/benchmark.mjs`, so every one-minute load the test reads and hands the judge is above the
machine's cores. `os.cpus()` is untouched, so `idle` is the kernel's real reading. The test asserts every `loads`
reading is above the cores before it judges. A judge that decides by the load therefore reads INCONCLUSIVE on every
run, and on a fit reference Mac with cores to spare the test fails; the judge on main decides by `idle` and ignores
the load.

### The twin

`twins/judge-reads-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit`: the three lines that read `idle`
(the unread case and the under-one-core case) become a reading of `loads`, INCONCLUSIVE when any run's start or end
load is at or above `cpus().length`, `idle` ignored. Its `find` matches one place in the base's file; the edited file
parses (`node --check`). `twins.json` maps `#971.ae60e422` to it. Under it, on a fit reference Mac with a core or more
idle in every run, both tests fail at `assert.equal(judged.verdict.status, 'PASS', …)` in their own bodies, with the twin's reason naming the
planted load.

## The expected values

- 1920 × 1080: `local` adds under **0.6 ms** of GPU a frame.
- 3840 × 2160: under **2 ms**.
- Five runs after a warm-up each, judged by `judgeLimit`: all five within the limit is PASS, all five over it by
  more than the margin is FAIL.

## Readings where the issue leaves a choice

- **"Adds"**: the difference of the two films' median per-frame `gpu_ms`, drawn in one process, as #2760's redraft
  and #166's suites read "adds". The side without is the same document and look with no `local` field, which is
  what the merge base draws (it has no `local`), so "against its merge base" is held by the side without. The test
  does not build the merge base's binary.
- **Which `local`**: `{strength: 0.5, detail: 1.5}`, off identity in both fields, with `sigma` and `levels` at their
  defaults. The issue says `strength: 0` and `detail: 1` change nothing; a program may skip the pass there, so the
  budget is held where the pass must run.
- **The frame**: a temple front (steps, a cella wall, six columns, a roof) under a strong sun with shadows and a dim
  sky, filmic tone map, as the issue's opening scene: a bright front over shade. The issue names no scene for the
  budget; `local`'s pyramid follows the output size, so its cost hangs on the size, not on what is drawn.
- **The camera moves**: a channel turns the camera's orbit azimuth from 20° to 32° over the document's 4 s, so no
  two frames of the film are the same scene. `view3d` answers a frame whose scene and look equal the last one drawn
  from the kept slot, with `gpu_ms` 0 and no pass run (`crates/deep-gpu-layer/src/session3.rs`, `still`); the first
  draft's temple stood still, so its frame 1 read 0 and the run on the reference Mac failed at `gpuMs`' assertion
  before anything was judged. Frame 0 is at 0 s, azimuth 20°, the frame the first draft drew. `gpuMs` still fails on
  a frame with no GPU time: a still frame is unmeasured, never a reading.
- **"At 1080p"** is 1920 × 1080; the 4K budget is 3840 × 2160, the `size` of the `view3d` call and of the document.
- **"In the scheduled budget window … the PR says `Part of #971`"**: the window, its `benchmarks/tasks/` entry
  naming `#971.ae60e422`, and the PR's wording are process outside a test. A tagged test here must fail under the
  load twin, which a check of a task file would not, so none is written. That part is not tested here; the window's
  record judges it.
- **INCONCLUSIVE with the five runs straddling the limit** on a fit, idle machine fails the test (the brief's rule):
  it is never a pass.

## What isn't tested

- The window's task and record, and the PR's `Part of #971` (above).
- `local`'s other criteria (identity, levels, edge, colour, seek, 4K against 1080p pictures, status colours,
  screenshots).
- No base run was made: the base has no `local`, and this job runs nothing. At the base the base's look refuses or
  ignores `local`; if it ignores it, step 2 fails on equal pixel hashes.
