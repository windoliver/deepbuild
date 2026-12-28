# Acceptance tests for #3545: a read of the record costs what is live

Written first, blind, from issue #3545 (its report, Scope, six acceptance criteria and Proof), `docs/technical-design.md`,
`AGENTS.md` and the base commit `2bfff4c16` (origin/main), by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
Node's test runner and built-ins only. The `.mjs` and `.cjs` files hold no comments (the comment ratchet's ceiling for
a new file is 0) and no timers (the wait ratchet; every wait is for a process's exit, a line it prints or a socket's
answer, bounded only by each test's own `timeout`), so what they would say is here.

| AC | ID | Test |
|---|---|---|
| AC1 | `#3545.327bd924` | `status.test.mjs` first test (`deep status` with the hub down), `hub.test.mjs` first test (a hub start with its retention and series' passes, the owner's list read on a hub with two people, `deep status` read from the hub) |
| AC2 | `#3545.9a2cefe1` | `status.test.mjs` second test |
| AC3 | `#3545.1313c980` | the same two AC1 tests carry this ID too: the pair's test is what a planted read must fail; twin `unbounded-read` |
| AC4 | `#3545.3fdb0ab2` | `status.test.mjs` third test (`deep status --json`), `hub.test.mjs` second test (the retention pass's removals); twins `row-lost`, `cited-removed` |
| AC5 | `#3545.5ca0558c` | `design.test.mjs` |
| AC6 | `#3545.e9dfc29b` | `budget.test.mjs` |

IDs are `#3545.` and the first 8 hex of the SHA-256 of each criterion's text after `- [ ] `, trimmed, white space
collapsed (`scripts/proof-change.mjs`, `criterionId`). AC6's text is word for word #3440's budget criterion, so its hash
part is the same as `#3440.e9dfc29b`'s; the issue number tells them apart.

## Run

Node 24.22.0, the checkout built (`npm ci && npm run build --workspaces`); `hub.test.mjs` also needs deep-hook built
(`cargo build --locked -p deep-hook`), without which the hub's core stops at its start: there it throws `BLOCKED: no
deep-hook is built ...`, never a pass.

```
node --test --test-concurrency=1 'tests/acceptance/3545/*.test.mjs'
```

Slow, and on the base slowest: each of `status.test.mjs` and `hub.test.mjs` builds its own pair of records (about a
minute, 50 MB and 590 MB in a folder under `/tmp/r3545-*`, removed at the end), and on the base `deep status` over the
older record takes about five minutes (it walks every session ever started). `budget.test.mjs` runs
`record-append-20k` and `record-replay-100k` once each, when it gets that far. `lane.json` runs the folder alone
(`shared:` the disk and the perf lane's record tasks).

## What was read

`AGENTS.md`; the issue, and #2687 for its month fixture (1,000,000 events); `docs/technical-design.md` (Dogfooding;
One event log, with tables built from it; Numbers version 0 has to hold); at the base, for surfaces only:
`packages/hub/src/{status,list,rows,session-state,retention,evidence-access,workspaces,people,trusted-actions,server,core,paths}.ts`,
`packages/extension-host/src/series.ts`, `packages/record/src/{index,projections}.ts`,
`packages/evidence/src/index.ts`, `benchmarks/record.mjs`, `benchmarks/budgets.json`, `scripts/benchmark.mjs`
(`validateBudgets`), `scripts/{twins-lint,proof-runs,proof-change,proof-binaries,wait-ratchet,alone-lint}.mjs`, and the
suites `1905`, `1688`, `3544`, `3440`, `352` and `1337` for their shape and the hub's protocol.

## The fixture pair (`fixture.mjs`)

Generated in the test, deterministic: fixed IDs (a ULID of each event's time and a counter), fixed times, no home
paths (worktrees are `/work/shop-<n>`) and no key-shaped strings. Written through the record package's own
`openRecord` and `append` (its public entry, as #3544's suite does), so every projection is the record's own.

- **A month** is a tenth of #2687's month fixture: about 100,000 events (98,657 in the last month). 168 sessions (a
  tenth of the issue's 1,680), each a `session.start` (every fifth bills an API key), a `row.set` for its row, a
  prompt, 290 tool calls (`tool.before` and `tool.after`), a coded `session.reading` (every 24th also an uncoded one,
  as a record from before #1456 holds it), `session.end`, its row's last `row.set` and a `transcript.archived`; every
  fourth session is resumed once (a second `session.start`), so 210 starts a month, the issue's 2,100 at a tenth. Each
  month also holds four `reading.recorded`, `ci.archived` and `decision.created` with evidence, and two
  `workspace.created` and `state.read`.
- **The newer record** is the last 30 days alone, ending 2026-10-01 00:00 UTC; its last 8 sessions are live (no end),
  and its rows stay listed. **The older record** is eleven months of settled sessions, each month the same (each
  session's row unlisted at its end), then the very same last 30 days, event for event.
- **Evidence.** Each record's root holds an evidence store whose files were stored 40 days before the end: one for
  each file the last month cites (transcripts, readings, CI logs, decisions), and 12 that nothing cites.
- **The clock.** Every process the tests start runs with `rows.cjs` preloaded (`node --require`, which also reaches the
  hub's core worker), which sets `Date` to run from one hour after the fixture's end (`READS_NOW_3545`), and `TZ=UTC`,
  so a relative time and a clock time print the same on any day.

## Counting rows (`rows.cjs`)

The issue's criteria are counts of rows the record's statements return. `rows.cjs` wraps better-sqlite3 (a boundary
this repo doesn't own) in the process the command runs in, every thread of it: each statement's `all`, `get` and
`iterate` appends the rows it returned to a log (`READS_LOG_3545`), and each statement is named once, when it is
prepared, by the file and line of the first frame of our packages (not the record package's own) whose line holds its
SQL, mapped from `dist/` to `src/` by that SQL's text. A command's rows are the sum over its statements; a statement's
name is its `file:line`. Nothing of the hub or the record is replaced.

## The surfaces (my choice where the issue leaves it open)

- **`deep status` (AC1)** is run twice: the real command with the hub down, on each record (its list and every
  session's reading from the database read-only), in `status.test.mjs`; and read from a running hub, as `rows.read`
  with `detail`, the call `deep status` makes, in `hub.test.mjs`.
- **A hub start (AC1)** is `deep hub run` on the record's root until it prints its ready line. The retention pass runs
  in the core's start before that line, and with it the series' read of the evidence decisions and verdicts cite
  (`citedEvidence`, which the series' own hourly pass runs too): so **the retention pass** and **the series' pass** are
  counted in the hub start's rows. The series' hourly timer itself isn't waited for.
- **The list read for the owner on a hub with two people (AC1)**: once the hub is up, the owner (the control token,
  the `cli` role) adds `bob` to the project of a clone whose origin is `https://github.com/octo/shop.git`
  (`person.add`, confirmed by `DEEP_HUB_TEST_CONFIRM`), then calls `rows.read` without `detail`, as `deep` does. Its
  rows are those logged between the call and its answer.
- **At most 1.1 times (AC1)** is judged on each surface's total rows; a failure lists every statement whose rows on the
  older record exceed 1.1 times its rows on the newer, with its file and line, both counts and its SQL. That listing is
  AC3's "naming its file and both counts".
- **AC2.** `deep` with the hub down on the older record prints exactly what the merge base printed
  (`golden/deep-older.txt`, its first line the sentence with the time `since 01:01`, the newest event's), and every
  statement it ran that reads `events` is planned by SQLite on that record (`EXPLAIN QUERY PLAN`) with no `SCAN` line,
  only searches. On the base `SELECT MAX(ts) AS ts, MAX(log_pos) AS log_pos FROM events` plans as `SCAN events`.
- **AC4, `deep status --json`** on the newer record with the hub down is byte-equal to the merge base's output
  (`golden/status-newer.json`). **The retention pass's removals** are the `evidence.removed` events the hub start
  appends on the newer record: the merge base's removals are, by its rules, exactly the 12 uncited files past their 30
  days, and every file an event cites stays. That set is computed from the fixture, not saved from a run (see below).
- **AC5** reads the table of `## Numbers version 0 has to hold`: each row that names 30 days of history (`30 days`,
  `30-day`, `thirty days`) must, outside its first cell, also say `12 months`, `twelve months`, `a year` (or `one year`,
  `12-month`, `365 days`); and the `Record size` row must hold one sentence that names a year (as above) and a size
  (`<n> GB`, `MB` or `TB`).
- **AC6**, as #3440's and #3544's budget criteria were carried: `benchmarks/budgets.json` is valid against the merge
  base's (`validateBudgets`); `record-append-20k` and `record-replay-100k` keep the merge base's `command` and `margin`
  and each names `#3545.e9dfc29b` in its `criteria`; then each task's command runs once and exits 0. The comparison
  itself, 20 samples a side within each margin, is the budget window's record (`scripts/budget-window.mjs`), which
  agents don't run; no time is judged here.

## Goldens

`make-golden.mjs` builds the pair and writes `golden/deep-older.txt` (`deep` with the hub down, older record) and
`golden/status-newer.json` (`deep status --json`, newer record), each on the base `2bfff4c16` under the pinned clock.
They are the merge base's outputs that AC2 and AC4 compare with. The removals' golden is not saved: no deep-hook was
built where this suite was written, so no hub ran here (below).

## Twins

`twins.json`:

- `unbounded-read` (AC3): `packages/hub/src/rows.ts`, `listRows`, first reads
  `SELECT id FROM events WHERE kind = 'tool.after'`, a kind and no bound, on the path of `deep`, `deep status` and the
  hub's list read. The pair's tests then fail naming `packages/hub/src/rows.ts:<line>` with 48,720 rows on the newer
  record and 584,640 on the older. On the base those tests fail already (below), so the twin is for a fixed program.
- `row-lost` (AC4): `listRows` drops its first row (`.slice(1)`), so `deep status --json` loses one: the JSON test fails.
- `cited-removed` (AC4): the evidence store's `retain` keeps what decisions and verdicts cite but not what
  `transcript.archived` and `ci.archived` link (`packages/evidence/src/index.ts`), so the 160 archived transcripts and
  four CI logs are removed: the removals test fails, naming them as lost.

Each twin type-checks (`tsc --noEmit -p` its package, run here on the base with the lines laid and then put back), so
`npm run build --workspaces` survives it.

## At the base

`BASE-FAILURE.txt` holds the base run (`2bfff4c16`, macOS, Node 24.22.0): `status.test.mjs`, `design.test.mjs` and
`budget.test.mjs`, 1 pass and 4 fail, 22 min 10 s, home folders written as `~`. Each failure is at its assertion:

- AC1 and AC3 (`status.test.mjs:28`): `deep status returns 136766 rows on the older record and 11564 on the newer
  (11.83x; at most 1.1x)`, then each statement that grew with its file and both counts: `status.ts:458` (each
  session's `tool.after`, 129,024 against 10,752), `status.ts:515` (every `session.start`, 2,520 against 210),
  `status.ts:336` (the sessions, 2,016 against 168), `status.ts:575` (promises and ends, 2,008 against 160) and
  `status.ts:364` (the coded readings, 1,012 against 88). The older record's `deep status` alone takes about five minutes.
- AC2 (`status.test.mjs:41`): the output equals the merge base's golden, then `packages/hub/src/list.ts:184: SELECT
  MAX(ts) AS ts, MAX(log_pos) AS log_pos FROM events`, `plan: SCAN events`.
- AC4 (`deep status --json`) passes, as it must on the merge base its golden came from; its wrong program is the twin
  `row-lost`.
- AC5 (`design.test.mjs:27`): names the three rows that name 30 days and nothing for twelve months: The app, Record
  size, Memory.
- AC6 (`budget.test.mjs:33`): `record-append-20k` names `["#3440.e9dfc29b"]`, not `#3545.e9dfc29b`; its command is
  not run.

`hub.test.mjs` is BLOCKED here: no deep-hook is built in this worktree, and the hub's core stops at its start without
one, so its two tests throw `BLOCKED: no deep-hook is built ...` before any hub starts. They, and the twin
`cited-removed`, are to run on the Linux Spark, where deep-hook is built.

## Not proved here

- **No hub ran here.** No deep-hook is built in this worktree and agents don't run cargo, so `hub.test.mjs` reads
  `BLOCKED: no deep-hook is built` here, and its two tests and twin `cited-removed` are unrun. Where deep-hook is built
  (the before lane places it), they run.
