# #4305, the play bake's budgets (blind redraft)

A blind redraft of criterion `#4305.546cfb95` under #4609's timing rule. Drafted from the issue (#4305), #4609, #1921,
`docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md` (12a), `AGENTS.md`, `GLOSSARY.md`
and the export's sources (`scripts/benchmark.mjs`, `benchmarks/drop.mjs`, `benchmarks/physics.mjs`,
`crates/deep-play/examples/play_bake.rs`, other suites' conventions).

## Run

```sh
npx vitest run tests/acceptance/4305-redraft-4688/
```

It runs alone (`lane.json`). Off a fit reference Mac every test skips `INCONCLUSIVE` before building anything.

## What it times

`budgets.test.ts` builds `cargo build --locked --release -p deep-play --example play_bake` and runs
`target/release/examples/play_bake` under `/usr/bin/time -l`, one fresh process per bake, with #1921's drop (`drop.ts`:
400 boxes and 400 balls written back through two `<body>#*` pose outputs, a static plane).

- `play_bake play`: the scene's world baked as play asks and its arrays written, in one process
  (`deep_play::worlds::inline`). Span `10s` is 1,200 steps at 120 Hz; span `5s` is 600.
- `play_bake none 1200`: the same world baked in the same process kind with `read: []`, no series.

Each test takes one warm-up run, then five runs, and judges them with `judgeLimit` from `scripts/benchmark.mjs`,
passing `limit`, `runs`, `fingerprint`, `loads` and `idle` (`idleMark()` before each run, `idleSince(mark)` after it).

| Test (all `#4305.546cfb95`) | One run | Limit |
|---|---|---|
| 1,200 steps peak | one `play` bake at span 10s, its peak resident memory in MB | 500 |
| ratio | one `play` bake and one `none 1200` bake, order alternated per run, the first's wall time over the second's | 2 |
| 600 steps peak | one `play` bake at span 5s, its peak resident memory in MB | 300 |

Every run is one or two whole bakes of the 800-body world, each a release process stepping 600 or 1,200 steps; the
issue's readings put the shortest, the 600-step play bake, near a second on the merge base, and the no-series 1,200-step
bake near 1 s, so every run lasts well over 100 ms.

## The load is pinned

At the test file's top, before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced to answer 4 × the cores + 1
and `module.syncBuiltinESMExports()` is called; `os.cpus()` stays real, so `idle` is read from the real counters. Every
`loads` reading given to the judge is that planted load, and the test checks it is above the cores. A judge that decides
by the load reads INCONCLUSIVE; one that decides by `idle` does not.

## Verdicts

PASS passes; FAIL and BLOCKED fail. INCONCLUSIVE fails when the machine is a fit reference Mac (the judge itself, given
these five zero runs with two cores idle and a load of 0, reads PASS for this fingerprint) and every run left a core or
more idle; otherwise it skips with a message starting `INCONCLUSIVE`.

## Twin

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: the three lines that read `idle` are
replaced by lines that call a run loaded when its load at start or end is at or above `cpus().length`, and ignore
`idle`. Under it each test's runs read INCONCLUSIVE on the planted load, and the test fails at its assertion on the
verdict.

## Readings where the issue leaves a choice

- MB is 2^20 bytes, as `benchmarks/physics.mjs` and the repo's other memory budgets count it.
- A run's time is the bake process's wall time, read in the test around the `/usr/bin/time` child; peak memory is
  `/usr/bin/time -l`'s maximum resident set size, read by `parsePeakRss`.
- "Alternated" is read as: within each run the play bake and the no-series bake are both timed, and which goes first
  swaps from run to run.
- The bounds are the issue's drafted ones: 500 MB, 2 times, 300 MB.
- The release build is up to about 12 minutes cold; the bakes about 1 to 2 minutes on the merge base, under a minute
  after the change.
