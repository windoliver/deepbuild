# Blind redraft of #3225's budget criterion under #4609's timing rule

Written blind from issue #3225's body, issue #4609's body (the rule a timing judge follows now), the criterion text,
`docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md` (12a), `AGENTS.md`, `GLOSSARY.md` and
the source of the export of `main` at `8bb1ff2e8`. The source was read to learn the surface: `crates/deep-canvas-motion/src/relations.rs`,
`crates/deep-show/src/geometry/relations.rs`, `docs/adr/0008-scene-relations.md`, `scripts/benchmark.mjs`
(`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `benchmarks/canvas.mjs` (the release build), and the runner
conventions of `tests/acceptance/3226/`, `4291-redraft-4609/`, `262-redraft-1830/`, `3551/` and `1832/README.md`. Nothing was
built or run.

## Run

```sh
npm ci
npx vitest run tests/acceptance/3225-redraft-4688/
npx tsc -p tests/acceptance/3225-redraft-4688/tsconfig.json
```

`lane.json` runs the folder alone; `budget.test.ts` is timed.

## The criterion

| ID | Criterion | Expected |
|---|---|---|
| `#3225.ecf55c06` | Budget, drafted, on the reference Mac in the local preflight: 64 relations over a 1,000-item scene read in under 5 ms | `judgeLimit({ limit: 5, ... })` reads PASS on the five runs' ms per reading |

Test: `#3225.ecf55c06 64 relations over a 1,000-item scene read in under 5 ms on a release deep-show: five runs after a
warm-up, judged by judgeLimit`.

## How it measures

- **Build.** `cargo build --locked --release -p deep-show --bin deep-show` (default features, the full set), as
  `benchmarks/canvas.mjs` builds it; the binary is copied out of `target/release/` (honoring `CARGO_TARGET_DIR`). No debug
  build is timed (parallel proof 12a).
- **Scene.** One stored scene document: a floor and 999 boxes of 0.4 m standing on it on a 1.5 m grid (1,000 items),
  turned by 0°, 90°, 180° or 270°, with collections `g0` to `g7` (the boxes split eight ways) and `all` (every box).
- **The 64 relations.** Eight `{a: gN, rel: on, b: floor, count: [0, 999]}`, which read every box once, and 56 between
  single boxes cycling through all seven relations (`inside` against the collection `all`, `near`/`apart` with `d: 2`).
  A reading gives 999 + 56 = 1,055 results.
- **The surface.** `deep-show run` with one claim whose requirements are 40 copies of that `scene.relations` check and one
  `verdict` call. Each row's `timing.check_ms` is the reading's own time (ADR 0008: from the evaluated poses to the results,
  without evaluating the frame or looking up transforms). Each row is checked first: kind `scene.relations`, result PASS or
  FAIL (a reading of every relation, never INVALID or INCONCLUSIVE), 1,055 results and a numeric `check_ms`.
- **A run** is one `deep-show run` process; its value is the mean `check_ms` of its 40 readings. The process loads and
  validates the 1,000-item document and evaluates its frame 40 times, so each run lasts well over 100 ms and its `idle`
  (from `idleMark()` before the spawn, `idleSince(mark)` after it) is read. One warm-up run, then five.

## How it is judged

- **Load pinned.** Before `scripts/benchmark.mjs` is imported, the test sets `os.loadavg` to `2 × cores + 1` and calls
  `module.syncBuiltinESMExports()`; `os.cpus()` stays real. Each run's `loads` entry is read from that stand-in, so the
  judge is handed a load above the cores on every run. A judge that decides by the load reads INCONCLUSIVE; one that
  decides by `idle` does not. The stand-in is put back after the file.
- **Verdict.** `judgeLimit({ limit: 5, runs, fingerprint, loads, idle })`. FAIL fails the test. PASS passes.
- **INCONCLUSIVE.** A second call asks whether this machine can judge now: `judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0],
  fingerprint, loads, idle })` with the same `idle` readings and loads of 0, so it answers from the judge's own fingerprint
  checks and the cores, not the load. If it reads PASS and every run's `idle` is at least 1000, the machine is a fit
  reference Mac with a core to spare on every run, and INCONCLUSIVE fails the test (the judge read the load). Otherwise the
  test skips with a message that starts `INCONCLUSIVE`.

## Wrong program

`twins/decides-by-load/lines.json` (line form, `tests/acceptance/1832/README.md`) replaces the three `idle` lines of
`judgeLimit` in `scripts/benchmark.mjs` with a check that marks a run loaded when its `loads` start or end is at or above
`cpus().length`, and ignores `idle`. Under it the timed call reads INCONCLUSIVE on the pinned load, the fitness call (loads
of 0) reads PASS on a fit reference Mac, and the test fails at `expect(verdict.status).toBe('PASS')`. The twin's `find`
matches once in the export and the result passes `node --check`.

## Readings where the issue leaves a choice

- "A 1,000-item scene" is read as 1,000 items in one document, every one of them read by the check (the eight collection
  relations cover all 999 boxes, `inside all` builds the box around all of them).
- "Read in under 5 ms" is the check's own `timing.check_ms` per reading of the 64 relations, the reading's time as ADR 0008
  defines it, not the process's wall time, which includes loading and evaluating the document.
- The criterion is absolute (no "compared with the merge base"), so no merge-base reading is taken.
- "On the reference Mac" is the judge's own fingerprint check; off a fit reference Mac the test skips `INCONCLUSIVE`.

## Wall time

On a reference Mac with a warm `target/`: the release build's no-op check, then six `deep-show run` processes of 40
readings each, estimated at a few seconds each; well under 5 minutes. A cold release build of `deep-show` adds its own time;
the build is bounded at 15 minutes and the timed test at 10.
