# #417 criterion `#417.4d3fe9a9`: the looks' budgets, judged by idle cores (blind redraft for #4688)

> Budgets, on the reference Mac in the local preflight, compared with the merge base: switching looks takes under
> 100 ms, and every look stays within the canvas frame budget on its fixture film

A blind redraft. Its timing follows #4609: a timed run counts only if it left a core or more idle, read by the
kernel's per-core counters over the run, and the one-minute load decides nothing.

## What I read

- Issue #417's body, issue #4609's body, the criterion and its ID.
- `docs/technical-design.md`: How we know version 0 works, Dogfooding, Wrong programs, and the look and fixture-film
  paragraphs. `docs/canvas-primitives.md`: Look look@1 and Frame budget. `docs/parallel-proof.md`: section 3's table,
  sections 5 and 7, and 12a. `AGENTS.md`, `GLOSSARY.md` and `tests/acceptance/1832/README.md` (the line-twin form).
- Source: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
  `benchmarks/canvas-judge.mjs` (`CLASS_LIMITS`), `benchmarks/canvas.mjs` (the `look-frames` and `look-switch`
  workloads, `release`, `runs`), `benchmarks/tasks/0125-canvas-look-switch.json` and `0126-canvas-look-frames.json`,
  `crates/deep-gpu-layer/src/film.rs` (`film2d`, its frames and its timed switches), `look_ops.rs` (`def_of`),
  `crates/deep-canvas-marks/src/look.rs` (`SHIPPED`, `shipped`) and `crates/deep-canvas-marks/looks/*.json`.
- Other suites only for their conventions (`465-redraft-1830`, `149-redraft-3865`, `262-redraft-1830`, `4609`'s
  `lane.json`). Nothing here imports them.

## How to run

```sh
npx vitest run tests/acceptance/417-redraft-4688/
```

