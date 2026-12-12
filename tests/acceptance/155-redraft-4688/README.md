# Blind redraft for #155's budget criterion, under #4609's rule

One criterion of #155, written blind, so the render limit is judged by the cores the machine left idle over each run
(#4609), not by the one-minute load.

| ID | Criterion (short) | Test | Twin |
|---|---|---|---|
| `#155.3c3c0a49` | budgets on the reference Mac, compared with the merge base: every preset's variants render under 30 s; 32 spawned voices play 10 minutes with no underrun | `budgets.test.mjs` (one test) | `decides-by-load` |

## What I read

- `issue-155.md`, `issue-4609.md` and the criterion's ID, as handed to this job.
- `docs/technical-design.md`: How we know version 0 works (Wrong programs, Dogfooding, Failing on an assertion,
  Criteria to tests); Spawn and analysis bake; Score and foley. `docs/parallel-proof.md` section 12a. `AGENTS.md`,
  `GLOSSARY.md`.
- `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`,
  `validateBudgets`), `scripts/budget-tasks.mjs`, `scripts/proof-binaries.mjs` and `scripts/proof-runs.mjs` (how a
  test's own `cargo build` is built first, and what counts as failing at an assertion).
- `benchmarks/foley.mjs`, `benchmarks/tasks/0171-foley-render.json`, `benchmarks/spawn.mjs`,
  `packs/foley-1.0.0/pack.json`, `packages/jobs/foley/tool/render.mjs` and `variants.mjs`.
- `crates/deep-show/src/device.rs` (`soak`), `mixdown.rs` (the `soak` and `media_mix` calls), `spawn.rs` (a spawn's
  fields and its voice reports), `generator.rs`.
- `tests/acceptance/1832/README.md` (the line form of a twin), and for conventions `tests/acceptance/501/`,
  `4609/` and `1830-redraft-4609/`. Nothing is imported from another suite.

## How to run

On a reference Mac, from the checkout's root, with Node 24 and `npm ci` done:

```sh
node --test tests/acceptance/155-redraft-4688/budgets.test.mjs
```

The test builds `cargo build --locked --release --bin deep-show` itself (the proof lane builds it first, as it does
any `cargo build` a test writes out). It runs alone (`lane.json`).

## What the test does

1. **Every preset.** `packs/foley-1.0.0/pack.json` holds the 90 presets `<material>.<action>@1`, the 10 materials ×
   9 actions the issue names.
2. **Compared with the merge base.** By section 12a's reading rule, "in the local preflight, compared with the merge
   base" is met by the budget window's record once a task of `benchmarks/budgets.json` names the criterion. The test
   asserts the manifest (as `budgetsText` composes it) passes `validateBudgets` and holds a task running
   `node benchmarks/foley.mjs` whose criteria or reason names `#155.3c3c0a49` (at the base: `foley-render`, margin
   0.5). The test itself doesn't time the merge base.
3. **Fit or not.** Off a fit reference Mac (`fingerprint()` against `references`: model, chip and memory, mains power,
   Low Power Mode off, thermal state nominal, a macOS build) the test skips with `INCONCLUSIVE: ...` before any run.
4. **The load, pinned.** `os.loadavg` answers `2 × cores + 1` in the test's process and
   `module.syncBuiltinESMExports()` carries it into `benchmark.mjs`'s `loadavg`; `os.cpus()` stays real. Every run
   checks that the load `measureOnce` read is the planted one, else BLOCKED.
5. **The render limit.** One run is `node benchmarks/foley.mjs`, the perf task's own command: all 90 presets rendered
   into 3 levels × 4 round robins at 48 kHz, each in its own `foley-render@1.0.0` process, at once. It is timed by
   `measureOnce(..., follow = false)` as `judgeTask` times a limit run. Its reading is `elapsedMs`, the whole
   command's wall time, Node's starts included; the benchmark's own `ms` line is printed beside it. One warm-up run,
   then five, each with its `idle` (`run.idle`, from `idleMark`/`idleSince`) and its loads. Each run takes seconds,
   far past 100 ms, so none was enlarged. `judgeLimit({ limit: 30000, runs, fingerprint, loads, idle })` decides:
   - BLOCKED throws;
   - the Mac left its fit state during the runs, or any run's `idle` under 1000 (or null): skipped, `INCONCLUSIVE`;
   - FAIL: an assertion `FAIL: ...`;
   - anything but PASS on a fit Mac with every `idle` at 1000 or more: an assertion `FAIL: judgeLimit read ...`.
6. **The soak**, only after the render passes. The 12 variants of `metal.scrape@1`, rendered by
   `packages/jobs/foley/tool/render.mjs` with the params a film's plan gives (seed `foley.metal.scrape@1`), are kept as
   assets. A media document holds one spawn over a baked list of 12,000 `scrape` occurrences 50 ms apart over 600 s,
   playing the 12 variants as takes of their levels, `max_voices: 32`, `steal: oldest`. A scrape variant is 2 s or
   more, so 32 voices are always live after the first 1.6 s. One `deep-show run` makes two calls: `media_mix`, whose
   voice reports must show exactly 32 voices live at every whole second from 2 s to 599 s, then `soak` for 600 s on
   the default output. `idle` is read over that process with `idleMark`/`idleSince`, and the loads beside it.
   - `refused` with `no_output`, `device_failed` or `interrupted`: BLOCKED;
   - `idle` under 1000: skipped, `INCONCLUSIVE`;
   - else `played`, 600 s, and `stats.underruns` 0, each an assertion `FAIL: ...`.

Each run's reading, its idle and its loads, the judge's verdict, and the soak's stats, idle and loads go to the
console, as lines starting `#155.3c3c0a49`.

## Readings where the issue leaves a choice

- **What one render run is:** every preset's variants rendered once, as `benchmarks/foley.mjs` renders them (all 90 at
  once), timed whole by `elapsedMs`. Five after one warm-up.
