# #1992's cost criterion, blind redraft for #4609 (and #4688)

A blind redraft of `#1992.9d39bde2`, written from issue #1992, issue #4609's rule and the design only, at an export of
`main` at `8bb1ff2e8`. The issue's own test folders were not read.

## What was read

- Issue #1992's body and the one criterion: "Linear fog costs what exp does: the castle fixture with `fog_curve:
  linear` holds its p50 frame time within 2% of the same fixture with exp, on the reference Mac in the local preflight,
  against the merge base".
- Issue #4609's body (a run is loaded by the cores it left idle, never by the one-minute load).
- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs,
  Failing on an assertion, Criteria to tests), `docs/parallel-proof.md` (12a).
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `benchmarks/canvas.mjs` (`release`,
  `once`, `runs`), `benchmarks/stages.mjs` (`fogLinear`), `benchmarks/canvas-judge.mjs`,
  `benchmarks/tasks/0168-canvas-fog-linear.json`, `crates/deep-canvas-scene3d/src/sky.rs` (the `fog_curve` parse),
  `packs/examples/castle.json` and `castle.look.json`.
- For conventions only: `../4291-redraft2-merge-base/` (merge base read at run time, idle per run), `../191/helpers.ts`
  (`mergeBasePhysics`: `git archive` of the merge base, built in its own `CARGO_TARGET_DIR`), `../262-redraft-1830/`
  (INCONCLUSIVE skips), `../2674/scene.mjs` (a pinned `os.loadavg` with `syncBuiltinESMExports`), `../1832/README.md`
  (the line form of a twin).

## How to run

```
npx vitest run tests/acceptance/1992-redraft-4688/
npx tsc -p tests/acceptance/1992-redraft-4688 --noEmit
```

The lane runs it alone (`lane.json`): it builds release binaries and times the GPU.

## What the test does

`cost.test.ts`, one test, `#1992.9d39bde2 the castle fixture with fog_curve linear holds its p50 frame time within 2%
of the same fixture with exp, against the merge base, release deep-gpu, judged by judgeLimit on each run's idle cores`:

1. Pins the load: `pin-load.ts`, imported first, replaces `os.loadavg` with one that reads the core count plus 8 and
   calls `module.syncBuiltinESMExports()`, before `scripts/benchmark.mjs` is imported. `os.cpus()` stays real, so
   `idleMark`/`idleSince` read the kernel's real per-core ticks.
2. Asks the judge whether this machine can judge now: `judgeLimit` on five readings of 0.5 against 1, with five
   `loads` of `{ start: 0, end: 0 }` and five `idle` of every core idle. Anything but PASS (not a reference Mac, not
   on mains, Low Power Mode, thermal state) skips with `INCONCLUSIVE: ...` before any build. The probe's loads are zero
   so that a judge that reads the load can't turn this machine-fitness question into a skip.
3. Reads the merge base as `git merge-base HEAD origin/main` (BLOCKED if git gives none). Builds this checkout's
   release `deep-gpu` (`cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`, as `benchmarks/canvas.mjs`
   does). When the merge base is HEAD (on main) that one binary is both sides; otherwise the merge base is exported by
   `git archive` under `target/acceptance-1992-redraft-4688-base/<sha12>/` and built there in its own
   `CARGO_TARGET_DIR`.
4. Writes two copies of this checkout's `packs/examples/castle.json`: one with the sky's `fog_curve: "exp"` (as
   committed), one with `fog_curve: {"linear": {"near": 0, "far": 693}}`, the same halfway distance as exp at the
   castle's `fog_density` 0.002 (ln 2 / 0.002 = 346.6 m = (0 + 693) / 2). BLOCKED if the density isn't 0.002.
5. One warm-up run and five runs. A run draws the castle's orbit, `view3d` of 300 frames at 30 fps at the castle's own
   size with `castle.look.json`, `packs/composites-1.0.0` and `timings: true`, once with exp on the merge base's
   `deep-gpu` and once with linear on this build's, each in a fresh process (the order alternates by run). Its reading
   is the linear side's p50 `gpu_ms` over the exp side's.
6. Each run: the (pinned) one-minute load at its start and end, `idleMark()` before it and `idleSince(mark)` after it.
   `judgeLimit({ limit: 1.02, runs, fingerprint, loads, idle })` decides.
7. FAIL fails at `expect(verdict.status).not.toBe('FAIL')`. PASS passes. INCONCLUSIVE (or BLOCKED) on a machine the
   same probe still calls fit, with every run's `idle` read and at least 1000, fails at
   `expect(verdict.status).toBe('PASS')`: the judge read the load. Any other INCONCLUSIVE skips with a message starting
   `INCONCLUSIVE`.

### Each run's idle reading spans well over 100 ms

One run is two fresh `deep-gpu` processes, each starting a GPU device, loading the castle and its packs and drawing 300
frames: seconds of wall time, and the idle mark is taken before the first starts and read after the second ends.

## Expected values

| Criterion | Expected |
|---|---|
| `#1992.9d39bde2` | five runs of linear p50 GPU ms / merge-base exp p50 GPU ms, each at or under 1.02: `judgeLimit` PASS on a fit reference Mac with each run leaving a core or more idle, whatever the load reads |

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit`: the three lines that read `idle` are
replaced by lines that read `loads`, calling a run loaded when its load at start or end is at or above `cpus().length`
(and the load unread when a reading is missing); `idle` is ignored. Under it the probe (zero loads) still reads PASS on a
fit reference Mac, the real call (load pinned at cores + 8) reads INCONCLUSIVE, every run's `idle` is at least 1000 on
an otherwise quiet Mac, and the test fails at `expect(verdict.status).toBe('PASS')`.

## Readings where the issue leaves a choice

- **"Against the merge base".** Read as: the exp side is the merge base's build, so the reading is this change's linear
  frame time over the merge base's exp frame time on the same fixture. On main the merge base is HEAD and the two sides
  are one binary, which is the same as linear over exp on this build. Both sides get this checkout's `castle.json`
  (with only `fog_curve` set), so they draw the same fixture.
- **"p50 frame time".** The p50 of the 300 frames' `gpu_ms`, as the repo's own `canvas-fog-linear` task reads it.
- **"Within 2%".** `judgeLimit`'s limit 1.02 on the ratio, with its own margin for FAIL.
- **Linear's distances.** `near: 0, far: 693`, so the linear curve is half fogged where exp is (the issue's criterion 1
  fits curves at the same halfway distance).
- **An INCONCLUSIVE from spread** (the five runs straddle 1.02 within the margin) on a fit, idle Mac fails, as the
  brief's rule asks; it is not told apart from a judge that read the load.

## Wall time

On main (merge base = HEAD): one release build of `deep-gpu`, warm in a lane that has built it, a few minutes cold;
then 12 orbits of 300 frames, about 5 to 15 s each, so 1 to 3 minutes. On a branch whose merge base is older, a second,
cold release build of `deep-gpu` in its own target dir, estimated 8 to 12 minutes on a reference Mac. The test's bound
is 17.5 minutes; a branch run whose two cold builds take longer than that times out, never passes.

## Not tested here

- "In the local preflight": the test runs where its lane runs; it doesn't check that the preflight called it.
- A wrong program in the renderer (a linear curve that costs more than exp) is not planted as a twin: the brief asks
  only for the judge twin for a `judgeLimit` verdict, and a slow-linear plant would read FAIL only on a reference Mac.