The file builds `deep-gpu` itself (`cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, as
`benchmarks/canvas.mjs` builds what it times) and copies the binary into a temporary folder. It builds only on a fit
reference Mac. Everywhere else every test is skipped before any build, with a reason that starts `INCONCLUSIVE`.

## The tests (all in `budgets.test.ts`, all tagged `#417.4d3fe9a9`)

1. **Switching looks takes under 100 ms.** One `deep-gpu run` process per run plays `fixtures/film.json` with
   `film2d` and switches looks with `events` every 10 frames. The walk covers every ordered pair of distinct shipped
   looks once (12 switches for 4 looks, 130 frames). `film2d` times each switch from the request to the new look's
   first frame shown in the window and read back. A run's reading is its slowest switch in ms, and the limit is
   **100**. Each run must also show each new look's ground: the pixel (4, 4) differs from the one before it, and there
   are as many distinct grounds as shipped looks. That way a clock that stops before the swap can't pass.
2. **Every look stays within the canvas frame budget on its fixture film**, one test per shipped look (`chalk`,
   `clean`, `dark_math`, `notebook_pencil`, read from `crates/deep-canvas-marks/looks/`). One `deep-gpu run` process
   per run plays the fixture film in every shipped look: 330 frames each, the first 30 warm and 300 timed. A run's
   readings for a look are the p95 of its timed frames' `gpu_ms` and the p95 of their `cpu_ms`. The limits are the
   film's class's frame limits in `benchmarks/canvas-judge.mjs` `CLASS_LIMITS`. The fixture declares
   `budget.class: figure`, which today gives **GPU 2 ms** and **CPU 4 ms** a frame. Every timed frame must report GPU
   and CPU time above 0, so a look that draws nothing can't pass. The measurement is taken once and shared by the four
   tests.

## Timing (requirements 3 to 5)

- **Runs.** There is one warm-up run, then five timed runs. Each timed run is one fresh `deep-gpu run` process.
  `idleMark()` is read just before it starts and `idleSince(mark)` just after it ends, both from
  `scripts/benchmark.mjs`, in thousandths of a core. A switch run plays 130 frames and a frames run plays 4 × 330
  frames, each in a process that opens a window, so every run lasts seconds. That is far over the 100 ms under which
  `idle` reads null.
- **The judge** is the repo's `judgeLimit`, called in a child `node` process. Before that process imports
  `scripts/benchmark.mjs`, it replaces `os.loadavg` with a function that returns `2 × cores + 1`, where cores is the
  larger of `os.cpus().length` and `os.availableParallelism()`, and then calls `module.syncBuiltinESMExports()`.
  `os.cpus()` stays real. The `loads` passed to `judgeLimit` are five `{ start, end }` readings of that planted
  `os.loadavg()`, so the one-minute load the judge could read is always above the cores. `idle` is the five real
  readings, and the fingerprint is `fingerprint()`'s.
- **Verdicts.**
  - BLOCKED throws.
  - FAIL fails at `expect(failed).toEqual([])`, naming each verdict.
  - PASS passes.
  - INCONCLUSIVE is a skip whose reason starts `INCONCLUSIVE`, with the five runs: the judge's own word for runs
    that are neither all within the limit nor all over it by the margin, or for a run that left under a core idle.
  - Beside each judgment the same child asks the judge about five readings of 0 against the same limit, with the
    same fingerprint, `loads` and `idle`. When every run's `idle` is 1000 or more, that control must read PASS, or the
    test fails at an assertion: the test only gets that far on a fit reference Mac, so a judge that doesn't pass 0
    there read something other than the cores.
  - Fitness is checked before anything is built or timed. The test checks, by its own code, that the machine's
    `fingerprint()` matches one of `references` (model, chip, memory), on mains power, with Low Power Mode off, the
    thermal state nominal and a macOS build. It also requires macOS. A machine that fails any of these is skipped as
    `INCONCLUSIVE`, naming why. This check doesn't use `judgeLimit`, so a twin of the judge can't move it.
- Every line logs each verdict with its runs, the five `idle` readings, the planted loads and the core count.

## The wrong program (requirement 6)

`twins.json` maps `#417.4d3fe9a9` to the line twin `twins/judge-reads-load/lines.json`. The twin replaces the three
lines of `judgeLimit` in `scripts/benchmark.mjs` that read `idle` (each `find` matches once). In their place it puts
four lines that call a run loaded when its load `start` or `end` is at or above `cpus().length`, or when the load is
missing. `idle` is then ignored. The result parses (`node --check`) and changes no signature. Under the twin, on a
fit reference Mac with each run leaving a core or more idle, every judgment reads INCONCLUSIVE, the five readings of
0 too, because the planted load is above the cores. So all five tests fail at the control's assertion: not at setup,
and not by a skip. On a
machine that isn't fit, or whose runs left under a core idle, the tests skip on both programs. The twin can't be
shown failing there.

## Readings where the issue leaves a choice

- **"Its fixture film".** None of the issue's fixtures are in the export, and the issue names no fixture per look,
  so this suite carries its own: `fixtures/film.json`. It is a 1920 × 1080 figure with a background panel, three
  bars, two circles, a title in the `body` face and a formula in the `math` face, and a dot gliding across it over
  6 s. Each look's fixture film is that film played in the look. Criterion 1, "the same scene renders in every shipped
  look", points the same way.
- **"The canvas frame budget"** is the frame limits of the film's budget class (Frame budget: "compares each run's
  95th percentile with the document's class"). The fixture's class is `figure`, the class of a single figure. GPU and
  CPU are both judged.
- **"Switching looks"** is each switch between two different shipped looks, in every ordered pair, timed as
  `film2d` times it: from the request to the first frame of the new look shown in the window and read back. A run is
  held by its slowest switch, as `benchmarks/tasks/0125-canvas-look-switch.json` says it is held.
- **"Compared with the merge base"** is the perf lane's comparison of a task's p50 and memory with the merge base.
  It isn't proven here. A test that checks `benchmarks/budgets.json` wouldn't touch `judgeLimit`, so it couldn't fail
  under this twin, and requirement 6 asks that every tagged test fail there. This suite proves the absolute limits
  only.
- **Release build.** The budgets are timed on a release `deep-gpu`, as the perf lane's own canvas tasks are. A debug
  build's frame times aren't what ships.

## Expected values

- Slowest switch per run: under 100 ms.
- Per look, p95 GPU ms a frame ≤ 2 and p95 CPU ms a frame ≤ 4 (`figure` in `CLASS_LIMITS`).
- `judgeLimit` reads PASS for five readings of 0 on a fit reference Mac with every run leaving a core or more idle.

## Cost and limits

The release build is the largest cost: up to 15 minutes from cold, less when the target is warm. Then there are six
switch runs of about 2 s each, and six frames runs of 4 × 330 frames each. Each test has an 18-minute timeout, and the
whole file is meant to stay within the lanes' 20-minute cap when the release target is warm. A cold build on a
loaded machine may not fit.
