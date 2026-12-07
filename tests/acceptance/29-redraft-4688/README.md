# Acceptance tests for #29: a timing check that fails under load is decided by its runs alone (redraft for #4688)

Written blind at the base `2c6e26588` for one criterion of issue #29, `#29.d5d1744c`, as #4609 leaves its rule: a run
is under load when the machine left under one core's worth idle over it (`idle` under 1000, in thousandths of a core),
whatever the one-minute load reads; the record keeps each run's `idle` and its load; a failed run whose `idle` can't be
read counts as one with no load reading did.

## What I read

- issue #29's body and issue #4609's body, as saved for this job
- `node scripts/design-section.mjs --issue 29`, and in `docs/technical-design.md` the timing rule under "How runs
  become one of five verdicts" ("rerun alone once; the loaded run is kept with its idle cores and load, and counts
  neither way"), "How we know version 0 works" and "Dogfooding"
- `AGENTS.md`
- `packages/gate/src/index.ts` (the entry exports `runTiming`) and `packages/gate/src/exec.ts` (`runTiming`,
  `setAsideUnderLoad`, `idleReading`)
- `tests/acceptance/4609/README.md`, `tests/acceptance/4609/gate.test.ts` and its `tsconfig.json` (the surface #4609
  added), and `tests/acceptance/1832/README.md` (the line form of a twin)

## Surface under test

`runTiming(check, machine)` from `@deepbuild/gate`'s entry (`packages/gate/src/index.ts`). `check.run()` is scripted
to pass or fail with its own output; `machine` is the boundary the gate reads the kernel through, scripted per run:
`idle()` (thousandths of a core, or `null` when it can't be read), `load()` and `cores` (18). No hub, no binaries.

## Run

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/29-redraft-4688/
node node_modules/typescript/bin/tsc -p tests/acceptance/29-redraft-4688/tsconfig.json
```

The repo's `vitest.config.ts` and the gate entry load the built workspace (`@deepbuild/config-eval`'s `dist`,
`packages/evidence/dist/patterns.json`), so run `npm run build --workspaces` first in a checkout that has none.

## Tests

| Test (`timing.test.ts`) | Criterion | Expected |
|---|---|---|
| `#29.d5d1744c` fails with 0.4 cores idle beside a load of 0.5, then passes alone | `#29.d5d1744c` | PASS, two runs `uncounted`, `passed`; the first `under_load` with `idle` 400 and load 0.5; both outputs kept |
| `#29.d5d1744c` fails under load, then fails alone, starts two more, all fail | `#29.d5d1744c` | FAIL, four runs `uncounted`, `failed` ×3; idle and load kept per run (1500 idle beside load 200 counts); every output kept |
| `#29.d5d1744c` fails under load, fails alone twice, then passes | `#29.d5d1744c` | INCONCLUSIVE, four runs `uncounted`, `failed`, `failed`, `passed`; every output kept |
| `#29.d5d1744c` a failed run whose idle can't be read, beside load 200 | `#29.d5d1744c` | counted `failed`, not under load, `idle` `null`; the pass after it ends INCONCLUSIVE |

The scripted check throws when the runner starts more runs than the case allows, so a runner past the bound fails.

## Twin

| Twin | Edit | What it breaks | Result |
|---|---|---|---|
| `decides-by-load` | `packages/gate/src/exec.ts`, in `runTiming`: the set-aside reads `load > machine.cores` instead of the run's `idle` | a run with 0.4 cores idle at load 0.5 counts as failed; a run with 1.5 cores idle at load 200 is set aside; an unreadable `idle` at load 200 is set aside | all four tests fail at an assertion (e.g. `expected 'INCONCLUSIVE' to be 'PASS'`); the twin compiles |

## Readings where the criterion leaves a choice

1. "Passes alone" and "fails alone" are runs whose `idle` is 1000 or more; the runner itself has no notion of "alone".
2. "Up to two more runs" is read with #28's three counted runs: the loaded run counts neither way, so a check failing
   under load and then alone runs at most four times.
3. "The machine's load" is the `load` the record keeps on the loaded run.

## Not proven here

- That a rerun is actually alone on the machine (the scheduling side), and the hub's record of these runs: this suite
  holds `runTiming`'s decision and its run records only.
- Readings taken from the real kernel counters (`idleReading`); #4609's own suite covers them.
