# Blind redraft of #331's AC8 budgets, with each run's loads and idle cores

AC8 `#331.18b679cd`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: `deep env up`
adds under 1 s beyond the repo's own start; teardown finishes in under 5 s"

This folder was written by a blind job that saw the issue, the design and the base `3e4f8684f`, and no other test of
#331. It exists because every `judgeLimit` call in a timing suite must give `loads` and `idle`
(`scripts/loads-lint.mjs`). The implementer doesn't edit these files; a dispute goes to a blind redraft (design:
Dogfooding).

## What was read

- Issue #331: body (scope, fields, eleven criteria, proof, depends on). It has no comments.
- `docs/technical-design.md`: "First-party extensions that ship on by default" (env-local's row), "Every task carries its
  own budgets", "The reference Macs", the line on `deep env up` in the deep CLI row and `env.up(spec, lease, checkout)`.
  `node scripts/design-section.mjs --issue 331` refused: #331 is closed.
- At the base, for the surfaces: `packages/hub/src/env.ts` (`deep env up|down [--root <folder>] [--json]`),
  `packages/env-local/src/stack.ts` and its README (`environment:` in `.deepbuild/done.yaml`: `up`, `ports`,
  `ready: { http, within }`; `upStack`, `downStack`), `packages/hub/src/hub-runtime.ts`, `benchmarks/env.mjs` with
  `benchmarks/tasks/0045-env-up.json` and `0046-env-down.json`, `scripts/budget-tasks.mjs`.
- For the judge and readings: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`,
  `validateBudgets`), `scripts/throttle.mjs`, `scripts/loads-lint.mjs`.
- For conventions only: `tests/acceptance/1832/README.md` (line-form twins), `tests/acceptance/1106/helpers.ts` and
  `tests/acceptance/1425-redraft-1830-4375/` (a hub under `--root`, a budgets suite's shape). Nothing is imported from
  another suite.

## Tests

| Test (`budgets.test.ts`) | Criterion |
|---|---|
| `AC8 #331.18b679cd: on a reference Mac, deep env up adds under 1 s beyond the repo's own start and deep env down finishes in under 5 s, each judged on five runs after a warm-up` | AC8 |
| `AC8 #331.18b679cd: the perf lane compares deep env up and deep env down with the merge base as the tasks env-up and env-down, valid against the merge base's budgets, and each runs` | AC8 |

## How the runs are taken

- A temp folder holds a temp HOME, a dev hub (`deep hub run --root <folder>/hub`, from `packages/cli/dist/main.js`)
  and a folder whose `.deepbuild/done.yaml` names its stack: `up` runs a small Node server, `exec <node> server.mjs`,
  on the leased port `web`, ready when `GET http://127.0.0.1:${web}/health` answers 200.
- One round: `deep env up --root <hub> --json` timed from spawn to exit; `deep env down --root <hub> --json` timed the
  same way; then the repo's own start: the same `up` command by `/bin/sh -c` with `web` set to the port just released,
  timed from spawn until the server says it listens and `GET /health` answers 200, then stopped by its PID.
- One warm-up round, then five. A run of "up adds" is up's time less the own start's, floored at 0. A teardown run is
  down's time.
- Each run's readings: `os.loadavg()[0]` at its start and end (`loads`) and `idleSince(idleMark())` over it (`idle`).
  For "up adds", whose run spans up and the own start, the load is up's start and the own start's end, and the idle
  reading is the lower of the two. Every `judgeLimit` call gets five of each with this machine's `fingerprint()`.
- Verdict: any FAIL fails, printing both readings' runs, loads, idle cores and verdicts. A surface that doesn't answer
  (no hub ready line, up not ready, down not clean, the own start not answering) fails `BLOCKED: …`. Otherwise, any
  INCONCLUSIVE, which is every run off the reference Macs, skips with `INCONCLUSIVE …` and the readings. A skip is never
  a pass.
- "Compared with the merge base" is the perf lane's: the second test checks `benchmarks/budgets.json` validates against
  its copy at `git merge-base HEAD origin/main`, holds `env-up` and `env-down`, and that each task's command runs and
  reports a number (`addedMs`, `downMs`).

## How to run

After `npm ci` and the workspace build (`packages/cli/dist/main.js` must exist), alone, on a reference Mac:

```sh
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/331-redraft-loads-b --no-file-parallelism
```

## Twins

`twins.json` names both under `#331.18b679cd`. Each is kept as lines in `packages/env-local/src/stack.ts`, which the hub
runs for `deep env up` and `down`.

| Twin | Wrong program | Must fail |
|---|---|---|
| `spin-before-start` | `upStack` spins 3 s before it starts the stack, so up adds over 3 s | the first test (FAIL on "up adds") |
| `spin-before-teardown` | `downStack` spins 8 s before it signals the stack, so teardown takes over 8 s | the first test (FAIL on "deep env down") |

Off a reference Mac both twins read INCONCLUSIVE, as the right program does.
