# #556.eb50d272: the play interface's budgets, redrafted under the timing rule of #4609

Criterion: Budgets, on the reference Mac in the local preflight, compared with the merge base: the clean fixture's 80
runs of 4,000 steps and their replays finish in under 5 minutes in two replicas, rules.legal over them adds under 1
minute, grid.reach over 200 recorded floors takes under 1 s, and a piece with no play interface gains no work per frame.

## What was read

Issue #556's body, issue #4609's body, and in the base tree (main `98d8c9d0e`): `docs/technical-design.md` (How we know
version 0 works, Dogfooding, the reference Macs), `AGENTS.md`, `scripts/benchmark.mjs` (`idleMark`, `idleSince`,
`fingerprint`, `judgeLimit`), the playtest plug-in's public entry `packages/checks/playtest/index.ts` and its kit
fixture data `packages/checks/playtest/fixtures/reach.json` and `crawler.wasm`, `benchmarks/playtest.mjs` and
`benchmarks/tasks/0161-playtest-crawler.json` for how the budget window drives the same work, and other suites
(`tests/acceptance/184-redraft2-3442-over`, `3263`, `1015-redraft-4644a`, `1832/README.md`) for conventions.

## Build and run (Node 24)

```
npm ci
cargo build --locked --release -p deep-replica --bin deep-drive
cargo build --locked --release -p deep-logic --bin deep-logic
npx vitest run tests/acceptance/556-redraft-4688/
```

The binaries are read from `$CARGO_TARGET_DIR/release` (or `target/release`); a missing one fails the test `BLOCKED`.
The suite runs alone (`lane.json`); the first test takes a warm-up and five readings of up to about six minutes each.

## The tests (`budget.test.ts`)

1. `#556.eb50d272 the clean crawler's 80 runs ...`:
   - First, on any machine: the crawler played by a release `deep-drive` with no play interface and no bot for 600
     steps spends, at every step, exactly the fuel `deep-logic`'s own bake of it spends (no work per frame added).
   - Then the plug-in's `playtest` check (registered through `index.ts`'s `deep.registerCheck`) runs #555's playtest
     of the clean crawler from `reach.json` (4 bots × 20 runs, `span: {steps: 4000}`, `piece_seed: run`) on a pool of
     exactly two replicas. The suite counts the plays itself: 80 bot runs of 4,000 steps and at least 80 replays from a
     track, and no `playtest.replay` failure. Then `rules.legal` (`{playtest: crawler, seed: 556}`, its default samples)
     over the same input. Each check's wall time is one run; a warm-up, then five runs.
   - Judged: the playtest against 300 s and rules.legal against 60 s.
2. `#556.eb50d272 grid.reach over 200 recorded floors ...`: grid.reach (`goals [exit]`, `every [open]`, `depths [1]`)
   over 200 descender runs of 2 steps, one floor a run. The first pass plays the runs on two replicas and the suite
   keeps every reply; the timed passes give grid.reach those recorded replies, so a run times grid.reach over the 200
   recorded floors and not the plays. Each pass must pass with 200 floors and coverage `{1: 200}`. One run repeats the
   check enough times to last about half a second (at least 3) and divides, so each run lasts well over 100 ms.
   Judged against 1 s.

## The timing rule

Each reading is five runs after a warm-up, given to `judgeLimit` with `idle` from `idleMark()`/`idleSince()` over each
run and `loads` (`{start, end}` of the one-minute load) read at each run's start and end. `helpers.ts` replaces
`os.loadavg` with a stand-in reading the core count plus 8 and calls `syncBuiltinESMExports()` before the judge is
imported, so every `loads` reading is above the cores; `os.cpus()` stays real, so `idle` is real.

- PASS passes; FAIL or BLOCKED fails.
- Fit reference Mac (a probe of `judgeLimit` with zero runs, zero loads and every core idle reads PASS on this
  fingerprint) and every run's `idle` >= 1000: INCONCLUSIVE fails the test (the judge read the load).
- Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`.

## Twin

`twins/judges-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs` so it reads a run as loaded when its
`loads` start or end is at or above `cpus().length`, and ignores `idle`. With the pinned load, both tests then read
INCONCLUSIVE on a fit reference Mac with idle cores, and fail at the `expect(...).toBe('PASS')` in `settle`.

## Readings where the issue leaves a choice

- "Compared with the merge base": the limits are absolute (300 s, 60 s, 1 s, 0 steps of added work). The merge base has
  no grid.reach and no `piece_seed: run`, so these tests fail there; the budget window's comparison with the merge base
  is the perf lane's, not this suite's.
- "Replays": the plug-in's own replays, counted by the suite as plays carrying a track.
- "rules.legal adds under 1 minute": the rules.legal check's own wall time over the same 80 runs, with its default
  samples (50) and unlisted entries (8), and seed 556.
- "No work per frame": per logic step, the replica's metered fuel against `deep-logic`'s bake, over 600 steps.
- grid.reach's time is the suite's own clock over the check given recorded replies (each JSON-parsed afresh per call),
  not the check's reported `search_ms`.
