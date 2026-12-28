# #331 budgets for `deep env up` and teardown (blind redraft, criterion `#331.18b679cd`)

> Budgets, on the reference Mac in the local preflight, compared with the merge base: `deep env up` adds under 1 s
> beyond the repo's own start; teardown finishes in under 5 s

## What the test checks

`budgets.test.ts`, one test. It starts a dev hub (`deep hub run --root`) with HOME in a temp folder under `/tmp/d331a8-*`,
and a folder whose `.deepbuild/done.yaml` names a small Node server as its stack, ready when `GET /health` answers 200.
Six rounds, the first a warm-up that isn't counted. Each round:

- `deep env up --root <hub> --json` in that folder, timed from spawn to exit; it must say `ready` and name the leased port;
- `deep env down --root <hub> --json`, timed the same way; it must exit 0, and the health route must no longer answer;
- the repo's own start of the same stack: the same server spawned bare on that port, timed until its health route
  answers 200, then stopped.

Up's cost is the `deep env up` time less the bare start of the same round. Each limit, 1,000 ms for up's cost and
5,000 ms for teardown, is judged over the five counted rounds by the perf lane's own `judgeLimit`
(`scripts/benchmark.mjs`), with the machine's `fingerprint`, each round's load and idle cores. It is PASS only on one of
the design's reference Macs on mains power, Low Power Mode off, thermal state nominal and unloaded, with all five
within the limit; FAIL when all five are over it by more than the margin; anything else is INCONCLUSIVE, which fails
the test and never passes it.

The comparison with the merge base is the perf lane's: its `env-up` and `env-down` tasks run beside the merge base in
the budget window. This suite holds the issue's absolute limits.

## Wrong programs

`twins.json` names two twins of `packages/env-local/src/stack.ts`, each in line form:

- `up-waits-before-health`: the health poll waits 3 s before each `GET`, so `deep env up` adds about 3 s;
- `down-waits-before-signal`: teardown waits 8 s before it signals the stack, so `deep env down` takes over 5 s.

## How to run

From the repo root, after `npm ci` and `npm run build --workspaces`, on a reference Mac, alone (`lane.json`):

```
npx vitest run tests/acceptance/331-redraft-ac8-a/
```
