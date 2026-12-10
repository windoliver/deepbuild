# Acceptance test for #1018's first criterion: one base run serves five sessions

Written blind for one criterion of issue #1018, by a job that saw only the issue body, the design sections it links
(How runs become one of five verdicts, An agent says it's done, Sessions that know about each other), `AGENTS.md`, and
base commit `88f72667d`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job.

## What was read

- The issue body and the design sections above.
- `AGENTS.md`.
- `tests/acceptance/29/h-d.ts` and `tests/acceptance/29/fixtures/agent.mjs` (the hub, the session and its Claude Code
  process), `tests/acceptance/875/helpers.ts` and `README.md` (a fix claim with a base run through the real hub, the
  sample repo's check file, `installVitest`), `tests/acceptance/31/helpers.ts` and `README.md` (the sample repo: the
  seeded bug, its fix), `tests/acceptance/31/twins.json`, `tests/acceptance/1832/README.md` (the line form).
- `packages/hub/src/shared-runs.ts`, `packages/hub/src/gate-runner.ts` (`stemOf`, `carry`, `onBase`, `verdictOf`),
  `packages/hub/src/plant.ts`, `packages/hub/src/runs.ts` (`run.started`), `packages/hub/src/stop-judging.ts` (`judged`).
- `scripts/wait-ratchet.mjs`, `scripts/lanes-lists.mjs` (`lane.json`).

No helper of another suite is imported: the parts of #29's and #875's harness this test needs are copied into
`helpers.ts` and `session-process.mjs` (same repo, same license), trimmed.

## Criterion

| Tag | Criterion, in short | Test |
| --- | --- | --- |
| `#1018.a7bf0857` | five sessions in five worktrees from one default-branch commit claim one fix: one 60 s base run runs, the other four claims read it as carried naming it, all five verdicts land within 70 s of the last claim; a runner that keys runs by session fails, naming the second base run | `shared-base.test.ts` |

## How to run

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
npx vitest run --root tests/acceptance/1018-redraft-ac1b
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-redraft-ac1b/tsconfig.json
```

Use the repo's Node (`.node-version`). A missing build or install, a hub that doesn't start, a prompt that locks no
definition, or stops that make fewer than five claims is BLOCKED (a plain `Error` starting `BLOCKED:`), never a pass.
Delete `.vite/` under this folder after a run. The suite runs alone (`lane.json`): it starts a hub, five sessions'
deep-hook processes and a 60 s base run, and judges a 70 s bound, so its one file is listed as timed and slow.

## The scenario

`fiveSessionsClaimOneFix` in `helpers.ts`:

1. A world under `/tmp/dh1018b-*` as #29 and #875 lay one out: a home with the shipped default guards and your ask
   settings, the OS-confirmation stub, `DEEP_HUB_TEST_DRAFTS` with one definition for the prompt
   `make the cart total take the discount off`: requirement `R1`, checked by `.deepbuild/checks/cart-discount.sh`
   (`node_modules/.bin/vitest run test/cart.test.ts`), `on_base: fails`, `asserts: test/cart.test.ts:7`.
2. The sample repo (#31's seeded bug: the cart total ignores the discount, and the drafted check) as one commit on
   `main`. Five worktrees are added from that commit, `fix-1` to `fix-5`, each with Vitest cloned into its ignored
   `node_modules` (#875's `installVitest`).
3. One hub. In each worktree a session starts, types the prompt, waits for its definition to lock, reads `src/cart.ts`
   and writes the same fix: the fixed `src/cart.ts` and `test/cart.test.ts`, whose test waits 57 s before its expect
   when the total is wrong. So on the merge base the check's run takes about 60 s (the wait and Vitest's start) and
   fails at its assertion; on each snapshot it passes at once.
4. The five sessions stop together. The record is read until every run started has finished, a base run has finished,
   and each claim has a verdict made after that, bounded at 8 minutes.

A base run is a `run.started` whose `commit` is the merge base. A claim's verdict is its latest `verdict.made`.

## What the test asserts, in order

1. No second base run started; the failure names it (`the second base run <run> started for <claim>`).
2. One base run started, it failed on the merge base, and it took at least 50 s (the scenario's 60 s base run).
3. Five claims, the base run's claim among them.
4. Each of the other four claims' verdict has a reason holding `carried` and that base run's ID.
5. Each of the five verdicts landed at most 70 s after the last `claim.made`.

## Wrong program

`twins.json` names one line-form twin under the tag, `keys-by-session`: `twins/keys-by-session/lines.json` makes
`GateRunner.stemOf` in `packages/hub/src/gate-runner.ts` always put the claim's session into the key's stem, as the hub's
existing plant `keys-runs-by-session` (`packages/hub/src/plant.ts`) does when selected. Every session's key then differs,
so each claim runs its own base run: five base runs. The test fails at its first expect, naming the second base run's
ID and claim.

The plant itself is not selected by `DEEP_HUB_PLANT` here, since a test run under the plant would pass only by failing;
the twin lays the same wrong program over the change.

## Expected result at the base commit

The base already holds shared runs across sessions (#1018 in `shared-runs.ts` and `gate-runner.ts`), so the test is
expected to PASS at `88f72667d`. This job ran nothing (no build slot); the session that started it runs the suite.

## Open points

- The 70 s bound leaves about 10 s past the 60 s base run for the head run, the base checkout and the verdict. On a
  loaded machine it can read over; the failure message carries the 1-minute load. `lane.json` lists the file as timed.
- The test doesn't require the verdicts to be PASS: the criterion asks only that they land and that the four name the
  shared run as carried. Each verdict's outcome and reasons are in every failure message.
