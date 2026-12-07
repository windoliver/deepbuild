# #3266's budget, redrafted blind for #4688: 64 motion readings over a 60 s film, judged on each run's idle cores

Written blind at the export of `main` `8bb1ff2e8`, for one criterion of issue #3266:

- `#3266.04c06af1`: "Budget, drafted, on the reference Mac in the local preflight: 64 readings over a 60 s film read in
  under 20 ms"

The judging follows #4609: `judgeLimit` in `scripts/benchmark.mjs` (imported, not copied) on five runs after a warm-up,
each call giving `loads` and `idle`.

## What was read

Issue #3266's body, issue #4609's body and the criterion text. In the export: `AGENTS.md`, `GLOSSARY.md`,
`docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs, Failing on an assertion, Criteria
to tests), `docs/parallel-proof.md` (12a); `scripts/benchmark.mjs` (`idleMark`, `idleSince`, `judgeLimit`,
`fingerprint`), `scripts/loads-lint.mjs`, `scripts/proof-change.mjs` (`spans`); `benchmarks/canvas.mjs` (the release
build of `deep-show`); for the surface only, `crates/deep-show/src/geometry/motion.rs` (the row and its
`timing.check_ms`), `crates/deep-canvas-motion/src/motion_readings.rs` (the input's shape and its own unit-test film),
`crates/deep-show/src/kit/catalog.json`'s `film.motion` entry and `docs/adr/0067-film-motion-readings.md`; and for
conventions `tests/acceptance/3225/` (the scenario and the `check_ms` budget), `tests/acceptance/4291-redraft-4609/`,
`tests/acceptance/1406-redraft-4689/`, `tests/acceptance/4609/plants/counters.mjs` and `tests/acceptance/1832/README.md`
(the line form). Not read: `tests/acceptance/3266/` or any of the issue's evidence.

## Run

```sh
node --test tests/acceptance/3266-redraft-4688/budget.test.mjs
```

macOS or Linux, with cargo. `lane.json` runs the folder alone and names `budget.test.mjs` as timed. Node built-ins only.

## The test

| Test | Criterion | Expected |
|---|---|---|
| `#3266.04c06af1 64 readings over a 60 s film read in under 20 ms, on the reference Mac in the local preflight` | `#3266.04c06af1` | `judgeLimit` reads PASS with a limit of 20 ms |

1. Builds `deep-show` in release, as `benchmarks/canvas.mjs` does (`cargo build --locked --release -p deep-show --bin
   deep-show`, honoring `CARGO_TARGET_DIR`), and copies the binary to a temporary folder.
2. One process (`deep-show run`): the working agent shows the film (`deep_show`), then `verdict` on a claim whose 8
   requirements each hold the same `film.motion` check of 64 readings over `["0s", "60s"]`. Every row must read PASS,
   with 64 results each `held: true` (so the time is a whole reading's), and give `timing.check_ms`.
3. One such process is the warm-up. A run is P processes in a row, P = ceil(500 ms / the warm-up's wall), from 1 to 40,
   so each run lasts about half a second or more, well over the 100 ms `idleSince` needs. A run's number is the mean
   `check_ms` over its P x 8 rows: one check's read of 64 readings.
4. For each of five runs: the one-minute load before and after, `idleMark()` before and `idleSince(mark)` after.
5. `judgeLimit({ limit: 20, runs, fingerprint: fingerprint(), loads, idle })`.

Outcomes: FAIL fails. PASS passes. INCONCLUSIVE fails when this is a fit reference Mac and every run left 1000
thousandths of a core or more idle (the judge read the load); otherwise it skips with a message starting
`INCONCLUSIVE`. Fitness is the judge's own: a second `judgeLimit` call with the same fingerprint, five runs of 0 ms, a
load of 0 and one core idle per run, which reads PASS exactly when the fingerprint checks pass. That call decides
nothing about the budget.

**The load is pinned.** Before `scripts/benchmark.mjs` is imported, the test process patches `os.loadavg` to read
4 x cores + 1 and calls `module.syncBuiltinESMExports()`. The loads given to the judge are read from it, so they are
always above the core count, while `os.cpus()` (the cores' ticks `idleSince` reads) stays real. A judge that decides by
the load reads INCONCLUSIVE; one that decides by `idle` doesn't.

## The film

`film.mjs`: a 60 s `film` at 24 fps, 1920 x 1080. A door (`rect@1`, 40 x 40) stands at (1800, 540). Sixteen squares
`m00` to `m15` (`rect@1`, box -20 to 20) start at (200, 60 + 60k). Square k's three channels, linear from `k mod 8` s to
`60 - k mod 8` s then held: position x + 400, `rot/2` 0 to 90 (absolute), scale (1, 1, 1) to (1.5, 1.5, 1). Its four
readings: `moves {dir: right, by: [399.9, 400.1]}`, `moves {toward: door}`, `turns {dir: cw, by: [89.9, 90.1]}`, `grows
{by: [1.49, 1.51]}`: 16 x 4 = 64.

## Wrong program

`twins.json` maps `#3266.04c06af1` to `decides-by-load`. Its `lines.json` replaces the three lines of `judgeLimit` that
read `idle` with three that read `loads`: INCONCLUSIVE when a call gives no `{start, end}` per run, and a run is loaded
when its load at start or end is at or above `cpus().length`; `idle` is ignored. Applied to a copy outside the export,
the file passes `node --check`. Under it, on a fit reference Mac with every run's idle at one core or more, the planted
load reads every run loaded, the verdict is INCONCLUSIVE, and the test fails at `assert.equal(verdict.status, 'PASS')`.

## Readings where the issue leaves a choice

- **"64 readings"**: 64 entries of one check's `expect`, the most the check takes, all single readings of four kinds.
  Orders are left out: an order holds two readings, which would make "64" ambiguous.
- **"A 60 s film"**: the span `over` is the film's whole 60 s; 24 fps, as the crate's own test film uses.
- **"Read in under 20 ms"**: the row's `timing.check_ms`, the time `deep-show` spends in the readings for one check,
  not the process's wall.
- **"In the local preflight"**: this test in its lane; no merge base is named, so none is timed.
- **Several requirements per process**: each a full read of the same 64 readings, so one run holds enough work to be
  read by `idleSince`.

## Not run

Nothing was built or run here (the brief forbids it). The suite's runtime is a guess: a warm release build takes
seconds, a cold one several minutes; the six timed stages take about 3 s plus the warm-up. Whether `deep-show` presents
the film without an error issue and every reading holds was read from the code, not seen.
