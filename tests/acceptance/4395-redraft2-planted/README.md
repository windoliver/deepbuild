# #4395 criterion 1: query plans on a 30-day record, and the planted asks(status, deadline) schema

Second blind redraft, written from the issue (#4395: body, criterion 1 and the 2026-12-04 amendment), its design
sections (`node scripts/design-section.mjs --issue 4395`), AGENTS.md and base `5aee25592`. No implementation was
seen. I read the repo for surfaces only: the reads log, the socket methods, the record's package entries and the
event fixtures. Expected values come from the issue alone. The latency clause (< 2 ms p95) is out of scope for this
draft.

## How the criterion was read

Criterion 1, without its latency clause: "`EXPLAIN QUERY PLAN` for `inbox.read`, `sessions.read`, `status.read`,
`ask.card` and claim/verdict lookups reports index usage (`SEARCH`) with zero unintended `SCAN` on 30-day fixture
tables; … a planted schema omitting the `asks(status, deadline)` index fails the query-plan check."

- The reads are the hub's own socket methods of those names, called by a cli connection on a real hub. "Claim/verdict
  lookups" is `changes.read {id: "claim:<id>"}`, which reads one claim, its runs and its verdicts. `status.read`
  also reads each claim's state and newest verdict.
- The SQL is whatever the hub runs for each call, not SQL written here. The amendment says the cost sits in the
  primary keys and the events indexes, so the check has to see the real statements.
- The asks(status, deadline) index serves the hub's due-ask lookup, the only read that filters asks by status and
  deadline. The hub runs it every second on its asks beat, outside the five calls. So the check also covers that
  beat. Without it, no read in the check filters by deadline, and dropping the index could not fail anything.

## How the SQL each read runs was decided

The hub runs with `DEEP_HUB_TEST_READS=<file>`, an existing test switch. It logs each read its record serves as one
JSON line, `{at, via, query}`; a `raw` read with bound values is logged as `<sql> -- <json values>`. The test:

1. seeds a 30-day record through `@deepbuild/record`'s `openRecord().append` (`seed.mjs`), before any hub opens it.
   It holds 500 sessions, one started every ~1.4 hours, all but the newest ended. There are 5,000 `claim.made`@1
   events, each with a `run.started`@1, a `run.finished`@1 and a `verdict.made`@1 (the contracts fixture, re-pointed
   at the claim). There are also 2,000 `ask.created` events from the asks core's taste fixture (@6 when the fixture
   names `may_answer`, else @5). 54 of them stay open; the rest are answered or defaulted. That is about 25,000
   events, scaled down from the issue's 100k, because a query plan depends on the schema and the statement, not on
   the row count. It runs no `ANALYZE`, as the record runs none.
2. starts `deep hub run` of this checkout on that home, and waits for its first `inbox.read` to answer, which comes
   after the start's state pass.
3. reads the log for up to 60 s, until the asks beat has logged its due-ask lookup, and keeps the beat's reads of
   asks by status. Every SQL text the beat logged is then left out of the call windows, so a beat that lands during
   a call isn't held against that call.
4. calls `inbox.read`, `sessions.read`, `status.read`, `ask.card {ask: <an open ask>}` and
   `changes.read {id: <the newest claim>}` in turn. Each call's window is the log lines written between its request
   and its reply.
5. stops the hub by its PID, opens the record's `ledger.db` read-only with better-sqlite3 (the record's own library),
   and runs `EXPLAIN QUERY PLAN` on each logged `raw` SELECT, with its bound values.

Reads logged under other methods (`read`, `table`, `session`, …) are prepared inside the record, not given as SQL,
so the check does not explain them. Each window must hold at least one `raw` read, or it is `INCONCLUSIVE`.

## What counts as an "unintended SCAN"

A 30-day fixture table is any table in the record holding 100 rows or more after the seed. At base that is `events`,
`sessions`, `claims`, `attempts`, `runs`, `verdicts`, `asks`, `commits` and `rows`. A plan row fails the check when:

- it is `SCAN <name>` (with or without `USING INDEX` / `USING COVERING INDEX`, both of which still walk every row),
- `<name>` resolves to a fixture table, directly or through an alias in the statement (`FROM asks a` makes `a` the
  asks table), and
- the statement has a `WHERE`, so it asks for some rows and not the whole table.

These are not counted:

- `SCAN` of a virtual table: `json_each`, `pragma_table_info`.
- `SCAN` of a CTE or subquery the statement names itself (`WITH coded AS MATERIALIZED (…) … FROM coded`). Its rows
  came from a plan the check reads on its own lines.
