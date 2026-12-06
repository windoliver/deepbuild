# Blind redraft of #331 AC8's timing tests: judgeLimit gets each run's loads and idle

Written blind at base `3e4f8684f` for one criterion of issue #331 ("deep env up: the repo's own stack started through
the supervisor on leased ports, ready only after its health check, and torn down by run token"). The implementing agent
doesn't edit these files (AGENTS.md, Proof). The first draft's timing test calls `judgeLimit` with no `loads` and no
`idle`, so `node scripts/loads-lint.mjs` fails it on main and its verdict reads INCONCLUSIVE on every machine. Every
`judgeLimit` call here gives both.

## The criterion, verbatim

- **AC8** `#331.18b679cd`: Budgets, on the reference Mac in the local preflight, compared with the merge base: `deep env up` adds under 1 s beyond the repo's own start; teardown finishes in under 5 s

## What was read

- Issue #331's body and comments (`gh issue view 331`). `node scripts/design-section.mjs --issue 331` refuses, #331
  being closed, so the sections the issue links were read in `docs/technical-design.md`: "Lease", "Before each
  command", the env-local row of "First-party extensions that ship on by default", and every other line of the
  design naming `deep env up` (found by search; "How it installs" itself was not read through).
- The code at the base, for the surfaces: `packages/hub/src/env.ts` (`deep env up | down [--root] [--json]`),
  `packages/hub/src/workspace-actions.ts` (`envUp`, `envDown`), `packages/hub/src/server.ts` (the hub's ready line),
  `packages/env-local/src/stack.ts` and its README (the `environment:` block of `.deepbuild/done.yaml`, `upStack`,
  `downStack`, the health poll).
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince` and its 100 ms floor, `fingerprint`),
  `scripts/throttle.mjs`'s header, `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`'s header,
  `scripts/twins-lint.mjs`'s and `scripts/alone-lint.mjs`'s headers.
- For shape only: `tests/acceptance/1832/README.md` (the line form of a twin), `tests/acceptance/1106/helpers.ts` and
  `tests/acceptance/2399/helpers.ts` (how a suite starts a dev hub and runs `deep env up --root`), and
  `tests/acceptance/1015-redraft-4609/` (a timing redraft's lane, twins and judging). No file under
  `tests/acceptance/331*` was read, nor any git history or pull request. Nothing is imported from another suite.

## What the test does

`env-budgets.test.mjs` makes a git repo in a temp folder whose `.deepbuild/done.yaml` starts `fixtures/app.mjs`
(copied into the repo as `app.mjs`, an HTTP server on `$web` answering `GET /health` 200) with one leased port `web`,
adds a worktree, and starts a real hub with `deep hub run --root <temp>` under a temp HOME. After one warm-up cycle it
takes five runs, each:

1. the repo's own start: `/bin/sh -c` the same `up` command in the worktree on a free port, timed from the spawn
   until the app says it listens and `GET /health` answers 200;
2. `deep env up --root <hub> --json` in the worktree, timed from the CLI's spawn to its exit, which must be 0 with
   status `ready` and a port whose `/health` answers 200;
3. `deep env down --root <hub> --json`, timed from the CLI's spawn to its exit, which must be 0 (nothing left).

The first run of each pair spans steps 1 and 2: its value is `deep env up`'s time less the repo's own start, judged
against 1000 ms. Step 3 is the teardown run, judged against 5000 ms. Each run's `loads` is `os.loadavg()[0]` at its
start and end, and its `idle` is `idleSince(idleMark())` over it, as `scripts/loads-lint.mjs` asks. `judgeLimit`
decides: PASS passes, FAIL and BLOCKED fail, INCONCLUSIVE (off the reference Macs, on battery, Low Power Mode, not
nominal, a loaded run or a run under 100 ms whose idle cores can't be read) skips, naming why. It never reads PASS off a
reference Mac.

## Tests

- `AC8 #331.18b679cd: deep env up adds under 1 s beyond the repo's own start, on the reference Mac`
- `AC8 #331.18b679cd: deep env down tears the stack down in under 5 s, on the reference Mac`

## Twins

Line-form twins (`twins.json` names both under `#331.18b679cd`):

- `twins/up-waits-in-hub`: the hub's `envUp` waits 2.5 s before it starts the stack. The first test must read FAIL on
  a reference Mac.
- `twins/down-waits-in-hub`: the hub's `envDown` waits 6 s before it tears the stack down. The second test must read
  FAIL on a reference Mac.

## Run it

```sh
npm ci --ignore-scripts --no-audit --no-fund
npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/331-redraft-loads/
```

The hub runs from `packages/cli/dist/main.js`, so the workspaces must be built; it also needs the native helpers it
starts (such as `deep-evidence`) built as the lane builds them. `lane.json` runs the file alone and timed.

## Unclear in the issue

- "compared with the merge base": the limits are absolute ("adds under 1 s beyond the repo's own start", "under 5 s"),
  and the comparison the first limit names is the repo's own start, read here in the same run. No merge-base build is
  timed: the merge base of the change that added `deep env up` has no `deep env up` to compare with.
- "teardown finishes in under 5 s": read as `deep env down`'s wall time from the CLI's spawn to its exit, on a stack
  whose app exits on SIGTERM.
- "the repo's own start": read as the environment's `up` command run directly in the worktree, until its health route
  answers 200, the same readiness `deep env up` waits for.
