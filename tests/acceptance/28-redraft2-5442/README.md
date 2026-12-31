# #28.2ab958de, second blind redraft (#5442)

Criterion: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a verdict from 1,000 runs is computed in under 10 ms".

Written from the issue, the design and the base commit `36c98fb99d` alone.

| Test | What it checks | Twin it fails on |
| --- | --- | --- |
| `verdict-budget.test.ts` › a verdict from 1,000 runs … passes the 10 ms limit on a reference Mac | A claim of 20 checks and 1,000 runs, two checks flaky, has verdict INCONCLUSIVE; after warm-up, five timed `verdict()` calls, each with the cores left idle read, are judged by `judgeLimit` with limit 10 ms on this machine's `fingerprint()`, and the result must be PASS. Off a reference Mac, or under load, it reads INCONCLUSIVE and the test fails: nothing unrun passes. | `slow-verdict`: `verdict()` spins 12 ms before it starts, so all five readings are over 10 ms and the limit is FAIL |
| `merge-base.test.ts` › the preflight times the 1,000-run verdict and fails a p50 more than 50% over the merge base | The preflight's budget manifest (`benchmarks/budgets.json` with `benchmarks/tasks/`, read by `budgetsText`) holds `verdict-1000-runs`, whose command runs the 1,000-run verdict workload; `compare` with the merge base's reading refuses a p50 of 160 ms over a base of 100 ms and passes 140 ms. | `wide-margin`: the task's margin is 1, not 0.5, so a 60% regression passes |

`twins.json` maps `#28.2ab958de` to both twins; each is a `lines.json` the proof run lays over the base.

## How it runs

The folder runs alone (`lane.json`); `verdict-budget.test.ts` is timed and counts only on a reference Mac in the local preflight.

```sh
node scripts/throttle.mjs test --wait 30 -- npx vitest run tests/acceptance/28-redraft2-5442
npx tsc -p tests/acceptance/28-redraft2-5442
```
