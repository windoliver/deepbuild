# Acceptance tests for #3919: an ask a saved decision covers, raised before a hub stop, is never asked of you again

Written first, blind, by a job that never saw an implementation of #3919: no other branch, commit, worktree, pull
request, transcript or note. It read:

- issue #3919 as of November 30, 2026: its body, Fix direction and one checkbox criterion (not its untracked `reports/`
  and `out/` files)
- `AGENTS.md`
- `docs/technical-design.md`: the section the issue links (`node scripts/design-section.mjs --issue 3919`), An ask, and
  your answer getting back; and, under Dogfooding, Who drafts it and Proven on the base
- the base, commit `91f756592ce521baf526015ce5dd0047ba37b5bd` (main): `packages/asks/src` (`index.ts`, `api.ts`,
  `showing.ts`, `resolver-gate.ts`), `packages/resolver-decisions/src/index.ts`, `packages/hub/src/core.ts` and
  `hub-runtime.ts` (where the hub opens its asks core, registers resolver-decisions and ticks),
  `scripts/proof-change.mjs` (criterion IDs, how a test's name is read) and `scripts/proof-runs.mjs` (what counts as
  failing at an assertion)
- `tests/acceptance/3390`, `tests/acceptance/667`, `tests/acceptance/349`, `tests/acceptance/23/match` and
  `packages/resolver-decisions/test/resolver.test.ts`, for their conventions

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

## Criterion

> An ask raised while a covering saved decision exists, followed by a hub restart before the resolver replies, closes as `decided_for_you` on restart and never reaches `shown` or accepts a second answer.

Its ID is `scripts/proof-change.mjs`'s `criterionId` (the first 8 hex of the SHA-256 of the criterion's text after
`- [ ] `, white space collapsed), computed from the live issue body: `#3919.f30021ec`. Each test's name starts with it.

| Condition the criterion states | Test in `restart.test.ts` | What it asserts | On the base |
|---|---|---|---|
| closes as `decided_for_you` on restart | `#3919.f30021ec the ask closes as decided_for_you on restart` | after the restart and three ticks, the ask's inbox row reads outcome `decided_for_you`, status `closed`, and the record's `asks` table reads `decided_for_you` | the row reads `unanswered`, `shown` |
| never reaches `shown` | `#3919.f30021ec the ask never reaches shown` | the ask's inbox row never reads `shown` and Needs you never holds it, before the stop, when the new core has opened and after each of three ticks; the record holds no `ask.batched` event naming it | shown once the new core opens, one `ask.batched` |
| never accepts a second answer | `#3919.f30021ec the ask accepts no second answer` | your answer `blue` after the restart is refused (`AskRefused`), and the record holds no `ask.answered` event for the ask | accepted, one `ask.answered` |

3 tests, no subtests, no guard: each fails on the base at its `expect` (`BASE-FAILURE.txt`). The first test also
states, before its own assertion, that the same question asked again while the hub stays up closes as
`decided_for_you`: the issue's first reproduction line, which holds on the base, so the saved decision is known to cover
the question.

## The surfaces under test

The issue names the asks core (`packages/asks/src/index.ts`) and `resolver-decisions`, and says it was reproduced "on
the real asks core and `resolver-decisions`". The suite enters there and nowhere else:

- `openAsks` on a real record (`openRecord`, a file in a temp folder), with an injected clock: `raise`, `answer`,
  `tick`, `registerResolver`, `inbox`, `needsYou`.
- the real `resolverDecisions({ record })`, registered under `resolver-decisions`.
- the record: `read` for `ask.batched` and `ask.answered` events, `table('asks')` for the outcome.

No private field is read or set. No hub process, socket or binary is started, so the suite needs no `lane.json`.

## Readings this job picked

- **A covering saved decision.** A session asks a taste question (`deep_ask.taste`) and you answer `green` from the
  card, which saves the decision at the scope the core picks. The same session asks the same question again.
- **The resolver has not replied before the stop.** Before the stop, the resolver registered under
  `resolver-decisions` is the real one behind a switch the test owns: for the ask raised last it returns a promise that
  never settles. The test waits until that resolver was asked (or until `raise` returned, for a program that needs no
  resolver to decide), ticks once as a running hub would, reads the ask, and stops.
- **A hub restart.** The stop closes the record store and leaves the first core behind, its `raise` still waiting, as
  a stopped process leaves it. The start opens the record's file again, opens a new core on it with `openAsks`, then
  registers the real `resolverDecisions` under `resolver-decisions`, in the order the hub does at the base
  (`core.ts`: `openAsks`, which ticks once, and later `asks.registerResolver('resolver-decisions', …)`), then ticks
  three times one second apart on the injected clock, as the hub's beat does. The hub's own registration also passes
  its ledger, which only an authority ask reads; the suite's question is a taste call, so it passes none. The clock
  moves 5 s across the stop.
- **On restart.** By the end of those three ticks. The issue names no later moment.
- **Never reaches `shown`.** Read three ways: the inbox row's `status` (`shown` is the core's own status word at the
  base), Needs you, and the record's `ask.batched` events, which are how the core records a showing at the base.
- **A second answer.** Your answer from the card (writer `app`) choosing the other option, `blue`. Refused means
  `answer` rejects with `AskRefused`; the refusal's wording isn't asserted, since the issue states none.
- **Left unasserted**, since the issue and the design don't state them for this case: which decision the closed ask
  names, what reaches the agent, and the two smaller model-checked cases the issue mentions, which have no criterion.

A fix that needs the hub to call something new on the asks core after it registers the resolver isn't reached by this
suite's start, which makes only the calls the hub makes at the base; that would be a dispute for the blind redraft.

## How to run

```sh
npm ci && npm run build --workspaces
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/3919
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3919
```

Node 24. The suite uses no wall-clock wait and no timing assertion.

## The base run

`BASE-FAILURE.txt` is the suite's output on the base commit, run from this job's own checkout of it with only this
folder added: 3 tests, 3 failed, each at its `expect`.

Not checked by this job: a run in a fresh temporary checkout of the base (this one was built in place), a run on
Linux, and a run on any program that fixes #3919.
