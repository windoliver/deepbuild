# Acceptance tests for #331, criterion `#331.18b679cd`

Criterion: "Budgets, on the reference Mac in the local preflight, compared with the merge base: `deep env up` adds
under 1 s beyond the repo's own start; teardown finishes in under 5 s".

Drafted blind from issue #331, the design sections it links (Before each command, First-party extensions that ship on
by default, How it installs, Numbers version 0 has to hold, Dogfooding), `AGENTS.md` and the base commit `1196b1197`.
At the base I read `packages/hub/src/env.ts`, `packages/hub/src/stacks.ts`, `benchmarks/env.mjs`, the perf lane's
`scripts/benchmark.mjs` (`fingerprint`, `judgeLimit`, `idleMark`, `idleSince`, `validateBudgets`) and
`scripts/budget-tasks.mjs`, and `tests/acceptance/66` and `3569` for how a budget test is written here.

## The tests, in `budgets.test.ts`

- **The perf lane holds a deep env up task and a deep env down task naming #331, valid against the merge base's
  budgets, and each runs.** "Compared with the merge base" is the perf lane's job: `benchmarks/budgets.json` must
  hold a task for each side whose reason names #331, the manifest must pass `validateBudgets` against the merge
  base's, and each task's command must exit 0 and print its report as a JSON line.
- **On a reference Mac, deep env up adds under 1 s beyond the repo's own start and deep env down finishes in under
  5 s, five runs each after a warm-up.** A dev hub (`deep hub run --root`) with HOME in a temporary folder, and a
  folder whose `.deepbuild/done.yaml` names a small Node server with a `/health` route as its stack on a leased port
  `web`. One untimed warm-up round, then five rounds: `deep env up --json` timed until it returns `ready`, `deep env
  down --json` timed, then the repo's own start, the same server started bare on the same port and timed until its
  health route answers 200. Each round's added time is its `up` less its own start. Both limits are judged by the
  perf lane's `judgeLimit` with the machine's `fingerprint` and each run's idle cores, the design's rule: PASS when
  all five are within the limit, FAIL when all five are over it by more than the margin, otherwise INCONCLUSIVE. Off
  the four reference Macs, off mains power, in Low Power Mode, thermally limited or loaded, the result is a reading
  and the test is skipped as INCONCLUSIVE with every reading, never passed.

## Wrong programs (`twins.json`)

- `slow-up`: the hub waits 1.5 s before it starts a stack, so every `deep env up` adds over 1 s.
- `slow-down`: the hub waits 6 s before it takes a stack down, so every teardown takes over 5 s.

Each fails the timed test on a reference Mac; elsewhere it reads INCONCLUSIVE, as the criterion's own run does.

## Running

```sh
npm ci
npm run build --workspaces
npx vitest run tests/acceptance/331-redraft-ac8-b/
```

It runs alone (`lane.json`): it times processes.
