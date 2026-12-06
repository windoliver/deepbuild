# Blind redraft for #267.4e877ceb: the particle landing's budgets, judged by the cores left idle

A first draft from these sources only: issue #267's body, issue #4609's body (how a timing run's load is judged), the
criterion's ID and text, and the base export at main `98d8c9d0e` with #267's own suite folders removed.

## What was read

- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works, the budgets table and the
  reference Macs), `docs/parallel-proof.md` (12a).
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`.
- `benchmarks/canvas.mjs` (its `runs`, `release` and the `particle-landing` workload), `benchmarks/particle-landing.mjs`,
  `benchmarks/canvas-judge.mjs` (`EFFICIENCY['canvas-particle-landing']`, `COUNTS`), `benchmarks/tasks/0188-canvas-particle-landing.json`,
  `scripts/budget-tasks.mjs`, `scripts/loads-lint.mjs`, `scripts/lanes.mjs` and `scripts/lanes-lists.mjs` (`laneLists`).
- Conventions: `tests/acceptance/1832/README.md` (line twins), `tests/acceptance/3617/` (a bench-driven budget test,
  its `lane.json` and `tsconfig.json`), `tests/acceptance/4609/plants/counters.mjs` (a load pinned by a preload).
- `docs/evidence/267/README.md` was opened once while looking for the bench before the brief's folder rule was weighed.
  It is a folder named for #267. Nothing in this suite takes a number from it: every expected value comes from the
  criterion's text.

## The test

`budget.test.ts`, one test, `#267.4e877ceb 65,536 particles landing on the 94 × 62 m arena ...`:

1. `benchmarks/budgets.json` (composed with `benchmarks/tasks/`) holds the task `canvas-particle-landing` with the
   command `node benchmarks/canvas.mjs particle-landing`, the targets `landing_operator_ms: 4` and
   `landing_storage_bytes: 134217728`, and the criterion's ID among its criteria. That task is what the perf lane runs
   on the change and on the merge base.
2. Off a fit reference Mac (as `references` and `fingerprint()` define it: model, chip and memory of one of the four,
   mains power, Low Power Mode off, thermal state nominal, a macOS build) it skips with a message starting
   `INCONCLUSIVE` before timing anything.
3. It runs the task's command in a child, `node --import ./pin-load.mjs benchmarks/canvas.mjs particle-landing`. The
   preload patches `os.loadavg` to read `2 × cores + 1` and calls `module.syncBuiltinESMExports()`, so every run's
   `loadStart` and `loadEnd` read above the cores while `os.cpus()` (and so each run's `idle`, from `idleMark`/`idleSince`
   in the bench's `runs`) stays real. Each run is a fresh `deep-gpu` process drawing 300 frames, well over 100 ms.
4. It asserts five runs, each with a landing time, its operator storage and its maps' bytes within that storage, and
   each run's loads equal to the pinned value (the pin held).
5. It prints one readings line: each run's map bytes, operator storage bytes, landing operator time (p95 of the
   particles pass, ms), idle cores in thousandths, the pinned load and the verdict.
6. Operator storage: every run at or under 134,217,728 bytes, else it fails at an assertion starting `FAIL`.
7. Operator time: `judgeLimit({ limit: 4, runs, fingerprint, loads, idle })`, imported from `scripts/benchmark.mjs`.
   PASS passes. FAIL fails at an assertion starting `FAIL`. INCONCLUSIVE on a fit reference Mac with every run's idle
   at 1000 or more, for any reason but the five runs' spread, fails at an assertion saying the judge read the load.
   Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`. BLOCKED fails.

## The wrong program

`twins.json` maps `#267.4e877ceb` to `judge-reads-load`, a line twin of `scripts/benchmark.mjs`. Its three wrong lines
replace the idle check in `judgeLimit`: a run whose load at its start or end is at or above `cpus().length` is loaded
and reads INCONCLUSIVE, loads that aren't five readings read INCONCLUSIVE, and `idle` is ignored. With the load pinned
above the cores, on a fit reference Mac with a core or more idle in every run, the test fails at its assertion that the
judge read the load. Off such a machine the test skips on both programs, so the twin's failure is shown only there.

## Readings where the issue leaves a choice

- **The surface.** The landing is measured through the budget task's own command, `node benchmarks/canvas.mjs
  particle-landing`, not a fixture built here. The arena (65,536 particles, 94 × 62 m, five maps of two layers at
  0.05 m) is the one that bench draws; this suite does not rebuild or check its shape beyond the maps' bytes sitting
  inside the operator storage. The bench imports its arena from `tests/acceptance/267/helpers.ts`; if that file is gone
  the bench exits non-zero and the test fails.
- **"Compared with the merge base".** Read as the perf lane's comparison of the task's command with the merge base's
  (the task's margin). The base has no such task, so the test asserts the task's record and leaves the comparison to the lane.
- **Operator time.** The 95th percentile of the particles pass's GPU time per frame, as the bench reports
  `landing_operator_ms`, judged against 4 ms by `judgeLimit`.
- **Operator storage.** A count, the check's `estimate.storage_bytes`, asserted per run against 128 MB = 134,217,728
  bytes, not through `judgeLimit`.
- **Recorded as readings.** The printed readings line in the test's output.
- **`lane.json` `timed`.** Written as `budget.test.ts`, relative to this folder: `laneLists` in
  `scripts/lanes-lists.mjs` prefixes the folder and refuses the whole file if a name doesn't resolve, so a repo path
  (`tests/acceptance/267-redraft-4688/budget.test.ts`) would leave the suite out of the alone block.

## How to run

```sh
npm ci
npx vitest run tests/acceptance/267-redraft-4688/
```

Needs a Rust toolchain (the bench runs `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`) and Metal.
Run alone, on mains power.

## Expected values

4 ms of operator time and 134,217,728 bytes (128 MB) of operator storage, five runs, from the criterion.

## Run time

Off a reference Mac: a few seconds (it skips before timing). On one: the release build (minutes cold, seconds warm)
plus six runs of 300 frames, about two to ten minutes. The bench is bounded at 55 minutes, the test at 60.

## Changed on the first return

The one run on the reference Mac at main failed at step 4: run 1's `landing_operator_ms` was not a number above zero,
while its operator storage and map bytes read. The test read the place the task names: the last stdout line of
`node benchmarks/canvas.mjs particle-landing`, whose `landing_operator_ms` `benchmarks/particle-landing.mjs` sets as the
p95 of each frame's `passes_ms['effects.particles']`, as `benchmarks/tasks/0188-canvas-particle-landing.json` says.
No other field of the report carries the landing time, so the reading stays. A missing, non-finite or zero time is no
landing time, as `benchmarks/canvas-judge.mjs` holds a zero energy reading is no reading: `timings` in
`crates/deep-effects-render/src/frame.rs` gives a pass nothing when its label is absent and zero when its span lies
inside an earlier pass's.

What changed: step 4's one combined assertion is split. The landing time is its own assertion, whose message says the
bench recorded no landing time and prints every run's value (so `undefined` and `0` tell apart); storage and map bytes
are the second, printing their values. Nothing else changed: same criterion ID, twin, lane and expected values.

## Checks made here

`node --check pin-load.mjs` passed. `tsc --noEmit -p tests/acceptance/267-redraft-4688/tsconfig.json` passed, again after the return's change. No test
was run: no machine slot was granted.
