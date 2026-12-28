# Blind redraft for #465's budget criterion, judged on each run's cores idle (#4609)

Criterion `#465.5d373d2b`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: the fused
finish (print wear, tone curve, screen, grain and vignette) costs under 0.3 ms at 1080p, a flare under 0.3 ms, a mirror
under a quarter of the scene's frame time, and an indexed look's target under 1 MB".

One test, `budgets.test.ts`. Its name carries the ID. Its timing follows #4609: `judgeLimit` decides whether a run is
loaded by that run's `idle`, and the one-minute load decides nothing.

## What was read

- The inputs: #465's body, the criterion and its ID, #4609's body, and the job's requirements.
- In the base export: `AGENTS.md`, `GLOSSARY.md`, `docs/parallel-proof.md` (sections 3, 5 "Binaries for tests" and
  12a), and `tests/acceptance/1832/README.md` for the line-twin form.
- `scripts/benchmark.mjs`: `judgeLimit`, `idleMark`, `idleSince`, `fingerprint` and `references`.
- `scripts/budget-tasks.mjs` (`budgetsText`) and `benchmarks/tasks/0096-canvas-flares-mirrors.json`. That is the task the
  budget window compares with the merge base. It names this criterion.
- `benchmarks/stages.mjs` (`flaresMirrors`), `benchmarks/canvas.mjs` and `benchmarks/canvas-judge.mjs`: the stage, the
  finish and how the bench reads the costs.
