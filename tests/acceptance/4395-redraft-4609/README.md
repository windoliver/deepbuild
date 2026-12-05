# Acceptance test for #4395 criterion 1, latency clause (blind redraft 4609)

Written blind for one clause of issue #4395 ("Complete projection index set, zero-parse rules.bin, no sqlite3 shells"),
from the issue's body and its Amendments, `docs/technical-design.md` and base commit `9ed09eace`. The job never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of
this job (design: Dogfooding).

The clause, criterion `#4395.951dacbc`, as amended on 2026-12-04:

> on a 30-day synthetic record (100k events, 5k claims, 2k asks), `inbox.read` and `sessions.read` execute in
> **< 2 ms p95**

The amendment drops the ">= 10x faster than unindexed scans" clause, so nothing here compares with an unindexed scan.
The query-plan clause, the planted `asks(status, deadline)` schema, `deep-hook` and `deep-show` are other tests' work.

## What was read

- Issue #4395: its Scope, its criterion 1 and both Amendments (the 10x clause dropped; the reference-Mac waiver is
  the owner's reading of the loaded runs, not a change to the budget this test judges).
- `docs/technical-design.md`: Numbers version 0 has to hold, the reference Macs, Every task carries its own budgets,
  Wrong programs.
- At the base: AGENTS.md; `packages/record` (`openRecord`, `append`, the `events` table, the projections),
  `packages/contracts/schemas` (the shapes of `session.start`, `session.activity`, `claim.made`, `ask.created`),
  `packages/hub/src/hub-control.ts` and `server.ts` (the `inbox.read` and `sessions.read` methods, the cli role's
  hello), `packages/hub/src/paths.ts` (where a home keeps `ledger.db` and `control.token`), `scripts/benchmark.mjs`
  (`fingerprint`, `idleMark`, `idleSince`, `judgeLimit`), `scripts/loads-lint.mjs`.
- For shape only: `tests/acceptance/1015-redraft-4644a/` (README, lane.json, twins).

## How the clause is read

- **The record** is seeded through this checkout's own `@deepbuild/record` (`openRecord`, `append`), into
  `<home>/.deepbuild/ledger.db` of a fresh home: 100,000 events in all, of them 5,000 `claim.made` (v3) and 2,000
  `ask.created` (v6, open authority asks with a deadline ahead), the rest `session.start` (200 sessions) and
  `session.activity` events, spread evenly over 30 days. Before a hub starts, the log is counted with SQLite: any
  count other than those three, or a span other than 29 to 30 days, makes the test `BLOCKED`.
- **Where a reader sees it:** a real `deep hub run` of this checkout's `packages/cli/dist/main.js` on that home, and a
  cli connection to its socket (hello with `control.token`, as `deep inbox` and `deep status` make). A call is timed from
  writing the request line to reading its reply, so it includes the socket, the hub's dispatch and the read.
- **One round** is 200 sequential calls of one method after 50 warm-up calls; its value is the 95th percentile of
  the 200 round trips (the 190th by time). A round also runs until it spans 120 ms, with further calls that are not
  timed, because `idleSince` gives no reading for a run under 100 ms and `judgeLimit` reads a missing reading as
  INCONCLUSIVE. Five rounds of each method are one reading each, judged against 2 ms by `scripts/benchmark.mjs`'s
  `judgeLimit`, which is given `loads` (the one-minute load at each round's start and end) and `idle` (`idleMark`
  before the round's first call, `idleSince` after its last).
- **Functional checks come first:** `inbox.read` must list asks and `sessions.read` must list the seeded sessions, so a
  hub that answers fast by answering nothing fails on any machine.
- **Verdict:** both methods PASS (on a reference Mac in a fit state, all five rounds within 2 ms) reads PASS; either
  FAIL (all five over by more than the margin) fails; anything else, including every run off the reference Macs or
  under one idle core, skips with a reason starting `INCONCLUSIVE:`. It never passes off them.

## The wrong program

`twins/slow-reads` (named in `twins.json`) puts a 5 ms busy wait in front of `inbox.read` and `sessions.read` in
`packages/hub/src/hub-control.ts`. On a reference Mac every round of either is over 2 ms by more than the margin: FAIL.
At the base the hub is not slow, and off a fit reference Mac the clause reads INCONCLUSIVE, never PASS.

## Run it

```sh
export PATH=$HOME/.nvm/versions/node/v24.22.0/bin:$PATH
npm ci
npm run build --workspaces --if-present
node --test tests/acceptance/4395-redraft-4609/budget.test.mjs
node scripts/loads-lint.mjs
node scripts/twins-lint.mjs
```

`budget.test.mjs` times calls, so it is alone: `lane.json` says so. Seeding takes a minute or two and the hub's start on
the record a little more. Nothing needs the network, a GPU, a model or a sign-in. The home is `/tmp/dh4395r-*`, removed
after the file; the hub is stopped by its PID.
