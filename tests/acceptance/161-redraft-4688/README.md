# Blind redraft of #161's two timed criteria under #4609's rule

Drafted blind from `issue-161.md` (title and body), `issue-4609.md`, the criteria `#161.f2821130` and
`#161.729a03cd`, and the base export (main at `98d8c9d0e`, where #161 is implemented and its own suites were taken out).

At the base I read `docs/technical-design.md` ("How we know version 0 works"), `docs/parallel-proof.md` 12a,
`AGENTS.md`, `GLOSSARY.md`, `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark` /
`idleSince`, `measureOnce`), `tests/acceptance/1832/README.md` (the line form), `docs/canvas-primitives.md` (Pack: fx@1
named operators; Operator budgets by class), `benchmarks/fx-pack.mjs`, `benchmarks/canvas.mjs` (`runs`, `release`,
`once`), `benchmarks/tasks/0181-canvas-fx-pack.json`, `scripts/budget-tasks.mjs`, `crates/deep-gpu-layer/src/calibrate.rs`,
`calls.rs`, `live.rs` (the session rows, the #161 operator-budget refusal), `effects/check_operator.rs`,
`crates/deep-canvas-effects/src/module.rs` (`passes_over_budget`), `crates/deep-canvas-effects/src/fx.rs`,
`packs/fx-1.0.0/pack.json`, and other suites' `twins.json`, `lane.json` and `tsconfig.json` for their shape.
`fixtures/look.json` is a byte copy of `tests/acceptance/465/fixtures/look.json`, the look `benchmarks/fx-pack.mjs` draws
with; nothing is imported from another suite.

## Run

On a reference Mac, from the repository root, with `node_modules` installed and Rust's toolchain on `PATH`:

```sh
npx vitest run tests/acceptance/161-redraft-4688/
```

Each file's `beforeAll` builds release binaries (`cargo build --locked --release`, `deep-show` and `deep-gpu`) and then
measures; expect a cold build of tens of minutes, then about a minute for `budgets.test.ts`'s runs and a few minutes a
calibrate run for `costs.test.ts`'s six. Both files run alone (`lane.json`).

## Tests

| File | Test (each name starts with its ID) | Judged |
|---|---|---|
| `budgets.test.ts` | `#161.729a03cd fx@1 installs with its pack check under 2 s, and a still canvas whose group names three of its operators dispatches none of them from frame 4 on (perf task canvas-fx-pack, five runs after a warm-up)` | `judgeLimit` at 2,000 ms on `pack_check_ms`; still dispatches 0 in every run |
| `budgets.test.ts` | `#161.729a03cd each of fx@1's operators is accepted and compiles in under 20 ms off the UI thread (perf task canvas-fx-pack, the slowest of them in each of five runs after a warm-up)` | every check accepted, its `timing.thread` not its `ui_thread`; `judgeLimit` at 20 ms on the slowest compile of each run |
| `costs.test.ts` | `#161.f2821130 each of fx@1's operators, timed in its own pass at 1080p by calibrate, costs within 25% of the ns per px it declares (five runs after a warm-up)` | `judgeLimit` at 0.25 on each operator's `|measured / declared − 1|`, one verdict per operator |
| `costs.test.ts` | `#161.f2821130 a 1920 × 1080 figure group naming fx.levels@1, … is admitted and its measured operator time stays within the figure class's 1 ms, and one naming fx.cell_pattern@1, … is refused naming its three costliest` | the two live sessions' states and the refusal's `ids`; `judgeLimit` at 1 ms on the admitted group's measured operator time |

Outcomes: PASS under every judge passes. A FAIL verdict, a missing operator, an operator refused or compiled on the
UI thread, a dispatch from a still canvas, a wrong session state or wrong top three fails at an assertion whose message
starts `FAIL`. A build or binary that doesn't run, a judge that reads BLOCKED, or loads that don't show the stand-in
throws `BLOCKED`. An INCONCLUSIVE verdict is skipped with a reason starting `INCONCLUSIVE` when the machine isn't a fit
reference Mac (`references` of `scripts/benchmark.mjs`, mains power, Low Power Mode off, thermal state nominal, a macOS
build) or any run's `idle` is under 1,000 or null; on a fit reference Mac with every `idle` at 1,000 or more it fails at
an assertion starting `FAIL`. Every run's reading, `idle` and loads are printed.

## The judge and the load

Every limit goes through `judgeLimit` imported from `scripts/benchmark.mjs` with `{ limit, runs, fingerprint, loads,
idle }`: five runs after an untimed warm-up, `loads` one `{ start, end }` per run read with `os.loadavg()` just before and
just after the run, `idle` one `idleSince(idleMark())` reading per run taken around the same run. `fingerprint` is
`fingerprint()` in the test process after the runs.

The runs are made in a child (`fx-budgets.mjs`, `cost-runs.mjs`) started with `--import load-pin.mjs`, which sets
`os.loadavg` to four times the cores plus eight and calls `module.syncBuiltinESMExports()`, so every load the child reads,
`benchmarks/canvas.mjs`'s binding included, is above the core count, while `os.cpus()` stays real and `idle` is the
machine's own. The tests check that every load passed to the judge is above the cores, or throw BLOCKED.

## Readings where the issue leaves a choice

- **One run, #161.729a03cd.** One run is one call of `benchmarks/fx-pack.mjs`'s measure, the perf task
  `canvas-fx-pack`'s own code (imported, with `release`, `once` and `runs` supplied by `fx-budgets.mjs` as
  `benchmarks/canvas.mjs` supplies them): a fresh release `deep-show` installing `packs/fx-1.0.0` and answering its pack
  check's `check_ms`, then a fresh release `deep-gpu` checking all 70 operators through `check_operator` and showing a
  256 × 144 figure whose group names fx.levels@1, fx.radial_blur@1 and fx.turbulent_displace@1 for 60 frames. Each run
  starts two processes and a GPU device, so it lasts well over 100 ms; nothing was enlarged.