- **"32 spawned voices":** 32 voices of one Spawn live at once for the whole soak (its `max_voices`), each a foley
  variant made by the foley renderer. The template plays the rendered asset directly, not through a
  `src: generator` strip: the generator's job resolution is another criterion's, and it would need the hub's done
  `deep_job` replies handed over.
- **"No underrun over 10 minutes":** the device gate's `stats.underruns` from `soak` over 600 s of real time is 0.
  This is a count over one fixed-length play, not a timed limit, so it isn't five runs through `judgeLimit`; the
  #4609 rule still holds for it: a soak with under one core idle over it reads INCONCLUSIVE, never FAIL or PASS.
- **The planted load:** `2 × cores + 1`.
- **Length:** about 1 to 2 minutes of renders and 10 minutes of soak, under the proof lane's 20-minute run once
  `deep-show` is built.

## The twin

`twins/decides-by-load/lines.json` replaces, in `scripts/benchmark.mjs`'s `judgeLimit`, the three lines that read
`idle` (the `if (!Array.isArray(idle) ...` line, its `off.push(\`the cores weren't read ...` line and the
`else off.push(...idle.flatMap(...` line) with two that call a run loaded when the larger of its start and end load is
at or above `cpus().length`, ignoring `idle`. On a fit reference Mac the planted load makes every run loaded, the judge
reads INCONCLUSIVE, and the test fails at `FAIL: judgeLimit read INCONCLUSIVE ...`. Its `find` lines match once in
the base's file, and the twinned file parses (`node --check`). `twins.json` maps `#155.3c3c0a49` to it.

## What this suite doesn't prove

- Off a fit reference Mac it proves nothing: it skips as INCONCLUSIVE, under the twin too.
- The merge-base comparison is the budget window's, through the `foley-render` task; this test only checks the task
  is there and valid.
