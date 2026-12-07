# #1397's measured criterion, blind redraft for #4609

A blind redraft of `#1397.e8a0dc87`, written for #4609's timing rule at the export of `main` `8bb1ff2e8`. No earlier
test of #1397 was read.

## What was read

- Issue #1397's body, issue #4609's body and the criterion list given to this job.
- `docs/technical-design.md` (How we know version 0 works, Document check, Device gate, capture and export),
  `docs/parallel-proof.md` (the table row naming 12a), `AGENTS.md`, `tests/acceptance/1832/README.md` (the line form).
- For surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`);
  `crates/deep-show/src/ask.rs`, `probe.rs`, `over3d.rs` and `scene3d/finite.rs` (a 3D render-back settles its frame
  through `settle_count` and puts `finite: {count, gpu_ms}` on its snapshot); `crates/deep-scene3d-render/src/exposure/finite.rs`
  (`gpu_ms` is read from timestamp queries written at the start and end of the count's own compute pass);
  `benchmarks/canvas.mjs` (the release build line); the scenario shape of `tests/acceptance/1401/helpers.ts`; the
  merge-base export of `tests/acceptance/399/helpers.ts`; `tests/acceptance/4291-redraft2-merge-base/` and
  `tests/acceptance/1406-redraft-4689/` for form.

## Run

```sh
npx vitest run tests/acceptance/1397-redraft-4688
npx tsc -p tests/acceptance/1397-redraft-4688 --noEmit
```

macOS with Metal; `cargo`, `git` and `origin/main` in the checkout. Alone (`lane.json`).

## The test

`budget.test.ts`, one test:
`#1397.e8a0dc87 a frame with no non-finite value settles with the same pixel hash as on the merge base, and the count costs at most 0.2 ms of GPU at 1080p on the reference Mac`

1. Builds `deep-show` for release (`cargo build --locked --release -p deep-show --bin deep-show`) in this checkout,
   and in the merge base (`git merge-base HEAD origin/main`) exported by `git archive` into
   `target/acceptance-1397-redraft-4688-base/<sha12>` with its own kept `CARGO_TARGET_DIR`
   (`target/acceptance-1397-redraft-4688-base/target`), so a later run on the same merge base builds warm. A build that
   fails fails the test.
2. The scene: fifteen opaque blocks on a ground under a sky, a `camera@1`, every value finite, 1920 x 1080. One
   `deep-show run` of a build makes eight render-backs of it at `t = 0`, revision 0.
3. Warm-up, then five runs. Each run is this build's process and then the merge base's, side by side; `idleMark()`
   before the pair and `idleSince(mark)` after it give the run's `idle`, and the planted one-minute load at its start
   and end gives its `loads` entry. The run's reading is the mean of this build's eight `finite.gpu_ms`.
4. In every run and in the warm-up: each of this build's render-backs is presented at 1920 x 1080 with
   `finite.count` 0 and a numeric `finite.gpu_ms`; its eight snapshots share one `sha256`; and the eight equal the
   merge base's eight, frame by frame.
5. `judgeLimit({ limit: 0.2, runs, fingerprint, loads, idle })` decides. FAIL or BLOCKED fails. PASS passes.
   INCONCLUSIVE fails when the machine is a fit reference Mac (its fingerprint matches one of `references` on model,
   chip and memory; mains power; Low Power Mode off; thermal state nominal; a macOS build) and every run's `idle` is
   1000 or more; otherwise it is a skip whose message starts `INCONCLUSIVE`.

Expected values: the frame's pixel hash equal to the merge base's; `finite.count` 0; the count's GPU time at most
0.2 ms at 1080p on five runs.

## Runs over 100 ms

A run is two `deep-show run` processes, each starting a Metal device and drawing, encoding and storing eight 1920 x
1080 frames; that is seconds, far above `idleSince`'s 100 ms floor. The GPU time is read from the count's timestamps,
not the wall clock, and divided by the eight frames.

## The load

At the top of the test file, before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced by one that returns
`2 x cores + 1` and `syncBuiltinESMExports()` is called, so every one-minute load the judge could read, and every
`loads` entry the test gives it, is above the core count. `os.cpus()` stays real, so `idleSince` reads the kernel's
ticks.

## Twin

`twins/decides-by-load/lines.json` (line form) replaces the three `idle` lines of `judgeLimit` in
`scripts/benchmark.mjs` with a check on `loads`: a run whose load at start or end is at or above `cpus().length` is
loaded and the verdict INCONCLUSIVE; `idle` is not read. `twins.json` names it for `#1397.e8a0dc87`. On a fit
reference Mac with a core idle over each run, every verdict under the twin is INCONCLUSIVE, and the test fails at its
`expect(v.status ...).toBe('PASS')`.

## Readings where the issue leaves a choice

- **The count's cost** is its own compute pass's GPU time, which the render-back reports as `finite.gpu_ms` from
  timestamp queries, not the render-back's wall time minus the merge base's: a 0.2 ms difference can't be read from
  the wall time of processes that take seconds. "Measured beside the merge base" is read as: the merge base's release
  build draws the same frames in the same runs, interleaved, and its pixel hashes are the reference.
- **Which settled frame**: a 3D render-back's snapshot, the first path the issue lists. Golden, export and check
  read-back frames are not timed here.
- **Mean of eight frames** a run, as the run's one reading.

## Left out

- Equality of the hash across platforms, and every planted program the criterion's sibling criteria name: out of
  this job's scope.
- If a later change makes frames with no ledgered operator skip the count ("Proven operators skip it"), this scene,
  which draws none, would carry no `finite` and the test would fail; that reading of the issue was not made here.
- Wall time: two cold release builds of `deep-show` may take most of the lane's cap on the first run of a merge base;
  later runs build warm.
