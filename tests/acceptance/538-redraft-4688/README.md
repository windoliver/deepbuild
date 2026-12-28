# Blind redraft of #538's budgets criterion, judged on idle cores (#4688)

Criterion `#538.ed6f8052`: "Budgets, on the reference Mac in the local preflight, compared with the merge base:
comparing 1 MiB of arrays after a step takes under 0.2 ms; remapping one changed row of a 9,216-row layer under 20 µs
and the whole layer under 1 ms; uploading 1,000 changed slots of a 100,000-slot instancer under 0.5 ms; a 256 × 256
overlay upload under 0.1 ms; the fit check over a 5,000-key table in three locales under 2 s at check; and a document
with no logic columns gains no work per frame."

Written blind from the issue body, #4609's body (the timing rule), the criterion and its ID, and the base export only.
In the export I read `AGENTS.md`, `docs/technical-design.md` ("How we know version 0 works", Wrong programs,
Dogfooding), `docs/parallel-proof.md` (sections 3, 6 and 12a), `tests/acceptance/1832/README.md` (the line form),
`scripts/benchmark.mjs` (`idleMark`, `idleSince`, `judgeLimit`, `references`, `fingerprint`), `scripts/proof-runs.mjs`
(`atAssertion`), `benchmarks/canvas.mjs` (`runs`, `release`, `once`, the `game-state` and `judge` workloads),
`benchmarks/canvas-judge.mjs`, `benchmarks/game-state.mjs`, `benchmarks/tasks/0146-canvas-game-state.json`, and other
suites' `lane.json`, `twins.json` and preload files for their shape. Nothing is imported from another suite.

## Run

macOS, Node 24, from the repository root:

```sh
node --test --test-reporter=spec tests/acceptance/538-redraft-4688/budgets.test.mjs
```

The one file runs `node benchmarks/canvas.mjs game-state` once, in a child: it builds release `deep-show` and
`deep-gpu` (and #544's WebAssembly assembler), then makes one warm-up run and five timed runs, each a fresh process of
each binary. `lane.json` runs the folder alone and marks the file timed. The child is bounded at 17 minutes and, if it
overruns, stopped by its own process group's PID. Off macOS every test skips `INCONCLUSIVE` without building anything.
I ran nothing here; no readings of my own are recorded.

## What is timed, and the expected values

The surface is the repository's own budget workload for this criterion, `benchmarks/canvas.mjs game-state` (task
`canvas-game-state`), whose report holds, per run, the medians of the frames' own timings and the run's `idle`
(`idleSince` over the run) and `loadStart`/`loadEnd`. The limits are the issue's, written in the test, not read from
`benchmarks/budgets.json`:

| Test (each named `#538.ed6f8052 ...`) | Reading | Limit |
|---|---|---|
| comparing 1 MiB of arrays after a step ..., and a document with no logic columns gains no work per frame | `compare_ms`; `idle_steps` | 0.2 ms; 0 in all five runs |
| remapping one changed row of a 9,216-row layer | `remap_row_us` | 20 µs |
| remapping the whole 9,216-row layer | `remap_layer_ms` | 1 ms |
| uploading 1,000 changed slots of a 100,000-slot instancer | `upload_slots_ms` | 0.5 ms |
| a 256 × 256 overlay upload | `overlay_upload_ms` | 0.1 ms |
| the fit check over a 5,000-key table in three locales, at check | `fit_check_ms` | 2000 ms |

Each timed reading is judged by `judgeLimit` of `scripts/benchmark.mjs` on the five runs with each run's `idle` and
`loads`. Every timed run is a whole benchmark run (release processes, 20 to 40 frames each, a 5,000-key fit check),
far over the 100 ms the idle counters need; the per-operation figure is the median of the frames inside it.

### Timing rule (#4609)

- **Load pinned.** `plant-load.mjs` replaces `os.loadavg` with a value of 4 × cores + 4 and calls
  `syncBuiltinESMExports()`. It runs in the test process (which calls `judgeLimit`) and as a `--import` preload in the
  measuring child, so each run's `loadStart`/`loadEnd`, the `loads` passed to the judge, are the planted readings; the
  test checks they are and throws `BLOCKED` otherwise. `os.cpus()` stays real, so `idle` is the machine's.
- **Verdicts.** `PASS` passes. `FAIL` fails the test. `BLOCKED`, a failed workload or a malformed report throws. An
  `INCONCLUSIVE` on a fit reference Mac (one of `references` by model, chip and memory, on mains, Low Power Mode off,
  thermal state nominal, a macOS build) with every run's `idle` at 1000 or more fails the test: the judge read the
  load. Any other `INCONCLUSIVE` (off the reference Macs, unfit, a run under one core idle, or idle unread) skips with a
  reason starting `INCONCLUSIVE`.
- **Twin.** `twins/judge-reads-load/lines.json`, mapped from `#538.ed6f8052` in `twins.json`, replaces the three lines
  of `judgeLimit` that read `idle` with lines that read `loads`: a run whose load at its start or end is at or above
  `cpus().length` is loaded, and `idle` is ignored. Its `find` matches one place in the export's
  `scripts/benchmark.mjs`; the result passes `node --check`. With the planted load every reading goes `INCONCLUSIVE`
  under it, so on a fit reference Mac with idle cores each of the six tests fails at its `assert.ok` ("the judge read
  the load"). The first test's `idle_steps` assertion comes before its timed one and doesn't depend on the judge.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** The limits are absolute and the merge base has none of these costs (the task's
  `initialReason` says so), so the times are judged against the issue's limits on the change alone. Comparing the
  whole command's p50 and memory with the merge base is the perf lane's, not this suite's.
- **"A document with no logic columns gains no work per frame."** Read as the workload reads it: a still document with
  text, a 30-label mark set and a group, and no logic columns, runs no more operators (`ran`) in its frames after the
  first than a bare one-rect document does (`idle_steps` = 0 in every run). This count holds on any machine, so it is
  asserted before the timed verdict and never skips on a Mac.
- **"On the reference Mac in the local preflight."** The tests run wherever the lane runs them; the judge's own
  fingerprint conditions decide whether a reading counts.
- **Every reading above zero.** A time of 0 says nothing was timed; it fails the test before the judge.
- **The fit check time.** `timing.copy_fit_ms` of `deep_show`, as the workload reads it, is "at check".

## What this suite does not prove

- It doesn't check that the workload's documents are the ones the criterion describes beyond the report's names and
  readings; that is `benchmarks/game-state.mjs`'s.
- The twin can only fail these tests on a fit reference Mac with a core or more idle over each run; elsewhere the base
  and the twin both skip `INCONCLUSIVE`.
