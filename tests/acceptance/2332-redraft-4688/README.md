# Acceptance tests for #2332: the hub left idle reads no more resident memory than on main (redraft for #4688)

Written blind at the base `af1cb047c` for one criterion of issue #2332, `#2332.c3784d34`: "`benchmarks/hub.mjs idle`
reads no more resident memory than on main", judged as #4609 leaves the rule: a run counts only when the cores the
machine left idle over it were read and are one core's worth or more; the one-minute load is kept beside it and decides
nothing.

## What I read

- issue #2332's body, issue #4609's body and the criterion text, as saved for this job
- `docs/technical-design.md` ("How we know version 0 works", Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), `AGENTS.md`, `GLOSSARY.md`
- `benchmarks/hub.mjs` (the `idle` mode and the JSON line it prints, with `rssBytes`), `benchmarks/process-reader.mjs`
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`)
- `tests/acceptance/1832/README.md` (the line form of a twin), and the conventions of `1015-redraft-4609`,
  `29-redraft-4688`, `2888` and `3465` (tsconfig, `twins.json`, `lane.json`, BLOCKED and INCONCLUSIVE handling)

## Surface under test

`node benchmarks/hub.mjs idle`, run as a child process from this checkout and from a built checkout of main. Each run
starts `deep hub run` (`packages/cli/dist/main.js`) on a fresh temp home, waits, and prints one JSON line whose
`rssBytes` is the hub's resident memory read by `ps` after 20 s idle. The test reads that field and nothing else of the
line. The verdict is `judgeLimit` from `scripts/benchmark.mjs`, imported, never copied.

## Run

```sh
npm run build --workspaces
DEEP_2332_MAIN=<a built checkout of main> NO_COLOR=1 npx vitest run tests/acceptance/2332-redraft-4688
npx tsc -p tests/acceptance/2332-redraft-4688 --noEmit
```

Main's reading comes from `DEEP_2332_MAIN`, a checkout of main with `npm run build --workspaces` done in it (it must
hold `benchmarks/hub.mjs` and `packages/cli/dist/main.js`). Unset, naming this checkout itself, or not built, the test
fails with `BLOCKED: ...`; it never passes without main. The hub is Node; no Rust binary is built or timed here.

Wall time on a reference Mac: twelve idle runs (one warm-up a side, five rounds a side) of about 37 s each, about
8 minutes; the test's own deadline is 15 minutes. Off a reference Mac's hardware it skips before any run.

## Test

| Test (`idle-memory.test.ts`) | Criterion | Expected |
|---|---|---|
| `#2332.c3784d34` benchmarks/hub.mjs idle's rssBytes over five runs alternated with main's checkout, after a warm-up, is within main's reading by judgeLimit with each run's idle cores, on a reference Mac | `#2332.c3784d34` | `judgeLimit` reads PASS: each of the change's five `rssBytes` is at or under main's highest of its five |

How it is judged:

- One warm-up run on each side, then five rounds that alternate which side runs first (main first in odd rounds).
- Each of the change's five runs is one whole `node benchmarks/hub.mjs idle` (about 37 s, far over the 100 ms the
  idle counters need): `idleMark()` before it, `idleSince(mark)` after it, and the one-minute load at its start and end.
- `judgeLimit({ limit, runs, fingerprint, loads, idle })` with `limit` main's highest reading, `runs` the change's five,
  `fingerprint()` read after the runs.
- The load is pinned: at the top of the test file, before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced
  (through `node:os`'s CommonJS module object, then `syncBuiltinESMExports()`) to read three times this machine's core
  count plus one, so every `loads` reading given to the judge is above the cores. `os.cpus()` stays real, so `idle` is
  the kernel's own reading. A judge that decides by the load reads INCONCLUSIVE; the judge on main ignores it.
- Verdicts: FAIL fails; BLOCKED fails as `BLOCKED`; PASS passes. INCONCLUSIVE is a failure when the fingerprint is a
  fit reference Mac (one of `references` by model, chip and memory, on mains power, Low Power Mode off, thermal state
  nominal, a macOS build read) and every run left 1000 thousandths of a core or more idle; otherwise it skips with a
  message starting `INCONCLUSIVE`.

## Twin

| Twin | Edit | Result |
|---|---|---|
| `decides-by-load` | `scripts/benchmark.mjs`, in `judgeLimit`: the three lines that read `idle` are replaced by two that call a run loaded when its `loads` start or end is at or above `cpus().length` (and the load unread when `loads` is missing), ignoring `idle` | with the load pinned above the cores, the judge reads INCONCLUSIVE on a fit reference Mac with every run's idle at or above one core, and the test fails at `expect(verdict.status ...).toBe('PASS')` |

The `find` lines match once in the base's file, and the edited file passes `node --check`.

## Readings where the criterion leaves a choice

1. "Resident memory" is `benchmarks/hub.mjs idle`'s `rssBytes`, the field it names for it.
2. "Than on main" is main's own `benchmarks/hub.mjs idle` from main's built checkout, read in the same rounds,
   alternated. Main's reading is the highest of its five: an unchanged hub reads within it, and a hub whose five all
   sit over it by more than the judge's margin reads FAIL. A mixed reading on a fit machine is not "no more than
   main" proven, and fails as INCONCLUSIVE on a fit Mac does.
3. A memory limit is judged by `judgeLimit` as a time is (five readings after a warm-up, with `loads` and `idle`).
4. The test skips before running anything off the reference Macs' hardware, since `judgeLimit` reads every result
   there INCONCLUSIVE; the power, Low Power Mode and thermal checks are left to the judge after the runs.

## Not proven here

- Nothing was run: this job only reads and writes files. `tsc` was not run (the export has no `node_modules`); the
  twin's edited file was checked with `node --check`.
- The twin fails the test only on a fit reference Mac with every run's idle at one core or more; elsewhere both the
  real judge and the twin read INCONCLUSIVE and the test skips.
