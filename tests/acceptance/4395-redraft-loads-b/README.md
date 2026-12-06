# Acceptance tests for #4395, criterion 1: a blind redraft that gives the judge its loads and idle cores

Drafted blind from:

- issue #4395 (`gh issue view 4395 --comments`): body, amendments of 2026-12-04 and the owner's dispute comment;
- the design sections the issue links (One event log, Hook protocol, Numbers version 0 has to hold) in
  `docs/technical-design.md`, read around the lines that name the perf and load rules, because
  `scripts/design-section.mjs --issue 4395` refuses a closed issue;
- the code at the base `3e4f8684f`, read for the surfaces: `packages/record/src/projections.ts` (the index set),
  `packages/hub/src/server.ts` and `hub-control.ts` (the methods and their roles), `human-answers.ts`
  (`inbox`, `askCard`), `session-state.ts` and `status.ts` (the claim and verdict lookups `status.read` runs),
  `packages/asks/src/index.ts`, `packages/hub/src/client.ts` (the socket handshake) and `paths.ts` (`rootOf`),
  `packages/record/src/index.ts` (`openRecord`, `append`), `packages/contracts/fixtures/` and `benchmarks/inbox.mjs`
  (how a month of asks is seeded and a hub started on it);
- for the judge only: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
  `scripts/loads-lint.mjs` and `scripts/wait-ratchet.mjs`.

No file under `tests/acceptance/4395*` other than this folder was read, nor git history or any pull request.

## The criterion, verbatim

- **AC1** `#4395.951dacbc`: `EXPLAIN QUERY PLAN` for `inbox.read`, `sessions.read`, `status.read`, `ask.card` and claim/verdict lookups reports index usage (`SEARCH`) with zero unintended `SCAN` on 30-day fixture tables; on a 30-day synthetic record (100k events, 5k claims, 2k asks), `inbox.read` and `sessions.read` execute in **< 2 ms p95**; a planted schema omitting the `asks(status, deadline)` index fails the query-plan check

The amendment of 2026-12-04 dropped the "10x faster than unindexed scans" clause; this draft holds none of it.

## The tests

Both seed one 30-day record in a temporary `HOME` through `@deepbuild/record`'s `openRecord`: 200 sessions,
5,000 `claim.made` each judged by a `verdict.made`, 2,000 `ask.created` (the last day's open, the rest defaulted),
and `tool.after` events up to exactly 100,000 events. They then start `deep hub run` (`packages/cli/dist/main.js`) on
it and talk to its socket as the `cli` role over one held connection.

| File | Test title | What it reads |
|---|---|---|
| `query-plans.test.mjs` | `AC1 #4395.951dacbc: inbox.read, sessions.read, status.read, ask.card and the claim and verdict lookups on a 30-day record search the hot tables by index and scan none` | The hub runs with `trace-statements.mjs` preloaded (`NODE_OPTIONS=--import`), which logs the SQL of every better-sqlite3 statement it runs. Each read is called three times. Every statement run while the hub served the reads that names a hot table (`asks`, `sessions`, `claims`, `runs`, `verdicts`, `commits`, `turn_events`, `attempts`, `leases`, `wiki_claims`, `wiki_sources`, `session_files`, `returns`, the issue's list) is put through `EXPLAIN QUERY PLAN` on the ledger with `node:sqlite`. Each read must `SEARCH` a hot table; no plan may `SCAN` a hot table or search one by an `AUTOMATIC` index. The claim and verdict lookups are the ones `status.read` runs. |
| `latency.test.mjs` | `AC1 #4395.951dacbc: inbox.read and sessions.read on a 30-day record of 100k events, 5k claims and 2k asks execute in under 2 ms at p95` | After 20 warm-up calls, five runs of 100 calls each; a run's reading is the p95 of its calls' round trips on the held connection. `judgeLimit` judges each read with `limit: 2`, `fingerprint()`, `loads` (`os.loadavg()[0]` at each run's start and end) and `idle` (`idleSince(idleMark())` over each run). FAIL or BLOCKED fails the test; PASS passes it; INCONCLUSIVE (off the reference Mac, loaded, or neither all in nor all out) skips it naming why, never PASS. |

## How to run

```sh
npm ci && npm run build
node --test --test-concurrency=1 tests/acceptance/4395-redraft-loads-b/query-plans.test.mjs tests/acceptance/4395-redraft-loads-b/latency.test.mjs
```

`lane.json` runs the folder alone: `latency.test.mjs` is timed.

## Twins

`twins.json` names both twins under `#4395.951dacbc`; each is a `lines.json`.

| Twin | Wrong program | Test it must fail |
|---|---|---|
| `asks-without-status-deadline` | `packages/record/src/projections.ts`: the `asks` table's indexes lose `'status, deadline'`, the planted schema the criterion names | `query-plans.test.mjs` |
| `inbox-read-spins` | `packages/hub/src/human-answers.ts`: `inbox()` spins 5 ms before it reads, so each `inbox.read` takes over 2 ms | `latency.test.mjs` (FAIL on the reference Mac; elsewhere it reads INCONCLUSIVE) |

## What is unclear

- "zero unintended `SCAN` on 30-day fixture tables" does not say which scans are intended. This draft counts every
  `SCAN` of the issue's listed hot tables as unintended, and none of `events` or other tables.
- "claim/verdict lookups" names no method. This draft reads the claim and verdict statements `status.read` runs.
- Which statement the planted `asks(status, deadline)` schema reaches is not named. At the base, the asks statements
  filtered on `status` run in `status.read`'s state pass and in the core's due check (`packages/hub/src/core.ts`), so the
  query-plan check covers every statement the hub ran while it served the reads, not only those inside each call.
- "execute in < 2 ms p95" does not say where the clock stands. This draft times the socket round trip of each call on a
  held connection, the most a reader waits.
