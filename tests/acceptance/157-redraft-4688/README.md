# #157.d2250c69, redrafted under #4609's rule

A blind redraft of #157's timing criterion, written so that `judgeLimit` decides a run's load by `idle`, the cores the
machine left idle over it, never by the one-minute load (#4609).

> `#157.d2250c69`: Budgets, on the reference Mac in the local preflight, compared with the merge base: the fidelity
> decode runs at least 8x real time at 1080p60, so a delivery meets #231's 2x, and the color probe takes under 1 s

## What I read

The brief, `criteria.md`, issue #157 and #4609's body; in the base export (`98d8c9d0e`): `AGENTS.md`, `GLOSSARY.md`,
`docs/technical-design.md` "How we know version 0 works", `docs/parallel-proof.md` 12a, `scripts/benchmark.mjs`
(`judgeLimit`, `fingerprint`, `references`, `idleMark` / `idleSince`, `measureOnce`), `scripts/budget-tasks.mjs`,
`benchmarks/tasks/0142-export-fidelity.json`, the `export-fidelity` workload in `benchmarks/canvas.mjs`,
`crates/deep-show/src/export/fidelity.rs` (where `fidelity.decode_seconds` and `color_probe.seconds` come from),
`crates/deep-show/src/media.rs` (the fresh decode worker is `deep-show` itself), `tests/acceptance/1832/README.md` (the
line form), and the conventions of `tests/acceptance/4609`, `732`, `556`, `1432` and `3300`. Nothing is imported from
another suite.

## Files

- `budgets.test.mjs`: the one test, `#157.d2250c69 on a fit reference Mac, a 10 s 1080p60 H.264 delivery's fidelity
  decode takes at most 1.25 s (8x real time) and its color probe under 1 s, ...`.
- `helpers.mjs`: the load stand-in, the record check, the fit-Mac check, one measured export, the judge and its outcome.
- `export-once.mjs`: the child `measureOnce` times: it writes the film, runs `target/release/deep-show run` on it, and prints
  one JSON line with the receipt's `fidelity.frames`, `fidelity.decode_seconds` and `color_probe.seconds`.
- `twins.json`, `twins/judge-reads-load/lines.json`, `lane.json`.

## How to run

```sh
node --test tests/acceptance/157-redraft-4688/budgets.test.mjs
```

The test builds the release binary itself, as the base's benchmarks do (`cargo build --locked --release -p deep-show
--bin deep-show`, then `target/release/deep-show`). It runs alone (`lane.json`): the build, then six release exports.

## What it does, and the expected values

1. The record: `benchmarks/budgets.json` (with `benchmarks/tasks/`) holds a task naming `#157.d2250c69`, else `FAIL`.
2. `fingerprint()` off a fit reference Mac (one of `references`, mains power, Low Power Mode off, thermal state nominal,
   a macOS build): skipped, `INCONCLUSIVE: ...`, nothing built or run.
3. On a fit Mac, `cargo build --locked --release -p deep-show --bin deep-show`; a build that fails, or no
   `target/release/deep-show` after it: `BLOCKED` (throws).
4. The load is pinned: `os.loadavg` in the test process is replaced by one answering `4 × cores + 0.5` and
   `module.syncBuiltinESMExports()` is called, so `measureOnce` in `scripts/benchmark.mjs` reads that load at each run's
   start and end; `os.cpus()` stays real, so `idle` is the machine's own. A run whose loads aren't the planted value is
   `BLOCKED` (the stand-in didn't reach the judge's reader).
5. A warm-up export, then five, each one `measureOnce([node, export-once.mjs, deep-show], ..., follow = false)`: its
   `run.idle` (`idleMark()` before, `idleSince()` after), `run.loadStart` / `run.loadEnd`. Each must be delivered
   (`outcome: exported`), with `fidelity.frames` 600 and both times present, else `FAIL`. Every run's decode, probe,
   idle, loads and wall time are printed.
6. Any run with `idle` null or under 1000: skipped, `INCONCLUSIVE: ...`.
7. `judgeLimit({ limit, runs, fingerprint, loads, idle })` twice: decode against 1.25 s, probe against 1 s. `PASS`
   passes; `FAIL` fails at an assertion starting `FAIL`; `BLOCKED` throws; `INCONCLUSIVE` here, on a fit Mac with every
   run idle by a core or more, fails at an assertion starting `FAIL` (the judge read the load, or the five runs
   straddle the limit).

Expected at the base, on a fit reference Mac: both judges `PASS`, decode at most 1.25 s and probe at most 1 s in all
five runs.

## Readings where the issue leaves a choice

- **8x real time at 1080p60**: a 10 s film of 1920 × 1080 at 60 fps (600 frames, a bar moving one pixel a frame on a
  ground so every frame differs, a 48 kHz stereo tone), delivered as H.264 with AAC; decode at least 8x real time is
  `fidelity.decode_seconds ≤ 10 / 8 = 1.25 s`. The receipt's `decode_seconds` is the decode workers' own time (the
  longer of them when several decode at once), as `fidelity.rs` records it. #231's 2x follows from 8x and isn't timed
  apart.
- **Under 1 s**: `judgeLimit` passes a run at or under its limit, so a probe of exactly 1.000 s passes.
- **One run**: one fresh `deep-show run` process exporting the film once; both times are read from that run's receipt,
  so the two judges share one set of five runs, idle readings and loads. `idle` covers the whole export (drawing,
  encoding, the read-back and the probe), well over 100 ms, so no run had to be enlarged for the 100 ms floor.
- **Release build**: `target/release/deep-show`, built the way the base's benchmarks build their timed binaries
  (`benchmarks/canvas.mjs`): a timed result never comes from a debug build. The build gets 30 minutes, each export 600 s.
- **Compared with the merge base**: the merge base reads no delivery back, so it has no decode or probe time to beat;
  the comparison is the local preflight's perf lane, whose task `export-fidelity` holds the run against the merge base.
  The test asserts that task is recorded naming this criterion, and judges the two absolute limits itself.
- **Reference Mac**: the four of `references`; the brief's fit state, checked from `fingerprint()` before any run.

## The twin

`judge-reads-load` replaces `judgeLimit`'s three `idle` lines in `scripts/benchmark.mjs` with a load check: a run whose
load at start or end is at or above `cpus().length` makes it INCONCLUSIVE, and `idle` is ignored. With the load pinned at
`4 × cores + 0.5`, it reads INCONCLUSIVE on a fit Mac with every run idle, and the test fails at `FAIL: on a fit
reference Mac ...`. Off a fit reference Mac the test is skipped INCONCLUSIVE under both, so the twin can only be shown
failing on one.
