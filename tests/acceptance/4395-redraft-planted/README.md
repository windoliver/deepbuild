# #4395 criterion 1: query plans and the planted schema (blind redraft)

Written blind against base `5aee25592` by a drafting job that saw no implementation. It covers only the query-plan
part of #4395's first criterion (`#4395.951dacbc`). The latency clause (< 2 ms p95) is covered elsewhere and is not
tested here. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- Issue #4395's body: Scope, the three criteria, the 2026-12-04 amendment, Proof.
- The design sections `node scripts/design-section.mjs --issue 4395` prints: One event log, with tables built from it;
  Five ways in (the hook protocol); Numbers version 0 has to hold.
- `AGENTS.md`.
- At the base, for surfaces only:
  - `packages/record/src/{projections,index}.ts`: the tables and the indexes `ensure()` creates.
  - `packages/hub/src/{server,hub-control,human-answers,hub-readings,session-state,status}.ts`: the methods and the
    roles they allow.
  - `packages/asks/src/index.ts`: `card` and `inbox`.
  - The `@deepbuild/contracts` catalogue fixtures and `@deepbuild/asks`'s `askSources()` fixture ask.
  - The suites `tests/acceptance/3545` (`rows.cjs`'s way of wrapping better-sqlite3, the hub start, the cli hello) and
    `tests/acceptance/1868` (seeding through `openRecord`/`append`), read for their shape.

## How I read the criterion

> `EXPLAIN QUERY PLAN` for `inbox.read`, `sessions.read`, `status.read`, `ask.card` and claim/verdict lookups reports
> index usage (`SEARCH`) with zero unintended `SCAN` on 30-day fixture tables; … a planted schema omitting the
> `asks(status, deadline)` index fails the query-plan check

- **The reads** are the hub's socket methods by the names the criterion gives: `inbox.read`, `sessions.read`,
  `status.read` and `ask.card`. "Claim/verdict lookups" names no method. I read it as `changes.read { id: claim:<id> }`,
  the socket method that looks up one claim with its runs and verdicts (`hub-readings.ts`, `change`). It is the
  surface where a claim's verdicts are looked up by claim ID.
- **The SQL a read runs** is every read statement (better-sqlite3's `statement.reader`) that any thread of the hub
  process runs, through `all`, `get` or `iterate`, from when the call is written until its reply arrives. Each one is
  captured with its bound parameters. `capture.cjs` is preloaded with `node --require` into `deep hub run`, which also
  reaches its worker threads, and appends one JSON line per statement. It wraps only that boundary and replaces nothing
  in the hub or the record. Before the first measured read, one `status.read` lets the hub's start-up state pass
  settle, so the work it does at start is not charged to a read. Anything the hub runs in the background while a read
  is in flight is charged to that read. I accept that: a hot path is whatever runs while you wait for the reply.
- **The plan** is `EXPLAIN QUERY PLAN <sql>` with the captured parameters, run against the same record file
  read-only, after the hub has stopped. Identical statements with identical parameters are planned once.
- **The 30-day fixture tables** are the record's tables that hold at least 200 rows (one per fixture session) once the
  hub has run. On the base these are `asks`, `attempts`, `claims`, `commits`, `events`, `rows`, `sessions` and
  `verdicts`. Small tables (meta, settings, a handful of rows) are not fixture tables, and neither are SQLite's own
  tables, `json_each`/`pragma_*` virtual tables, CTEs and subqueries.
- **An unintended SCAN** is any `SCAN <t>` plan line whose `<t>`, after resolving the statement's aliases, is a
  fixture table. That includes `SCAN … USING INDEX` and `SCAN … USING COVERING INDEX`: walking every entry of an index
  still reads the whole table's worth of rows. The criterion names no SCAN as intended, and the issue's 2026-12-04
  amendment says "the SEARCH-only plans … stand", so none is allowed. A read that lists a whole table must reach it
  some other way, or the work must name it as intended in a dispute to this job's redraft.
- **Index usage (`SEARCH`)**: each of the five reads must have at least one `SEARCH` line on a fixture table.
- **The planted schema** is the criterion's own twin: the same record after the read, with every index on `asks`
  whose first two columns are `status, deadline` dropped (found through `pragma_index_list`/`pragma_index_info`, so
  whatever name the work gives the index). The same check, over the same captured SQL, must then find an unintended
  `SCAN` of `asks`.

## The fixture (`fixture.mjs`)

Generated in the test, deterministic but for its times, which end at the test's `Date.now()`. It is written through
the record package's public `openRecord` and `append` in batches of 1,000, so every projection is the record's own. It
uses the issue's numbers: **100,000 events, 5,000 claims, 2,000 asks**, over 30 days, in 200 sessions.

- Each session has a `session.start`, `tool.before`/`tool.after` pairs (enough to reach 100,000 events in total), 25
  `claim.made` each with one `verdict.made`, and 10 `ask.created`. Every ask but the last 10 sessions' last ask is
  answered (`ask.answered`).
- The last 10 sessions are live: no `session.end`, and one ask still open. Every other session has ended.
- The seed reads its own counts back and is `BLOCKED` unless they are exactly 100,000 events, 5,000 claims, 5,000
  verdicts, 2,000 asks and 10 open asks.
- `ask.card` is asked for the first open ask, and `changes.read` for the newest claim.
- Worktrees are `/work/shop-<n>`. There are no home paths and no key-shaped strings.

## The tests (`query-plans.test.mjs`)

1. **`#4395.951dacbc` … plans each read with SEARCH and no unintended SCAN of a fixture table.** Seeds the record in a
   temp HOME under `/tmp/q4395-*` and starts `deep hub run` on it with `capture.cjs` preloaded. It makes the five
   calls as the `cli` role with the control token, stops the hub by its PID and plans every captured statement. It
   passes when there are zero unintended SCANs and no read lacks a SEARCH. A failure lists each SCAN line with the read
   that ran it and the statement's SQL.
2. **`#4395.951dacbc` … the query-plan check fails a planted schema that drops the asks index led by (status,
   deadline).** Starts its own seed and hub in its own HOME, so it shares no files with test 1. It runs the same
   reads, drops the record's `asks` indexes led by `(status, deadline)`, and runs the same check. It passes when the
   check then reports a SCAN of `asks`. **At the base** the record has no such index (the only indexes on projection
   tables are `claims(subject_ref)`, `runs(claim_id)`, `decisions(scope)`, `rows(...)` and `learned_layer(...)`). So
   the test fails at its first assertion: there is nothing for the planted schema to omit. That is the reading at the
   base: the work must add the index before the twin can show the check catches its loss.

Each test makes and removes its own HOME (`t.after`) and starts and stops its own hub by PID. Nothing is killed by
name or port.

## Run

Needs the checkout built: `npm ci && npm run build --workspaces --if-present`, and `cargo build --locked -p deep-hook`
(the hub does not start without deep-hook under `target/`; the test says `BLOCKED` if either is missing).

```
node --test --test-concurrency=1 tests/acceptance/4395-redraft-planted/query-plans.test.mjs
```

On a shared machine, run it under the throttle:
`node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/4395-redraft-planted/query-plans.test.mjs`.
Each test seeds for about 30 s and starts one hub. `lane.json` runs the folder alone (shared: the disk and a hub's
sockets) and lists the file as slow.

## At the base

`BASE-FAILURE.txt` holds the output of the run at `5aee25592`: both tests fail, in about 67 s each.

- Test 1 finds 215 unintended SCANs, and every read has at least one SEARCH:
  - `inbox.read` and `ask.card`: `SCAN asks` for `status IN ('open', 'later')`. `inbox.read` also runs `SCAN rows`.
  - `sessions.read`: `SCAN sessions`.
  - `status.read`: `SCAN` of `sessions`, `asks`, `claims` and `verdicts`, with one `verdicts WHERE claim_id = '…'`
    per claim it shows (200 of them).
  - `changes.read`: `SCAN verdicts` for `claim_id = ?`.
- Test 2 fails at its first assertion: "the record has no asks index led by (status, deadline)".
