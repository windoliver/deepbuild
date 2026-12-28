# Blind redraft of #164's budget criterion under #4609's rule

Written blind for `#164.cd0ad6e1`, at the base `98d8c9d0e` (main, #164 implemented there), with `judgeLimit` deciding
by `idle`, the cores the machine left idle over each run, not by the one-minute load (#4609). #164's own suites were
not in the export and were not read.

## What I read

- issue #164's body and #4609's body, as given to this job;
- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works: Wrong programs, Failing on an
  assertion, Criteria to tests), `docs/parallel-proof.md` section 12a (a budget "in the local preflight" is met by the
  budget window's record once a task of `benchmarks/budgets.json` names the criterion);
- `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`,
  `validateBudgets`) and `scripts/budget-tasks.mjs` (`budgetsText`);
- `benchmarks/tasks/0203-physics-labs.json` and `benchmarks/physics-labs.mjs`, the task naming this criterion and its
  benchmark, which showed me the surfaces: `deep-show run`, its `physics_bake` reply's `inputs` and `derive_ms`, and its
  `frames` reply's `remaps[]` (`set`, `rows`, `ms`) with `timings: true`;
- `crates/deep-show/src/physics.rs` (where `derive_ms` is taken, around `derive::kept` only),
  `crates/deep-show/src/timings.rs` and `frames.rs` (`remaps`, `time_remaps`), `crates/deep-play/src/derive.rs` and
  `crates/deep-canvas-physics/src/track.rs` (`from_controls`);
- `tests/acceptance/1832/README.md` (the line form of a twin), and for form only `tests/acceptance/1406-redraft-4689/`,
  `tests/acceptance/1015-redraft-4644a/`, `tests/acceptance/4609/lane.json` and `tests/acceptance/548/ac3-budgets.test.ts`.

## Run

```sh
node --test tests/acceptance/164-redraft-4688/budgets.test.mjs
```

macOS or Linux, with cargo. The file builds `deep-show` in release through `node scripts/throttle.mjs build -- cargo
build --locked --release -p deep-show --bin deep-show` (into `$CARGO_TARGET_DIR` or `target/`), then runs it six times.
`lane.json` runs it alone as a timed file.

## Tests

| Test | Clause | Limit |
|---|---|---|
| `#164.cd0ad6e1 deriving the inputs of a track with 1000 control entries takes under 1 ms ...` | deriving inputs | each run's reading within 1 ms |
| `#164.cd0ad6e1 a chart of 1000 occurrence rows updates in under 1 ms when a row appears, at 1029f ...` | chart update | each run's reading within 1 ms |

Both tests share one set of runs (taken by whichever runs first) and each first checks the record (below).

Outcomes, for each test:

- PASS: `judgeLimit({ limit: 1, runs, fingerprint: fingerprint(), loads, idle })` reads PASS.
- FAIL: judge FAIL; or a guard fails (no task names the criterion, the validator refuses `budgets.json`, a bake that
  doesn't derive 500 launches, no `derive_ms`, a chart frame that doesn't update exactly one row at 1029f, no `ms`).
  Every such assertion's message starts `FAIL`.
- BLOCKED (thrown): the build or a `deep-show run` fails, the judge reads BLOCKED, or the planted load did not reach the
  reader.
- INCONCLUSIVE (skipped, reason starting `INCONCLUSIVE`): off a fit reference Mac (`references` hardware, mains power,
  Low Power Mode off, thermal state nominal, a macOS build read), or any run's `idle` null or under 1000.
- On a fit reference Mac with every `idle` >= 1000, a judge reading INCONCLUSIVE fails at an assertion
  (`FAIL: ... the judge read INCONCLUSIVE, so it read the planted load ...`).

Each run's reading, its `PER_RUN` values, its `idle`, its loads and the process's wall time are printed.

## The load pinned

At the top of `budgets.test.mjs`, `os.loadavg` is replaced to answer `cores × 4 + 0.5` and `syncBuiltinESMExports()`
carries it to every ESM `loadavg` binding in the test process, the one `scene.mjs` reads at each run's start and end and
the one `benchmark.mjs` holds. `os.cpus()` stays real, so `idleMark()` / `idleSince(mark)` read the kernel's per-core
ticks. A judge that decides by the load therefore can't read PASS; the test also checks the planted load reached the
reader (BLOCKED otherwise).

## Readings where the issue leaves a choice

- **What is timed.** The time deep-show itself reports: `derive_ms` of a `physics_bake` (the span around deriving the
  world's inputs from the core track, not the bake), and `ms` of the chart's `remaps` entry at the frame its 1,000th row
  appears (`frames` with `timings: true`). Both are fields the base's own benchmark reads; the issue names no field.
- **Sizes.** The launch lab of the issue (angle and speed sliders, a fire press deriving `launch` with
  `linear` from them), on a track of exactly 1,000 control entries: 250 angle, 250 speed and 500 presses. The chart is a
  `marks@1` point set fed by a list of 1,000 marker cue occurrences, one per frame from 30f; the 1,000th appears at
  1029f, and frames 1027f to 1030f are drawn, the third being the one timed. These follow the base's benchmark task.
- **What counts as one run (enlarged).** One release `deep-show run` process holding the lab, five chart documents,
  five bakes on the 1,000-entry track and five `frames` calls, one per chart. A single derivation or chart update lasts
  well under 1 ms, far under the 100 ms the counters resolve, so the run is the whole process (a 3D world baked five
  times over 1,440 steps, plus startup), and `idle` is read over it with `idleMark()` before the spawn and
  `idleSince(mark)` after. The run's reading is the median of its five derivations (or five chart updates). One
  warm-up process, then five judged runs.
- **Release build.** Timed on release builds, as a budget result times no debug build (parallel proof, Numbers and the
  table).
- **"Compared with the merge base".** Read as section 12a reads it: met by the budget window's record once a task of
  `benchmarks/budgets.json` names the criterion. Each test first asserts such a task exists, has a command, and that
  `validateBudgets` accepts the file. The window's comparison itself (p50 and peak memory against the merge base) is the
  window's, not run here.
- **Planted load.** `cores × 4 + 0.5`, above any machine's core count.

## Wrong programs

- **Twin `judge-reads-load`** (`twins/judge-reads-load/lines.json`, line form of `tests/acceptance/1832/README.md`):
  in `scripts/benchmark.mjs` it replaces `judgeLimit`'s three lines that read `idle` (the `if (!Array.isArray(idle) ...`
  line, its `off.push(\`the cores weren't read ...` line and the `else off.push(...idle.flatMap(...` line) with four that
  read `loads` against `cpus().length`: INCONCLUSIVE when a run's load is at or above the cores, `idle` ignored. Its
  `find` lines occur once in the base's file and the twinned file parses (`node --check`). Under it, on a fit reference
  Mac with every `idle` >= 1000, both tagged tests fail at the `INCONCLUSIVE` assertion. Off a fit Mac they are skipped
  as INCONCLUSIVE, so the twin can be shown failing only on a fit reference Mac.
- **The merge base before #164**: no task names the criterion, so each test fails at its first assertion.

## Not covered

- The budget window's own comparison of the task with its merge base is not run here.
- Linux: no reference machine, so there the tests are always INCONCLUSIVE.
- No test has been run by this job; whether a run lasts over 100 ms on a given Mac is expected, not measured. A run
  under 100 ms reads `idle` null and the test is skipped as INCONCLUSIVE, never passed.
