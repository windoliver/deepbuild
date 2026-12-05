# #3263's budget criterion, redrafted blind for #4609

Criterion `#3263.530bc8ce`: "Budgets, drafted, on the reference Mac in the local preflight: one need adds one search a
floor, so 200 floors of 32 × 32 with four needs stay under a second".

## What was read

Issue #3263's body, issue #4609's body, the criterion text. In the export of `main` at 8bb1ff2e8: `AGENTS.md`,
`docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md` (12a), `scripts/benchmark.mjs`
(`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`: imported, never copied), `packages/checks/playtest/` (`reach.ts`,
`index.ts`, `types.ts`, `iface.ts`, `bots.ts`), the conventions of `tests/acceptance/556-redraft-ac5`,
`tests/acceptance/4291-redraft-4609`, `tests/acceptance/262-redraft-1830`, `tests/acceptance/3551/helpers.mjs` (load
pinning) and `tests/acceptance/1832/README.md` (The line form). No suite of #3263 was read.

## Run

`npx vitest run tests/acceptance/3263-redraft-4688/` (alone, as `lane.json` says). Type check:
`npx tsc -p tests/acceptance/3263-redraft-4688/tsconfig.json`. Nothing here builds a binary: the measured code is the
playtest plug-in's TypeScript `grid.reach` (`runReach` in `packages/checks/playtest/reach.ts`), run in the test process.

## What the test does (`budget.test.ts`)

1. 200 recorded floors of 32 × 32 (`floors.ts`), one a run, each from its run's seed: five rooms split by four walls,
   each wall with one locked door, the key to each door in the room before it, the exit in the last room, and a third
   of each room's other cells blocked at random. Four needs: `{goal: exit, through: [key i's cell]}` for each key.
2. `grid.reach` over them with a counting runner (the plug-in's own, whose `closes` is counted): it passes, every exit
   reached, no `grid.skipped`, and the cells of a need are closed 800 times, once a need a floor, each for one more
   search.
3. The same floors with the wall cell `[6, 15]` beside the first door opened: 200 `grid.skipped`, each by a route that
   crosses that cell. So the timed work judges the needs.
4. Timed: two warm-up calls, then five runs. A run is `n` calls of `grid.reach` over the 200 floors, `n` sized from the
   second warm-up so that a run lasts about 500 ms (at most 200 calls), and its reading is the run's wall time over `n`,
   in seconds a call. Each run has `idleMark()` before it and `idleSince(mark)` after it, and the one-minute load read
   at its start and end.
5. `judgeLimit({ limit: 1, runs, fingerprint, loads, idle })`. FAIL fails. PASS passes. INCONCLUSIVE fails at its
   assertion when this is a fit reference Mac (a second `judgeLimit` call on five zero runs, with loads of 0 and the
   same `idle`, reads PASS), every run's `idle` is 1000 or more, and the runs don't straddle the limit; otherwise it
   skips with a message starting `INCONCLUSIVE`.

## Expected values

- Locked floors: outcome `passed`, 200 runs, 200 floors, all reached, 0 `grid.skipped`, 800 closings (200 × 4).
- Opened floors: outcome `failed`, 200 `grid.skipped`, 200 of them through `[6, 15]`.
- Budget: each of the five readings at or under 1 s a call, verdict PASS on a fit reference Mac.

## Readings where the issue leaves a choice

- "Recorded floors": the floors come from a stand-in for `deep.canvas.play` that answers each run's recorded grid as
  `changes` at step 0, as a replica records it. The budget is on the search, and the replica's play is outside it. This
  is a stand-in at the play boundary, not a real replica.
- "Stay under a second": the reading is the whole `runReach` call's wall time over the 200 floors (searches, floor
  hashes and the answers' lookups), not only its self-reported `search_ms`, which is printed beside it.
- "One need adds one search a floor" is read as each need closing its cells once a floor for one more search, counted
  through the runner's `closes`, which the search runs right after.
- No merge-base comparison: the criterion names none.

## Load pinning and the wrong program

The test process sets `os.loadavg` to answer the core count plus 8 and calls `syncBuiltinESMExports()` before it
imports `scripts/benchmark.mjs`; `os.cpus()` stays real, so `idleSince` reads the real cores. The `loads` given to
`judgeLimit` are those planted readings. A judge that decides by `idle` is untouched; one that decides by the load
reads every run loaded.

Twin `decides-by-load` (`twins/decides-by-load/lines.json`, mapped in `twins.json`): `judgeLimit` checks `loads`
instead of `idle`, calling a run loaded when its load at start or end is at or above `cpus().length`, and ignores
`idle`. Under it, on a fit reference Mac with a core idle, the verdict is INCONCLUSIVE and the test fails at its
`expect(verdict.status).toBe('PASS')`.

## Wall time

About 10 to 20 s on a reference Mac: two untimed checks, two warm-up calls, five runs of about 0.5 s and the
fingerprint's reads.
