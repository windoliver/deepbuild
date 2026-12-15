# Blind redraft for #4688: #854's replica cold start, second draft

Written blind at base `b732a1265` for one criterion of issue #854 (the efficiency bar for agent work), under #4688's
rule that a timing run is judged by the cores the machine left idle over it, not by the one-minute load. The
implementing agent doesn't edit these files (AGENTS.md, Proof).

The criterion, `#854.0393e70f`:

> A replica reaches its first settled frame in 300 ms from spawn; a planted replica that compiles its pipelines on the
> first frame fails, naming the pipelines

## What was read

AGENTS.md and GLOSSARY.md; the bodies of #854 and #4688; the design sections both link
(`node scripts/design-section.mjs --issue 854` and `--issue 4688`: the cost model, the frame clock, replica
`deep_drive`, "How we know version 0 works" and its budget rule on idle cores); `benchmarks/tasks/0109-replica-cold-start.json`,
`benchmarks/canvas.mjs` (`replica-cold-start`, `runs`, `release`, `judge`, `judgeEfficiency`), `benchmarks/canvas-judge.mjs`,
`scripts/benchmark.mjs` (`idleMark`, `idleSince`, `judgeLimit`, `references`), the `cold` reply and the
`compiles_on_first_frame` plant in `crates/deep-gpu-layer`, `scripts/loads-lint.mjs` and `scripts/wait-ratchet.mjs`
headers, "The line form" in `../../1832/README.md`, and `../../4609/` and `../../1015-redraft-4609/` for shape. Nothing
else under `tests/acceptance/854/` was opened.

## Surfaces

- `node benchmarks/canvas.mjs replica-cold-start [--planted compiles_on_first_frame]`: the perf-lane task the issue
  names. It builds a release `deep-gpu`, spawns it fresh on `benchmarks/canvas/figure.json` once to warm up and five
  times timed, and prints each run's time from spawn to its first settled frame, its pipelines (each with
  `on_first_frame`), its load at start and end, and `idle`, the cores left idle over the run in thousandths.
- `node benchmarks/canvas.mjs judge`, given `{"current": <report>}` on stdin: the verdict against the task's
  `first_settled_ms` target of 300 in `benchmarks/budgets.json`.

## Tests

| File | Test | Machine |
|---|---|---|
| `cold-start.test.ts` | five release runs reach their first settled frame within 300 ms, no pipeline compiled on the first frame; a PASS is taken only if every run left at least one core idle; INCONCLUSIVE skips, BLOCKED fails | reference Mac for PASS; elsewhere it skips as INCONCLUSIVE |
| `cold-start.test.ts` | the planted replica (`compiles_on_first_frame`) fails on any machine, its reason naming every pipeline the runs list as compiled on the first frame | any Mac with a GPU |
| `judge.test.ts` | the judge, on five runs from a reference Mac's fingerprint, passes 240–255 ms on idle cores at a load of 400, and fails 400 ms on idle cores, naming `first_settled_ms over 300` | any |
| `judge.test.ts` | the judge reads INCONCLUSIVE when one run left half a core idle at a load of 0.5, naming that run, and when one run's cores weren't read | any |

## Twins (`twins.json`, line form)

- `names-no-pipelines`: `benchmarks/canvas-judge.mjs` reports how many pipelines compiled on the first frame, not their
  names. The planted cold-start test fails at its naming assertion.
- `judges-by-load`: `scripts/benchmark.mjs`'s `judgeLimit` decides a run is loaded by its one-minute load against the
  cores, not by its idle cores. Both `judge.test.ts` tests fail at their status assertions (checked here by laying the
  lines by hand: INCONCLUSIVE at a load of 400 where PASS is expected, PASS with half a core idle where INCONCLUSIVE is
  expected).

## Run it

```sh
npm ci --ignore-scripts --no-audit --no-fund
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/854/redraft-4688-b --no-file-parallelism --disable-console-intercept
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/854/redraft-4688-b/tsconfig.json
```

`cold-start.test.ts` builds `deep-gpu` in release through `node scripts/throttle.mjs build` before its tests, and
needs `cargo build --locked` to resolve: in a checkout under `.claude/worktrees/` of the main checkout it doesn't (the
parent's `.cargo/config.toml` is merged in), so run it from a clone outside it. `lane.json` runs the folder alone.

## Not run here

`cold-start.test.ts` was not run while drafting: `cargo metadata --locked --offline` exits 101 in this worktree
("cannot update the lock file"), so the release build the tests need can't be made here. `judge.test.ts` passed on the
base (2 of 2) and failed on `judges-by-load` (2 of 2).
