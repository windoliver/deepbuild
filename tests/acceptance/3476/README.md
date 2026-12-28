# Acceptance tests for #3476: the archive's text index costs what a session gained

Written first and blind, from issue #3476 (its text on 2026-11-30: the problem, Scope, the nine acceptance criteria and
Proof), the design sections it links and the base commit `91f756592ce521baf526015ce5dd0047ba37b5bd`, by a job that never
saw an implementation: no other worktree, branch or pull request was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

**Nothing here was run.** This job may not build, install or run tests on its machine. Every result below is a reading
of the base's code, never a PASS. See Unrun.

## What this job read

- The issue, live (`gh issue view 3476`). Criterion IDs are computed at load from the checkboxes' words (`criteria.ts`),
  as `scripts/proof-change.mjs` computes them.
- `AGENTS.md`, and `node scripts/design-section.mjs --issue 3476`: the `archive` row of First-party extensions, One event
  log with tables built from it, Numbers version 0 has to hold (Every task carries its own budgets; The reference Macs).
- At the base: `packages/record/src/archive.ts` (the index's tables and statements, `refreshIndex`, `findMessages`),
  `packages/record/src/learned.ts` (`copyMessages`, `streamTranscript`, `placingTranscript`),
  `packages/record/src/index.ts` (`openRecord`, `openRecordReader`, `indexTranscripts`, `findMessages`, `transcript`,
  `raw`, `read`), `packages/record/test/archive.test.ts`, `packages/hub/src/core.ts` (the pass and the refresh after it),
  `packages/evidence/src/index.ts` (`get`, `read`, `chunks`, parts), `packages/archive/src/index.ts` (how a grown
  transcript's copy gains parts, `transcript.archived@4`), `benchmarks/budgets.json`, `benchmarks/archive-growth.mjs`,
  `scripts/benchmark.mjs` (`judgeLimit`, `validateBudgets`, a task's report), `scripts/lanes-lists.mjs` (lane files).
- Suites, for conventions and tools: `tests/acceptance/2365` (its first fixture `probe/fixture.mjs`, reused and not
  copied; the measured child and the judge), `tests/acceptance/1515` (its world, its queries, `deep_search` and
  `deep find`, imported and not copied), `tests/acceptance/20` (transcripts as Claude Code writes them).

## How to run

With the repo's Node, from the repo root. The default files load the packages from source and need no build.

```sh
npm ci
# the default suite (AC1, AC3, AC4, AC5, AC7 at a small size; a few minutes)
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/3476/gain.test.ts tests/acceptance/3476/commits.test.ts tests/acceptance/3476/rewrite.test.ts tests/acceptance/3476/partway.test.ts tests/acceptance/3476/idle.test.ts
# the rest needs the build: the children load packages/*/dist, the hubs run packages/cli/dist/main.js
npm run build --workspaces
# AC1 and AC2 on #2365's first fixture (100 MB + 1 MB), AC3 on its first index; about 3 GB of free disk
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/3476/heavy/gain.test.ts tests/acceptance/3476/heavy/first.test.ts
# AC8 and AC9: the budgets file and the perf tasks, each run once
node node_modules/vitest/vitest.mjs run tests/acceptance/3476/heavy/budgets.test.ts
# AC6: #1515's queries, through real hubs
node node_modules/vitest/vitest.mjs run tests/acceptance/3476/suite.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/3476/tsconfig.json
```

`lane.json` says how the lanes run the folder: alone, `heavy/gain.test.ts` and `heavy/first.test.ts` timed,
`heavy/budgets.test.ts`, `suite.test.ts` and `golden.test.ts` slow.

**The merge base's hits (AC6).** `fixtures/base-hits.json` doesn't exist yet: this job couldn't run the base. It is
recorded once, on the base commit with the base's code and build, and never again (AGENTS.md: never re-record goldens):

```sh
DH3476_GOLDEN=write node node_modules/vitest/vitest.mjs run tests/acceptance/3476/golden.test.ts
```

The recorder refuses unless `packages/`, `crates/` and `adapters/` are the base's, committed or not. Until the file
exists, the comparison with the merge base is BLOCKED and fails; the two other AC6 tests don't need it.

**Safety.** Every folder is under `/tmp/dh3476-*`, or `/tmp/dh1515-*` for `suite.test.ts`, and removed after its file.
`HOME` is a temp folder for the process and every child; the agent's `CLAUDE*`, `CODEX*`, `DEEP_*` and `AI_AGENT`
variables are removed first. All text is synthetic. No network. Processes are the measured children and `ps`, each
awaited, and #1515's hubs, stopped by PID by its own cleanup.

## The surface under test

Only what the issue, the design and the base name:

- `record.indexTranscripts()`: the refresh, as the hub runs it after each archive pass.
- `record.findMessages`, `openRecordReader(...).findMessages`, and `deep_search` and `deep find` through #1515's world.
- The archive's pass (`openArchive(...).pass()`), which makes the copies and their parts; `record.transcript(session)`
  and `record.read`, for what a copy holds and its parts (`transcript.archived`'s `evidence` and `parts`).
- The evidence store the record is opened with. The tests hand the record a wrapper of it that counts the bytes every
  call returns, whatever the call: a `Uint8Array`, a promise of one, or an async iterable of them (`countingReads`).
  The archive gets the store unwrapped, so only the record's reads are counted.
- The ledger's index tables the issue names, through a read-only connection of the test's own:
  `archive_messages` (its rows per `session`, by `rowid`), `archive_sessions` and `archive_text` (row counts), and
  `PRAGMA data_version`, which moves when another connection commits.

## What the tests assume, where the base exposes no seam

Each is the least this job could assume. If an implementation meets the criterion and breaks one, that is a dispute
for a redraft, not an edit.

1. **A commit is seen as a turn of the event loop.** Nothing at the base tells a test when the refresh commits. A
   watcher (`watchRows`) reads the session's row count from its own read-only connection once per turn of the event
   loop (a `setImmediate` chain), when `data_version` moved. Rows that appear between two looks count as one commit.
   So a refresh that makes two commits with no turn of the loop between them is read as one commit of their sum.
   The issue asks that "the log's own appends go between commits", and an append reaches the hub through its socket,
   so a turn between commits is what the criterion needs anyway.
2. **Rows go in the transcript's order.** The watcher sees counts, not which messages. A session holding `r` rows is
   read as holding its first `r` messages (the Scope's "read from its transcript for the rest"). A commit's text is the
   UTF-8 bytes of the messages it added, as `record.transcript` gives their text; the fixtures are ASCII, so bytes,
   characters and folded text agree.
3. **The bound is 1 MB = 1,000,000 bytes**, as #2365's and #20's tests and `benchmarks/budgets.json` count a megabyte.
   A commit over the bound that holds one message alone passes: a message can't be split, and #2365's fixture has a
   tool result of 2 MB.
4. **A row that was put again has a new `rowid`.** "Puts only the messages they hold" is read from `archive_messages`:
   the rows the session had before the refresh are all still there, and the new rows are as many as the added parts
   hold messages. Another session is indexed after the long one first, so the base's drop-and-put-again gives the long
   session new row IDs and is seen. A refresh that put every old message again under its old `rowid` would not be seen
   by the rows; it would have to read the whole copy, and the bytes read catch that.
5. **The refresh reads copies through the store the record was opened with.** A refresh that indexed messages and
   read no byte through it is BLOCKED (the count can't be trusted), never passed. Opening or `get` is no read.
6. **What the pass added is the newest `transcript.archived` event's `parts` after the ones the event before listed**
   (`data.parts`, or `data.evidence` alone when it has none), each part's size from the store's `get`.
7. **The planted programs use the base's tables and statements**, which the issue cites (`archive.ts:22`, `:50-51`) and
   its own readings used: `archive_text(folded)` keyed by `archive_messages.id`, `archive_messages(session, n)`,
   `archive_sessions(session, transcript)` (`probe/index-rows.mjs`). Each plants its rows in a ledger the real refresh
   never wrote, and where a search judges them it is this suite's own search over those same columns (`indexSearch`),
   never the implementation's reading rows it didn't write. So a planted test holds whatever shape the implementation
   gives the tables. The real refresh is judged only through the surfaces above.
8. **A search made "between two commits"** is one made in the turn the watcher first sees the session part way
   (some rows, not all), through the record and through a read-only reader. With rule 2, "a word that is only in a
   message the index doesn't hold yet" is the last message's own word.
9. **An event "committed between two of them"** is a `session.start` appended when the watcher first sees rows of
   the session; the index must hold some and not all of the session's messages when the event is first in `events`, as
   a read-only connection sees it, and the refresh must still be running.
10. **AC6's second step** is made as the archive records a gain: with the hub stopped, the session's copy becomes the
    join of its first copy and a new part (`put({ parts })`), linked by a `transcript.archived@4` event. The session is
    #1515's E1, and its three gained messages hold every word #1515's suite asks for. "Indexed in two steps" is read
    from `archive_messages`: the session's rows after the first start, then that many and three more after the second.
11. **"Every query in #1515's suite"** is the queries its tests make: `deep_search` for the error string from repo A and
    from repo B and for its agent, changed, whose and common words from repo A; `deep find` for the error string,
    `--file src/retry.ts`, part of a word, the Greek and the Chinese query and the common word, every page.
12. **AC8's names.** The issue doesn't name the two fields. "The perf task's record" is read as the new task's report,
    the last line of JSON its run prints (`scripts/benchmark.mjs`). It holds the indexed text's bytes when a whole
    number above 0 sits under a path that says `text` and `byte`, and the index's bytes when one sits under a path that
    says `index` and `byte` whose own key doesn't say `text` (`indexBytes` and `textBytes`, `index.bytes` and
    `index.textBytes`, and the like).
13. **The measured refresh runs in a process of its own** (`probe/refresh.mjs`, as #2365's measured pass): the record
    and the store opened on the hub's folder, then `indexTranscripts()`, after the pass ran in another process. Its rise
    in resident memory is read as #2365's repaired probe reads it: the larger of what the child's own 5 ms samples rose
    above its start after a full GC, what the run added to the process's lifetime maximum, and what `ps` saw from
    outside above its own first reading.

## Criteria → tests

| Criterion | Tests | Runs in |
|---|---|---|
| AC1 the refresh reads only the added parts and puts only their messages; the whole-reading refresh fails naming the bytes read | `gain.test.ts` (600 messages gain 40); `heavy/gain.test.ts` (#2365's first fixture, six refreshes, and the planted `probe/planted-whole.mjs`) | default; timed |
| AC2 within 1 s, under 64 MB more resident memory, a 5 ms timer served every 50 ms | `heavy/gain.test.ts`: five refreshes after a warm-up, by the perf lane's `judgeLimit` | timed |
| AC3 commits of at most the bound, an event between two of them, under 64 MB; the one-commit refresh fails naming the commit's size | `commits.test.ts` (3.2 MB of text); `heavy/first.test.ts` (the 100 MB transcript, six first indexes, memory by `judgeLimit`, and the planted `probe/planted-one-commit.mjs`) | default; timed |
| AC4 a rewritten transcript is indexed again from its start; the tail-adding refresh fails naming the first message that differs | `rewrite.test.ts` | default |
| AC5 a search between two commits finds what the index doesn't hold yet; the search that takes a part as whole fails naming the message | `partway.test.ts` | default |
| AC6 #1515's queries return the merge base's hits with one session indexed in two steps, and the same after the index is deleted and built again | `suite.test.ts`; `golden.test.ts` records the merge base's side | slow |
| AC7 a second refresh with no new copy reads nothing and writes nothing | `idle.test.ts` | default |
| AC8 the perf task's record holds the index's bytes and the indexed text's bytes | `heavy/budgets.test.ts` | slow |
| AC9 a new perf task holds AC2's refresh; the reading tasks that search stay within their limits | `heavy/budgets.test.ts`: the budgets file against the merge base's, and each task runs. The comparison itself is the preflight's perf lane | slow + preflight |

## The planted programs

Each is a wrong program this suite supplies; its test passes when the criterion's own check rejects it with the detail
the criterion names. Each holds at the base too, since it tests the check.

- **Reads the copy whole** (AC1; `planted.ts` `wholeReadingRefresh`, `probe/planted-whole.mjs`): the real refresh, after
  reading every newest copy whole through the record's store. Rejected with `the refresh read <n> bytes from the
  store, where the parts the pass added hold <m>`, and `<n>` is at least the copy's size.
- **One commit** (AC3; `oneCommitRefresh`, `probe/planted-one-commit.mjs`): puts every message of the session and its
  `archive_sessions` row in one transaction. Rejected with `a commit held <size> MB of text (messages 1 to N of N),
  over the bound of 1.00 MB`.
- **Adds the tail to the old rows** (AC4; `tailAppendingRefresh`): keeps the rows of the old copy and puts the new
  copy's messages after the count it holds. Rejected with `the index first differs from the newest copy at message m6`:
  the rewrite leaves the first five messages as they were.
- **Takes a part-indexed session as whole** (AC5; `indexSearch({ takesPartAsWhole: true })`): trusts the index for any
  session that has rows. Rejected with `with 400 of 600 messages indexed, a search for "tok000600end" missed message
  m600`. The same search without the fault passes the same check on the same rows.

## Expected at the base (read, not run)

- `gain.test.ts`: the first test fails, naming both counts: the refresh read the whole copy's bytes where the pass
  added about 50 kB, and put 640 messages where the added parts hold 40 (600 of 600 rows dropped and put again). The
  planted test passes.
- `commits.test.ts`: the first test fails with `a commit held 3.2x MB of text (messages 1 to 1600 of 1600)`; the second
  fails: the event is in the log only once all 1,600 messages are (the base's one commit); the planted test passes.
- `rewrite.test.ts`: both pass. The base indexes a changed copy again whole; the test guards a refresh by parts.
- `partway.test.ts`: the first fails with `no search could be made between two commits: the index held 1600 of the
  session's 1600 messages`; the planted test passes.
- `idle.test.ts`: passes. The base's second refresh finds no stale session.
- `heavy/gain.test.ts`: AC1 fails naming both counts (about 100 MB read, every message put again); AC2 fails or is
  INCONCLUSIVE (the issue's reading: 28 s on a loaded Mac); the planted test passes.
- `heavy/first.test.ts`: the commits and the event fail as in `commits.test.ts`; memory fails or is INCONCLUSIVE.
- `heavy/budgets.test.ts`: fails: the merge base's budgets have no task naming #3476.
- `suite.test.ts`: the first and third tests pass at the base; the second is BLOCKED until the hits are recorded.

## Unrun, and gaps

- **Nothing was run**: no `npm ci`, no build, no vitest, no `tsc`, no benchmark. `node --check` passed on the four
  `probe/*.mjs` files; `node scripts/repo-rules.mjs` was run on the tree. The TypeScript was never type-checked.
- **`fixtures/base-hits.json` is not recorded.** Until someone runs the recorder on the base, AC6's "the hits the merge
  base returns" is BLOCKED. Who runs it is the caller's call; the implementer must not record it on changed code.
- **AC2, and AC3's memory, off a reference Mac** read INCONCLUSIVE, which fails the test as not a pass (design: The
  reference Macs). Only the counts (bytes read, rows put, commits, the event's place) are judged on any machine.
- **AC9's comparison with the merge base** is the preflight's perf lane's (`judgeTask`) on a reference Mac. The test
  checks the budgets file and that each task runs; whether the new task "holds the second criterion's refresh" is read
  from its naming #3476, not measured here.
- **Scope's "no step holds a whole session's messages in memory"** is held only through the two memory limits (AC2, and
  AC3's on the first index), so only on a reference Mac.
- **A message the new lines changed** (Scope: "but for a message the new lines changed") has no test: every fixture
  gains whole new messages, so the refresh has no reason to read or put an old one.
- **The read counter** sees reads made through the store object the record was given. A read of the evidence folder
  by another path, in a worker or a child, is invisible to it (rule 5 blocks the case where nothing at all is seen).
- **The watcher** can't tell two commits in one turn of the loop from one (rule 1), and reads counts, not which rows
  (rule 2).
- **The planted programs at 100 MB** hold the whole session in memory, as their fault needs; they are never timed.
