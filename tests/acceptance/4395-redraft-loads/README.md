# Acceptance tests for #4395, a blind redraft of AC1 with read loads

Drafted blind, under the design's Dogfooding rule, because the earlier timing test for this criterion called
`judgeLimit` without the `loads` and `idle` that `scripts/loads-lint.mjs` requires. Every `judgeLimit` call here gives
`loads` (the one-minute load from `os.loadavg()[0]` at each run's start and end, one `{ start, end }` per run) and
`idle` (one `idleSince(idleMark())` reading per run, in thousandths of a core). The implementing agent doesn't edit
these files; a dispute goes to a blind redraft.

## What I read

- Issue #4395, its body (with its two amendments of 2026-12-04) and its one comment.
- `docs/technical-design.md`: One event log, with tables built from it (`#data`), Numbers version 0 has to hold
  (`#perf`, with the reference Macs), and the Load paragraph. `node scripts/design-section.mjs --issue 4395` refused
  because the issue is closed, so I read the sections the issue links by hand.
- At the base `3e4f8684f`, for surfaces only: `packages/record/src/projections.ts` (the tables and their indexes),
  `packages/hub/src/{hub-control,human-answers,session-state,server,wire}.ts` (the methods `inbox.read`,
  `sessions.read`, `status.read` and `ask.card`), the event fixtures under `packages/contracts/fixtures/`
  (`claim.made@3`, `verdict.made@3`, `ask.created@7`, `ask.defaulted@1`), and the suite `tests/acceptance/3545/` for
  how a hub is started on a built record and asked over its socket (copied here, never imported), and
  `tests/acceptance/1832/README.md` for the line form of a twin.
- For the judge and readings: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
  `scripts/throttle.mjs` and `scripts/loads-lint.mjs`.

## The criterion, verbatim

- **AC1** `#4395.951dacbc`: `EXPLAIN QUERY PLAN` for `inbox.read`, `sessions.read`, `status.read`, `ask.card` and
  claim/verdict lookups reports index usage (`SEARCH`) with zero unintended `SCAN` on 30-day fixture tables; on a
  30-day synthetic record (100k events, 5k claims, 2k asks), `inbox.read` and `sessions.read` execute in **< 2 ms
  p95**; a planted schema omitting the `asks(status, deadline)` index fails the query-plan check

The amendments drop the "10x faster than unindexed scans" clause; nothing here measures it.

## The tests

| File | Test title |
|---|---|
| `plans.test.mjs` | `AC1 #4395.951dacbc: on the 30-day record, inbox.read, sessions.read, status.read, ask.card and the claim and verdict lookups they run plan every hot-table read as a SEARCH or an index, with zero full-table SCAN, and the open-asks read searches asks by status` |
| `budget.test.mjs` | `AC1 #4395.951dacbc: on the 30-day record (100k events, 5k claims, 2k asks), inbox.read answers in under 2 ms at p95 on a reference Mac` |
| `budget.test.mjs` | `AC1 #4395.951dacbc: on the 30-day record (100k events, 5k claims, 2k asks), sessions.read answers in under 2 ms at p95 on a reference Mac` |

**The record** (`fixture.mjs`) is built in the test through the record package's `openRecord` and `append`: exactly
100,000 events over 30 days ending 2026-10-01 UTC, 200 sessions (the last 8 still live), 5,000 `claim.made`, 4,000
`verdict.made`, 2,000 `ask.created`, of which 1,608 are settled by `ask.defaulted` and 392 stay open, and tool calls
for the rest. Event data comes from the contracts' own fixtures with fresh IDs. The build checks the ledger's counts
and throws `BLOCKED` if the record kept other numbers. The hub runs with `preload.cjs`, which sets its clock to an
hour after the record's end, so the open asks' deadlines lie ahead.

**The plans.** `preload.cjs` wraps better-sqlite3 (a boundary this repo doesn't own) in the hub's process and its
threads: each reading statement's SQL and first parameters are logged when it first runs, and each run after. Between
sending a method and its answer, the statements run are planned with `EXPLAIN QUERY PLAN` on the ledger. My reading of
"unintended `SCAN`": a `SCAN` of one of the issue's hot tables or `events` that uses no index (`USING INDEX`,
`USING COVERING INDEX` or the primary key); an index-ordered scan counts as index usage. A statement a background pass
of the hub runs inside a read's window is planned with it.

**The timing.** One socket connection; 50 warm reads, then five runs of 400 reads, each run's value its p95 round trip
in ms, judged by `judgeLimit` at 2 ms. Off a reference Mac, or with a run under one idle core, it reads INCONCLUSIVE
and the test is skipped naming why, never passed. BLOCKED throws.

## Run

Node 24.22, the checkout built (`npm ci && npm run build --workspaces`) and deep-hook built
(`cargo build --locked -p deep-hook`); without deep-hook the hub doesn't start and the tests throw `BLOCKED`.

```sh
node --test --test-concurrency=1 'tests/acceptance/4395-redraft-loads/*.test.mjs'
```

`lane.json` runs the folder alone; `budget.test.mjs` is timed. Each test builds its own record in a temp folder,
removed at its end.

## Twins

| Twin | What it plants | Must fail |
|---|---|---|
| `asks-status-deadline-unindexed` | `packages/record/src/projections.ts`: the `asks` table without its `status, deadline` index | `plans.test.mjs` |
| `slow-reads` | `packages/hub/src/human-answers.ts` `inbox()` and `packages/hub/src/session-state.ts` `sessionRows()` each spin 5 ms first | both tests of `budget.test.mjs` (FAIL on a reference Mac) |
