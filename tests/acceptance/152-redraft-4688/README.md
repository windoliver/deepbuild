# Blind redraft for #4609: #152's budgets, judged on each run's idle cores

A blind redraft of #152's budget criterion `#152.bf3ca25d` ("Budgets, on the reference Mac in the local preflight,
compared with the merge base: each look plays the 1080p test scene within the showpiece budget in 2D and 3D, and
checking the pack's version takes under 1 s"), under #4609's rule: `judgeLimit` in `scripts/benchmark.mjs` decides
whether a timing run was loaded by `idle`, the cores the machine left idle over the run, never by the one-minute load.
Written from issue #152's body, #4609's body, the design and the base export (main at `98d8c9d0e`) only. #152's own
suites were not in the export and were not read.

## What was read

- `AGENTS.md`, `GLOSSARY.md`.
- `docs/technical-design.md`: How we know version 0 works (Wrong programs, Failing on an assertion, Criteria to tests),
  Every task carries its own budgets, The reference Macs, the canvas row of the budgets table (a showpiece under 10 ms
  of GPU, 4 ms of CPU). `docs/canvas-primitives.md`: the budget class table (showpiece: 10 ms GPU, 4 ms CPU).
  `docs/parallel-proof.md` 12a.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`.
  `scripts/budget-tasks.mjs` (`budgetsText`), `scripts/loads-lint.mjs` (head).
- `benchmarks/canvas.mjs` (`runs`, `release`, `once`, the `print` workload's registration),
  `benchmarks/print-pack.mjs`, `benchmarks/canvas-judge.mjs` (`CLASS_LIMITS`), `benchmarks/tasks/0163-canvas-print.json`.
- `packs/print-1.0.0/pack.json` (its fourteen looks), `crates/deep-show/src/packs.rs` (`install_pack`'s `check_ms`).
- `tests/acceptance/1832/README.md` (line twins), `tests/acceptance/149-redraft-3865/` and
  `tests/acceptance/262-redraft-1830/budgets.test.ts` for the house style of budget suites.

## The surface

`node benchmarks/canvas.mjs print`, the command of budgets task `canvas-print`, which the local preflight's perf lane
runs. It builds release `deep-show` and `deep-gpu`, then one warm-up run and five, each run two fresh processes: a
`deep-show run` installing `packs/print-1.0.0` as `deepbuild/print` (its reply's `check_ms` is the pack's check, the
time to check the pack's version), and a `deep-gpu run` playing the shared test scene in every look of the pack, in 2D
(`film2d`) and 3D (`view3d`) at 1920 × 1080, 30 warm frames then 300 timed. Each run carries `loadStart`, `loadEnd`
and `idle` (`idleMark()` before the run, `idleSince(mark)` after), as `canvas.mjs`'s `runs` reads them. The scene is the
bench's own fixture; this suite does not read or import it.

## Readings where the issue leaves a choice

- **One run** is one of `canvas.mjs`'s five runs after its warm-up: the pack install and the 28 plays together. Its
  `idle` covers all of it, so the pack check is judged with the idle of the run that holds it. A run lasts many seconds
  (28 plays of 330 frames), far over the 100 ms floor, so no run was enlarged.
- **Each look within the budget**: per run, the worst look's p95 (nearest rank over the 300 timed frames) is taken,
  separately for 2D and 3D and for GPU and CPU. Five numbers per series go to `judgeLimit`: 2D GPU and 3D GPU against
  10 ms, 2D CPU and 3D CPU against 4 ms (the showpiece class), the pack check against 1000 ms. Five judgements; all must
  PASS.
- **Compared with the merge base**: the perf lane compares the task's command with the merge base (p50, 20 samples a
  side, design: Every task carries its own budgets). This test asserts the task is in `benchmarks/budgets.json` (as
  `budgetsText` composes it) with the command above, the targets `{frame_gpu_p95_ms: 10, frame_cpu_p95_ms: 4,
  pack_check_ms: 1000}` and a margin. The p95 limits themselves are judged here.
- **Reference Mac fitness** is read from `fingerprint()` against `references` (model, chip, memory), mains power, Low
  Power Mode off, thermal state nominal and a macOS build; before the bench runs (so an unfit machine skips without an
  hour of work) and again on the report's fingerprint.

## Pinning the load

`plant-load.mjs` is a `--import` preload in the child that measures: it sets `os.loadavg` to `4 × cores + 1` and calls
`module.syncBuiltinESMExports()`, so the `loadavg` binding `canvas.mjs` and `benchmark.mjs` hold reads the planted load,
while `os.cpus()` stays real, so `idle` is the machine's. The test checks every run's `loadStart` and `loadEnd` in the
report are above `os.cpus().length` (BLOCKED otherwise). A judge that decides by the load can't pass.

## Outcomes

- Every judgement PASS: the test passes.
- Any FAIL: fails at `expect(...).not.toBe('FAIL')`, message `FAIL ...`.
- BLOCKED (from the judge, or a report missing a look, a dimension, a frame, the 1080p size, one shared scene, a release
  build, five runs, or the planted load; or the bench not running to its end): the test throws `BLOCKED: ...`.
- INCONCLUSIVE off a fit reference Mac, or with any run's `idle` under 1000 or unread: skipped, reason `INCONCLUSIVE`.
- INCONCLUSIVE on a fit reference Mac with every run's `idle` at least 1000: fails at `expect(...).toBe('PASS')`,
  message `FAIL: INCONCLUSIVE on a fit reference Mac ...`. This also catches five runs straddling a limit, which leaves
  the criterion unproven.
- Each run's worst p95s, pack check, `idle` and loads, and each judgement, are printed to the console.

## Wrong program

`twins/judge-reads-the-load/lines.json` replaces, in `scripts/benchmark.mjs`'s `judgeLimit`, the three lines that read
`idle` (`if (!Array.isArray(idle) ...`, `off.push(\`the cores weren't read ...\`)`, `else off.push(...idle.flatMap(...))`)
with three that read `loads`: INCONCLUSIVE when the loads aren't five readings, or a run's load at its start or end is
at or above `cpus().length`; `idle` is ignored. Its `find` matches once in the base file and the result parses. Under
it, on a fit reference Mac with cores idle, every judgement reads INCONCLUSIVE against the planted load and the test
fails at its last assertion. `twins.json` maps `#152.bf3ca25d` to it.

## Run it

```sh
npm ci
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/152-redraft-4688 --testTimeout=7500000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/152-redraft-4688/tsconfig.json
```

`canvas.mjs print` runs `cargo build --release` for both binaries itself. `lane.json` runs the folder alone, its one
file timed.

## Expected values

On a fit reference Mac with at least one core idle in every run: five PASS judgements (each run's worst p95 at most
10 ms GPU and 4 ms CPU in 2D and in 3D, pack check at most 1000 ms). Elsewhere: skipped INCONCLUSIVE.

## Not run

Not run here: it needs release builds and a Metal device, and this job builds nothing. `tsc` and `node --check` pass.
