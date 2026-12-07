# #4395 criterion 1, its latency clause: a blind redraft

Written blind by a drafting job that saw only issue #4395's body, the design sections it links and base commit
`5aee25592`. No implementation, issue comment, pull request or other branch was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #4395's body: Scope (the projection index set), the first acceptance criterion and Proof ("30-day query
  latency benchmark before/after").
- The design's [Numbers version 0 has to hold](../../../docs/technical-design.md#numbers-version-0-has-to-hold):
  a timing result comes from five runs after warm-up; it passes when all five are within the limit, fails when all five
  are over it by more than the margin, and is otherwise INCONCLUSIVE; it counts only on a reference Mac on mains power,
  Low Power Mode off and thermal state nominal. The section outlines of One event log and Five ways in were read for
  surfaces only.
- The base, for surfaces only: `inbox.read` and `sessions.read` on the hub's control socket
  (`packages/hub/src/hub-control.ts`), the projection tables and their `indexes` (`packages/record/src/projections.ts`),
  `openRecord` of `@deepbuild/record`, the taste ask fixture of `askSources()` in `@deepbuild/asks`, the event fixtures
  in `packages/contracts/fixtures`, and `judgeLimit` and `fingerprint` of `scripts/benchmark.mjs`. The hub start and
  socket helpers follow `tests/acceptance/2651-redraft-ac2/lib.mjs` and `tests/acceptance/2646/lib.mjs`.

## How the clause is read

> on a 30-day synthetic record (100k events, 5k claims, 2k asks), `inbox.read` and `sessions.read` execute in
> **< 2 ms p95** (>= 10x faster than unindexed scans)

- **The record.** Seeded through this checkout's own `@deepbuild/record`, so it holds exactly what the record makes of
  the events: 600 Claude Code sessions spread over 30 days, 100,000 events, 5,000 `claim.made` (5,000 `claims` rows) and
  2,000 `ask.created` (2,000 `asks` rows). 595 sessions ended; each of their asks defaulted. The 5 newest sessions are
  live, with their asks open. The rest of each session is `tool.before`/`tool.after`, a prompt and a stop. The test
  checks the counts and the 30-day span before timing anything, and is BLOCKED if any differs.
- **"execute in < 2 ms p95".** Measured where a reader sees it: the round trip of one call on a cli connection to a
  real `deep hub run` started on that record. One round is 200 sequential calls of a method after warm-up; its p95 is
  one run. Five rounds give the five runs the design's judge needs, and `judgeLimit` judges them at 2 ms with each
  round's load: PASS only on a reference Mac in a fit state with all five within 2 ms.
- **"unindexed scans".** The same hub, the same record and the same reads, with every secondary index on the
  projection tables dropped (each index in `sqlite_master` whose table isn't `events`, and that has SQL, so primary
  keys stay). The issue names the projection tables as what falls back to full scans; the `events` table's own indexes
  are outside its finding, so they stay. This reads "unindexed" literally, not as "the base's index set": the base
  already indexes `claims`, `runs` and a few others, and dropping those too is what an unindexed scan is. Each round
  times the indexed reads, drops the indexes, times the same reads, and puts them back. The ratio of a round's
  unindexed p95 to its indexed p95 must be at least 10 in all five rounds; all five under 10 is FAIL, a mix is
  INCONCLUSIVE. The rows each side lists must be the same, or it is BLOCKED: the two sides must do the same work.

## Tests

`latency.test.mjs`, four tests, two per method:

| Test | Passes when |
|---|---|
| `inbox.read answers in under 2 ms at p95 …` | `judgeLimit` reads PASS on the five round p95s at 2 ms. |
| `inbox.read is at least 10x faster than the same read with the projection tables' secondary indexes dropped` | Every round's unindexed p95 is at least 10x its indexed p95, and both list the same asks. |
| `sessions.read answers in under 2 ms at p95 …` | As for `inbox.read`. |
| `sessions.read is at least 10x faster …` | As for `inbox.read`, listing the same sessions. |

## The wrong program

No planted twin: the base is the wrong program for this clause. Its projection tables lack the indexes the issue
adds, so its indexed and unindexed reads run the same plans, and the 10x tests FAIL there (ratios 0.84 to 1.14). On
the base the 2 ms tests read INCONCLUSIVE on this machine, not FAIL: it was on battery with thermal state fair, and
`inbox.read`'s five p95s (1.93 to 2.51 ms) straddle the limit. `BASE-FAILURE.txt` holds the run.

## Run

The checkout built (`npm ci`, `npm run build --workspaces --if-present`, `cargo build -p deep-hook`), then, under a
timed grant:

```
node scripts/throttle.mjs timed --wait 30 -- node --test tests/acceptance/4395-redraft-ac1/latency.test.mjs
```

About a minute and a half. The hub gets a home of its own under `/tmp/dh4395a1-*`, removed afterwards, and is stopped
by its PID. An unbuilt checkout, a hub that doesn't start or a record seeded otherwise fails with BLOCKED. Off a
reference Mac in a fit state, the 2 ms tests read INCONCLUSIVE, never PASS.