- `scripts/proof-binaries.mjs`: how a test's own literal `cargo build` is found and built before the test runs.
- `crates/deep-gpu-layer/src/view3d.rs` (each frame's `gpu_ms` and `pixel_hash`), `film.rs` (`indexed.target_bytes`)
  and `crates/deep-groups-render/src/indexed.rs` (`target_bytes`).
- For conventions only: `tests/acceptance/311-redraft-4609/`, `1381/` and `464/`. `fixtures/look.json` is a copy of
  `464/fixtures/look.json` with its ID and description changed. Nothing is imported from another suite.

## How to run

On a reference Mac (one of `references` in `scripts/benchmark.mjs`), on mains power, with Low Power Mode off and the
thermal state nominal:

```sh
npm ci   # once, if node_modules is missing
cargo build --locked --release --bin deep-gpu   # the test runs this build itself; done first, it compiles nothing
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/465-redraft-4688 --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/465-redraft-4688/tsconfig.json
```

`lane.json` runs the folder alone and marks `budgets.test.ts` as timed. The proof lanes find the test's literal
`cargo build --locked --release --bin deep-gpu` and build it before the test runs. Run cold, that build can take most of
the lane's 20-minute cap. Once built, the test runs one guard process and six timed processes of 1,200 frames each at
1080p, which takes a few minutes on a reference Mac.

## What the test does

1. **Pins the load.** In the vitest worker that calls `judgeLimit`, `os.loadavg` is replaced with one that returns the
   machine's core count + 8.5, and `module.syncBuiltinESMExports()` is called. So `scripts/benchmark.mjs`'s
   `loadavg` reads the planted value too. `os.cpus()` stays real. The test checks that the pin worked: a fresh
   `node:os` gives the planted value, and that value is above the cores. Each run's `loads` entry is
   `{ start, end }` read through the planted `os.loadavg`. The original is restored in `finally`.
2. **Checks the budget record.** `budgetsText(benchmarks/budgets.json)` holds a task whose `criteria` names
   `#465.5d373d2b` and whose targets hold 0.3, 0.3, 0.25 and 1,000,000. This is the task the budget window compares
   with the merge base, as `docs/parallel-proof.md` section 12a and its reading rule say.
3. **Skips off macOS.** Anywhere other than macOS the test skips with `INCONCLUSIVE`, because the renderer draws on Metal.
   On macOS it builds the release `deep-gpu` and copies it to a temporary folder.
4. **Checks the indexed target, on any Mac.** `film2d` draws an empty 1920 × 1080 figure in an indexed look (target
   320 × 180, scale 6). The reply's `indexed.target_bytes` must be a positive number under 1,000,000. This is a
   count, not a time, so it is held on any Mac.
5. **Checks that each side draws its feature.** At frames 0, 75, 150 and 225 (`view3d`, `from`, `capture`, `targets:
   ['final']`), the finish side, the flare side and the mirror side each have a `pixel_hash` that differs from the
   plain stage's in at least one frame. This shows the timing sees each feature.
6. **Skips if this Mac can't judge.** If `fingerprint()` isn't a fit reference Mac (a reference model, chip and memory,
   mains power, Low Power Mode off, thermal state nominal, macOS build present), the test skips with
   `INCONCLUSIVE <why>` before it times anything.
7. **Times the runs.** One warm-up run, then five. A run is one fresh release `deep-gpu run` process with four `view3d`
   calls at 1920 × 1080, 300 frames each at 30 fps, `timings: true`: plain, plain with the fused finish, the flare
   stage and the mirror stage. The order of the calls reverses on odd runs. `idleMark()` is taken just before the
   process and `idleSince(mark)` just after it, which gives that run's `idle`. Each run takes several seconds, far over
   the 100 ms floor.
8. **Judges the five runs with `judgeLimit`.** Each of the three timing limits is judged under the fingerprint read
   before the runs and the one read after them, each time with that limit's five runs, the planted `loads` and the
   five `idle` readings.

## Expected values

| Reading | Per run | Limit |
|---|---|---|
| Fused finish | median `gpu_ms` with `finish: [print_wear, tone_curve, screen, grain, vignette]` − median without, floored at 0 | under 0.3 ms |
| Flare | median `gpu_ms` of the stage with `effect@1` `kind: flare` (from lights, 8 ghosts, halo, 6 streaks, 6 blades) − plain, floored at 0 | under 0.3 ms |
| Mirror | (median `gpu_ms` with the floor's material a `mirror` in the plane `floor` − plain) ÷ plain, floored at 0 | under 0.25 |
| Indexed look's target | `indexed.target_bytes` of `film2d` | under 1,000,000 bytes, on any Mac |

The stage matches `benchmarks/stages.mjs`'s: a 20 m floor plate, twelve boxes, a sun and a 0.05 m point light, under a
camera orbiting from 30° to 150° over 10 s. The look is physical with a filmic tone map and no other finish, bloom,
AO or ground.

## Verdicts

- `BLOCKED` from any `judgeLimit` call throws.
- `FAIL` from any call fails the test with a message starting `FAIL`. So does an indexed target of 1,000,000 bytes or
  more.
- `INCONCLUSIVE` from any call:
  - If both fingerprints are a fit reference Mac and every run's `idle` is a number ≥ 1000, the test **fails**. The
    judge has read the load, which is planted above the cores.
  - Otherwise (not a reference Mac, not fit, or a run with `idle` under 1000 or unread), the test skips with a reason
    starting `INCONCLUSIVE`.
- `PASS` under every call passes.

## The wrong program

`twins.json` maps `#465.5d373d2b` to the line twin `twins/judge-reads-the-load/lines.json`. It edits
`scripts/benchmark.mjs`'s `judgeLimit`. The three lines that read `idle` (under one core is loaded, unread is
INCONCLUSIVE) become lines that read `loads` instead. A run whose load `start` or `end` is at or above
`cpus().length`, or isn't a number, makes the verdict INCONCLUSIVE, and `idle` is never read. The `find` block matches
exactly once in the export's file. The twin's file passes `node --check`.

Under the twin, every planted load is above the cores, so on a fit reference Mac whose runs each left a core or more
idle, every call reads INCONCLUSIVE. The test then fails at its assertion "the judge reads no INCONCLUSIVE". It doesn't
fail at setup or by a skip, because the pin, the record, the indexed target and the guards don't use `judgeLimit`.
Off a reference Mac, or on a busy one, the test skips under both programs. It can only prove the criterion where the
criterion counts.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** The test can't run the merge base. It holds that the record the budget window
  compares with the merge base (`benchmarks/budgets.json`'s task naming this ID) holds the criterion's four numbers.
  The test itself judges the limits on this checkout's build.
- **"1 MB"** is 1,000,000 bytes, the task's own target.
- **"An indexed look's target"** is the indexed basis's GPU targets for a 1080p frame at target 320 × 180, scale 6, the
  bench's choice, as `film2d` reports them.
- **"Under a quarter of the scene's frame time"** is the mirror's added median GPU time over the plain stage's median
  GPU time.
- **"Costs"** is the difference between two sides' median per-frame `gpu_ms` in one process. A negative difference
  reads as 0.
- **An INCONCLUSIVE on a fit Mac for spread runs** ("neither all within nor all over") also fails the test, as the
  requirements say. It can't be told apart from a judge that read the load.

## Not run

Per the job's rules, nothing was built or run. `tsc` wasn't run because the export has no `node_modules`.
`BASE-FAILURE.txt` isn't written: the base already judges on `idle`, so the test is expected to PASS there on a fit
reference Mac at rest, or to skip `INCONCLUSIVE` elsewhere.