- **"Each operator compiles in under 20 ms".** The slowest `timing.compile_ms` of the 70 in a run is that run's reading,
  as the perf task's `operator_compile_ms` is; under 20 ms for the slowest is under 20 ms for each. "Off the UI thread" is
  every check's `timing.thread` differing from its `timing.ui_thread`, in the warm-up and every run.
- **"A still canvas dispatches none".** The perf task's count: passes naming one of the three operators in frames 4 to
  60. It is a count, held to 0 in every run on any machine, not a timed limit.
- **"Compared with the merge base".** Read as the perf lane's comparison: the test requires a task in
  `benchmarks/budgets.json` (with `benchmarks/tasks/`) under `#161.729a03cd` whose command is
  `node benchmarks/canvas.mjs fx-pack` and whose targets are 2,000 ms, 20 ms and 0, which the perf lane runs on the change
  and its merge base. The test runs that task's measure itself; it does not run the merge base.
- **One run, #161.f2821130.** One run is one `deep-gpu run` process with one `calibrate` call, after one untimed warm-up
  call. Calibrate times every fx@1 operator in its own pass at 1920 × 1080 (one warm-up and five timed passes of its
  own, each at least 64 frames); its `measured_ns` for an operator, the largest of its five 95th percentiles, is that
  run's measured cost. A calibrate call lasts minutes, far over 100 ms.
- **"Within 25% of its declaration".** `|measured / declared − 1|` judged at 0.25, the declaration being the
  operator's `cost.ns_per_px` in `packs/fx-1.0.0/pack.json`. 25% is read as a fraction of the declaration.
- **"A group naming five of them".** Two figure documents of 1920 × 1080 whose one group covers the frame with one rect.
  The fitting group names fx.levels@1, fx.radial_blur@1, fx.turbulent_displace@1, fx.curves@1 and fx.bilateral_blur@1,
  0.724 ms by their declarations, so a measurement up to 25% over still fits 1 ms; it must open as a live session and
  its measured operator time (the five runs' `measured_ns` summed, times its pixels) is judged at 1 ms. The other names
  fx.cell_pattern@1, fx.minimax@1, fx.selective_color@1, fx.bilateral_blur@1 and fx.cartoon@1, about 6.9 ms by their
  declarations; its live session must read `refused` with an `over_budget` issue whose `ids` are the three costliest by
  declaration, costliest first (computed from the pack, ties by name). The two sessions are opened once, through
  `deep-gpu`'s `live` call with the pack, after the timed runs.

## Wrong program

`twins/judge-reads-the-load/lines.json` replaces the three lines of `judgeLimit` that turn each run's `idle` into
"loaded" with three that do the same from `loads`: INCONCLUSIVE when a run's one-minute load at its start or end is at
or above `cpus().length`, and `idle` ignored. With the load pinned above the cores, it reads every limit INCONCLUSIVE; on
a fit reference Mac with every run's `idle` at 1,000 or more each of the four tests fails at its assertion. `twins.json`
names it under both IDs. Its `find` lines match once in the base's `scripts/benchmark.mjs`, and the twinned file passes
`node --check`.

## What this suite does not prove

- The merge base's own readings: the comparison with the merge base is left to the perf lane's task, which this suite
  checks is there and runs.
- Off a fit reference Mac, or with any run leaving under one core idle, every timed test is skipped INCONCLUSIVE; the
  twin is proven only on a fit reference Mac.
- That the refused group's measured cost is also past 1 ms; only its refusal by declaration is checked.
