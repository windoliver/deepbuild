# Blind redraft for #4688: #166's budgets, judged by each run's idle cores

A blind draft of the timing criterion of issue #166 (water surfaces) under #4609's rule: a timing run counts by `idle`,
the cores the machine left idle over it, never by the one-minute load. Written from the issue, #4609's body, the design
and the base export (main at `98d8c9d0e`), where #166 is implemented. No other draft of this criterion was seen.

| ID | Criterion |
|---|---|
| `#166.198cb586` | Budgets, on the reference Mac in the local preflight, compared with the merge base: a lake filling half a 1080p frame with four waves, ripples and rain adds under 0.5 ms of GPU beside its mirror's own pass, and a 256 × 256 plate's waves add under 0.1 ms in the vertex stage |

## What was read

- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md`, "How we know version 0 works" (Dogfooding, Wrong programs,
  "Failing on an assertion", Criteria to tests); `docs/parallel-proof.md` section 12a.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark()` / `idleSince(mark)`, `measureOnce`.
- `tests/acceptance/1832/README.md` (the line form of a twin); `tests/acceptance/3537/` (a line twin of
  `scripts/benchmark.mjs`); `tests/acceptance/465-redraft-1830/` (the sibling budgets of #465);
  `tests/acceptance/4609/lane.json` and `plants/counters.mjs` (a load stand-in).
- The surfaces the criterion leads to: `benchmarks/tasks/0099-canvas-water.json` (task `canvas-water`, naming this
  criterion), `benchmarks/canvas.mjs` (`runs`, `release`, `once`, the `water` mode, `judge`),
  `benchmarks/stages.mjs` (`water`, `waterStage`), `benchmarks/canvas-judge.mjs` (`EFFICIENCY['canvas-water']`,
  `loadsOf`, `idleOf`), `scripts/budget-tasks.mjs` (`budgetsText`), and where `passes_ms` / `scene3d.water` come from
  in `crates/deep-gpu-layer/src/view3d.rs` and `crates/deep-canvas-scene3d/src/module.rs`.

## Run it

```sh
npm ci                                                       # once, in a fresh checkout
cargo build --locked --release -p deep-gpu-layer --bin deep-gpu   # through the machine's throttle, so the test's own build is a no-op
node --test tests/acceptance/166-redraft-4688/budgets.test.mjs
```

It must have the machine to itself (`lane.json`: `alone`, `timed`).

## How it reads the criterion

- **"In the local preflight, compared with the merge base"** is the perf lane's task `canvas-water` in
  `benchmarks/budgets.json` (its tasks folder). The test reads the task through `budgetsText`, requires its targets
  to be the issue's (`lake_gpu_ms` 0.5, `waves_vertex_ms` 0.1) and its `criteria` to name `#166.198cb586`, and runs its
  own `command` (`node benchmarks/canvas.mjs water`), the command the perf lane runs on the change and on the merge
  base. The merge base has no water, so the added cost is measured, as the task does, against the same plate drawn as a
  plain mirror (strength 1, blur 0) in the same process: the mirror's own pass is on both sides.
- **The stages** are the task's: a 400 m lake of 256 × 256 cells filling the lower half of a 1920 × 1080 frame, seen
  level from 2 m, with four waves, ripples at strength 0.3 and rain at 50 drops per m² per s; and a 10 m plate of
  256 × 256 cells seen from 300 m with the four waves, where few pixels are drawn, so its difference over the mirror
  plate bounds the waves' vertex-stage cost. Each side is 300 frames with `timings: true`; a reading is the
  difference of the two sides' median `gpu_ms`, floored at 0 by the task.
- **One run** is one fresh `deep-gpu run` process drawing all four stages (about 1,200 frames at 1080p), so every run
  lasts well over the 100 ms floor of `idleSince`; nothing had to be enlarged. The task makes one warm-up run and then
  five, and reads for each run the one-minute load at its start and end and `idle` by `idleMark()` / `idleSince(mark)`
  around the process.
- **Five runs, measured once**: the two tests share one run of the command; each judges its own reading.

## The judge and the planted load

Each limit is judged by `judgeLimit` imported from `scripts/benchmark.mjs` with `{ limit, runs, fingerprint, loads,
idle }`: the five readings, `fingerprint()` read after the runs, `loads` one `{ start, end }` per run and `idle` one
reading per run, both as the command reported them.

The command runs under `node --import fixtures/load.mjs`, which replaces `os.loadavg` with `4 × cores + 8` (from
`PLANT_166_LOAD`) and calls `module.syncBuiltinESMExports()`, so `canvas.mjs`'s `loadavg()` reads that load at every
run's start and end; `os.cpus()` stays real, so `idle` is the machine's own. The test checks every run's loads equal the
planted value (else BLOCKED: the stand-in didn't reach the reading). A judge that decides by the load can't pass.

## Outcomes and expected values

- Off a fit reference Mac (`references` in `scripts/benchmark.mjs`, mains power, Low Power Mode off, thermal state
  nominal, a macOS build), each test is skipped `INCONCLUSIVE: ...` before anything runs, or after the runs if the
  machine stopped being fit.
- With any run's `idle` under 1000 (or unread), skipped `INCONCLUSIVE: ...`.
- On a fit reference Mac with every `idle` >= 1000: PASS passes; FAIL fails at the assertion `FAIL: ...`; an
  INCONCLUSIVE verdict also fails at an assertion `FAIL: ...` (it reads the load, or the five runs straddle the
  limit); BLOCKED throws `BLOCKED: ...`, as does a command that fails, prints no report, or a non-release build.
- Expected on the implemented base on a fit reference Mac: PASS for both, every run under 0.5 ms and 0.1 ms.
- Each run's reading, `idle`, load at start and end, and the water pass's and mirror's GPU ms are printed.

## The twin

`twins/judge-reads-load/lines.json` replaces the three lines of `judgeLimit` that read `idle` (`if
(!Array.isArray(idle) ...`, its `off.push(... the cores weren't read ...)` and `else off.push(...idle.flatMap(...))`)
with three that read `loads` instead: INCONCLUSIVE when a run's load at its start or end is at or above
`cpus().length`, and `idle` ignored. Its `find` matches one place in the base's file, and the twinned file parses. Under
it, on a fit reference Mac with real idle cores, both tests read INCONCLUSIVE beside the planted load and fail at
their `FAIL:` assertion. Off a fit reference Mac they are skipped on both programs.

## What this suite does not prove

- That the vertex stage alone costs under 0.1 ms: the plate's reading is the whole frame's GPU difference over a mirror
  plate seen from far away, which bounds the vertex cost from above; `passes_ms` has no vertex-stage split.
- The stages' content: the command's report holds only readings, so the test doesn't see the documents it drew.
- The base run: not run here (no tests, builds or GPU in this job).