- `SCAN` of a table that is not a fixture table (`sqlite_master`, `leases`, `decisions` at a few rows).
- Statements with no `WHERE`, such as `SELECT ord, row FROM rows ORDER BY ord, id`, which read every row by design.

Each window must also show at least one `SEARCH` of a fixture table: "reports index usage (`SEARCH`)".

## The tests (`plans.test.mjs`)

1. **every SQL read inbox.read, sessions.read, status.read, ask.card, changes.read and the due-ask lookup run
   SEARCHes a 30-day fixture table and none scans one**: the steps above. The test asserts the list of problems is
   empty and names each failing statement with its plan row.
2. **the same query-plan check fails on a copy of the 30-day record whose asks(status, deadline) index is dropped**:
   it collects the same windows on a record of its own, then looks in the hub's schema for the index the planted
   schema omits: an index on `asks` whose first column is `status` and whose columns include `deadline`, under any
   name. It asserts one exists. Then it copies the ledger, drops every such index from the copy, checks the copy has
   none left, and runs the same check on the copy with the same windows. It asserts the check reports a `SCAN` of
   `asks`.

The two tests share no state. Each seeds its own record in its own `/tmp/dh4395-*` home and removes it afterwards.

## What the planted test reads at base

At base no index on `asks` exists, so the hub's schema has no `asks(status, deadline)` index and test 2 fails on its
first assertion: "the record has no index on asks led by status that holds deadline, so there is no asks(status,
deadline) index for the planted schema to omit". It would not help to let it pass there: dropping nothing from a
schema that has nothing to drop proves nothing about the check. On the same record, the due-ask lookup's plan at base
is `SCAN asks`, which is exactly what the planted schema should bring back.

Before writing this, I checked the asks clause on a scratch copy of a seeded record, outside the repo, by hand:

- I added `CREATE INDEX … ON asks (status, deadline)` to the copy. The asks beat's window then passed the check: its
  plans were `SEARCH asks USING INDEX … (status=?)`.
- I dropped that index from the copy again. The check failed with `SCAN asks` on
  `SELECT 1 FROM asks WHERE status IN ('open', 'later') AND (deadline <= ? OR kind = 'unblock') LIMIT 1`.

The same scratch copy also had indexes on `asks(session_id, status, created)` and `verdicts(claim_id, created)`.
With them, `sessions.read` and `status.read` still scanned `sessions` and `claims`. Three of those statements filter
`sessions` on `settled_at`, a column the statement computes, so no index on the table alone can make them `SEARCH`.
Passing test 1 may need those statements changed, not only an index set. That is my reading of the criterion's
"zero unintended `SCAN`", and the implementing job may dispute it through a blind redraft.

## What test 1 reads at base (`BASE-FAILURE.txt`)

It fails, naming each scan:

- the asks beat: `SCAN asks` on the due-ask lookup and on `SELECT 1 FROM asks WHERE status IN ('open', 'later')
  LIMIT 1`, with no SEARCH at all.
- `sessions.read`: `SCAN sessions` on its live, settled and count statements.
- `status.read`: `SCAN` of sessions, asks (open asks by session), claims (claims by session) and verdicts (by claim).
- `changes.read`: `SCAN verdicts` on `SELECT * FROM verdicts WHERE claim_id = ?` and on the newest-verdict lookup.
- `inbox.read` and `ask.card` show no fixture-table scan at base: they read asks by primary key.

## Run

Needs this checkout built: `npm ci && npm run build --workspaces` and `cargo build -p deep-hook` (the hub won't
start without deep-hook). No merge base is needed. Both tests run against this checkout.

```
node --test tests/acceptance/4395-redraft2-planted/
```

That takes about 2.5 minutes on an idle machine: each test spends about 35 s seeding and up to 60 s waiting for the
asks beat. Under the repo's throttle:

```
node scripts/throttle.mjs test -- node --test tests/acceptance/4395-redraft2-planted/
```

## Files

- `plans.test.mjs`: the two tests.
- `plans.mjs`: collects the windows, explains the plans, decides the scans, builds the planted copy.
- `hub.mjs`: build check, short temp homes, hub start and stop by PID, the cli socket client, the reads log reader.
- `seed.mjs`: seeds the 30-day record through this checkout's `@deepbuild/record`, `@deepbuild/asks` and
  `@deepbuild/contracts`, in a process of its own.
- `lane.json`: runs alone.
- `BASE-FAILURE.txt`: the base run's output, home folders written as `~`.
