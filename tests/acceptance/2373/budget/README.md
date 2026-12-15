# #2373 acceptance tests, part B: budgets

Blind acceptance test for windoliver/deepbuild#2373, AC6. Written at base `850a2d2bf1` from the issue, the design and
the base commit alone; no implementation of #2373 was seen. What was read: as `../pixel/README.md` says, plus
`tests/acceptance/195/jobs/ac8-budget.test.ts`, `benchmarks/budgets.json`, `benchmarks/tasks/` and
`scripts/budget-tasks.mjs` for how a budget criterion is written.

## Criteria to tests

| AC | ID | Test | Planted twin |
|---|---|---|---|
| AC6 | `#2373.eaad7c69` | `ac6-budget.test.ts`: `AC6 #2373.eaad7c69 budget tasks pixel-snap-1024 (the snap of a 1,024 px result, under 100 ms) and pixel-grid-readings (the two readings, under 5 ms a sheet over the merge base) name the criterion; one reading of each here with the load, and the verdict is the reference Mac's in the local preflight` | none: the verdict is the local preflight's |

## What the implementer supplies

Two budget tasks in `benchmarks/tasks/`, each naming `#2373.eaad7c69` in `criteria`:

- `pixel-snap-1024`: a command that times the drawing job's snap of a 1,024 × 1,024 result for a 64 × 64 ask and
  prints its reading on its last line; held to 100 ms.
- `pixel-grid-readings`: a command that times `pixel.grid` with `pixel.upscaled` and `pixel.mixed_size` on one sheet
  and prints its reading on its last line; compared with the merge base, held to 5 ms a sheet over it.

The test finds both, runs each command once from the checkout, prints the readings with the load average, and fails
INCONCLUSIVE: the verdict is the reference Mac's in the local preflight against the merge base, never this reading.

## Run it

```
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2373/budget --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```
