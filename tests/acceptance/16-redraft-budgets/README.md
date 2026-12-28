# #16.6034dec3: the hub's budgets against the merge base

Blind redraft for the criterion of issue #16 that begins "Budgets, on the reference Mac in the local preflight, compared with the merge base": cold start under 500 ms, a socket round trip under 2 ms at p95, and idle CPU under 0.5% of one core with resident memory under 150 MB with 30 days of history.

Written from the issue's text, docs/technical-design.md (Numbers version 0 has to hold, Hook protocol, Wrong programs, Dogfooding), AGENTS.md, and base 04d7f947 code read only for how to drive the surfaces: `deep hub run` (packages/cli), the hub socket `~/.deepbuild/hub.sock`, the record's public entry (packages/record), and the judges in scripts/benchmark.mjs (`judgeMachine`, `judgeLimit`, `compare`, `idleMark`, `idleSince`). Other suites' lane.json files were read for that file's format only.

`budgets.test.ts` builds the merge base with origin/main beside the checkout (`git archive`, `npm ci`, `npm run build --workspaces`). On each side it starts `deep hub run` on a fresh home, one warm-up and then 20 rounds with the sides alternated: the time from the spawn to the first hook reply, and the p95 of 1,000 hook round trips, each timed from writing the request to its reply. Five more starts of the checkout give the five runs `judgeLimit` judges. Then it seeds 30 days of history (20 sessions a day, 150 tool calls each, 90,000 events) through each side's record, and on each side runs one warm-up and five alternated idle runs: a 60 s settle, then the hub's process tree's CPU time and resident memory over four 7.5 s windows. Each limit is judged by `judgeLimit` on the five runs. Each comparison with the merge base uses `compare` with a 50% margin on the p50 of 20 samples a side. Off a reference Mac, or wherever `judgeLimit` can't decide, a test is skipped with an `INCONCLUSIVE` or `BLOCKED` note, never passed.

The planted twin `twins/slow-heavy-hub` (twins.json) lays wrong lines over `packages/hub/src/local-socket.ts`. Its hub waits 600 ms before it listens, spins 3 ms on each request it reads, spins 5 ms every 100 ms while idle and holds 200 MiB. Each of the four tests fails on it.

Run it alone on a reference Mac, on mains power, under the timed grant, after the checkout is built (`npm run build`), from the repository root:

    npx vitest run --no-file-parallelism --testTimeout=14400000 tests/acceptance/16-redraft-budgets/budgets.test.ts

It takes about 30 to 40 minutes, most of it the merge base's build and the idle runs.
