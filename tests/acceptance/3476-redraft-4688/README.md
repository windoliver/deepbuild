# #3476, criteria 1 to 3, blind redraft under #4609's timing rule

Written blind: this job saw no implementation of #3476 and none of the issue's own test folders. It read only:

- the issue's body (#3476), #4609's body (the rule a timing judge follows now), the three criteria with their IDs,
  and the bodies of #2365 (its first criterion defines the fixture) and #1515 (the index);
- in the export of `main` at 8bb1ff2e8: `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong
  programs, Failing on an assertion, Criteria to tests), `docs/parallel-proof.md` (12a), `AGENTS.md`, `GLOSSARY.md`;
  the record (`packages/record/src/index.ts`, `archive.ts`, `learned.ts`, `storage.ts`), the archive
  (`packages/archive/src/index.ts`), the evidence store's interface, the hub's archive pass
  (`packages/hub/src/core.ts`, the refresh after it), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`,
  `idleSince`, `fingerprint`), and other suites' conventions (#2365's heavy runs, #4291's #4609 redraft, #4689's
  counters plant, #1832's line form of a twin, #3590's `twins.json`).

Nothing here was run by this job: the export has no `node_modules` and no build, and the job may not run tests.

## How to run

From the repo root, with the repo's Node and `npm ci` done:

```sh
npx vitest run tests/acceptance/3476-redraft-4688/
```

`beforeAll` builds what the children load: each workspace package the archive, the record, the evidence store,
the asks core and the adapters depend on, in dependency order (`npm run build -w <package>`, 12 packages), and
`cargo build --locked --release -p deep-evidence`, the helper the archive pass scrubs through. Every measured run is
a child process (`probe.mjs`) that loads the built `packages/*/dist`, never a vitest transform.

## The surface

- `probe.mjs` opens a home's record (`openRecord`, with the shipped adapters' `transcriptReaders`, as the hub opens
  it), its evidence store, the asks core and the archive (`openArchive` over `shipped()`, `HOME` the test's home),
  and does one of: `archive` (one pass), `first-index` (`record.indexTranscripts()` on a session archived and never
  indexed), `refresh` (one archive pass, then `record.indexTranscripts()`, as `core.ts` runs the refresh after each
  pass). Only the refresh or the index is measured: wall time, the longest stretch a 5 ms timer went unserved, and
  the rise in resident memory (the larger of the timer's `rss()` samples over the start after a full GC, and how far
  the work raised `maxRSS`).
- **Bytes read** are counted at the boundary the record reads through: the evidence store the record is given is the
  real store behind a proxy that tallies, per hash, the bytes `chunks`, `read`, `unseal` and `verify` hand over while
  the refresh runs. The archive gets the plain store.
- **Messages put and commits** are counted at the SQLite driver (`better-sqlite3`, which the record doesn't own):
  each `INSERT`/`REPLACE` into a table whose schema says `USING fts5` adds its rows and the UTF-8 bytes of its string
  parameters to the open commit; an `INSERT` into `events` marks the commit that holds an event. A commit closes when
  an outermost `transaction()` returns, a statement runs outside a transaction, or `COMMIT` is executed. No table or
  statement of the index is named, so a merge base with other index statements is counted the same way.
- **The parts a pass added** are the parts of the session's copy after the pass that weren't parts of it before
  (the store's `get(sha).parts`, as the record's `copyParts` reads them). **The messages they hold** are the lines of
  those parts that the shipped transcript readers read as a turn with text, read after the refresh, uncounted.

## The fixture (#2365's first)

Written by `helpers.ts` (`grow`), this suite's own: a Claude Code transcript in whole turns of four lines (a typed
prompt, a Read call, its tool result of 20 to 60 kB of numbered code, an answer sized so tool results are 94% of a
turn), turn 50's tool result one line of 2,000,000 characters, written to 100,000,000 bytes or just past. Checked
before use: at least 100 MB, 93.5% to 95% tool results, a line of 2 MB or more. It is archived by one pass in a child.
For criteria 1 and 2 it is then indexed (the warm-up run of criterion 3) and gains 1,000,000 bytes more in whole
turns; each refresh run clones that home (`cp -cRp` on macOS, `cp -Rp` elsewhere). Synthetic text only.

## Criteria to tests (all in `refresh.test.ts`, run in this order, sharing the setup)

| ID | Test | Expected |
|---|---|---|
| `#3476.26ce7fad` | the first index: six runs (a warm-up and five) on clones of the archived, never indexed home; then the planted one-commit refresh | in every run each commit that puts more than one message holds at most 1,000,000 bytes of text; the event appended after the first commit that puts a message (`record.keep`, an `evidence.stored`) lands in a commit that puts none, with commits that put messages before and after it; resident memory rises by under 64,000,000 bytes, judged on the five; the planted run fails, its message naming `a commit holds <n> bytes of text in <m> messages` |
| `#3476.6ce45168` | the refresh after the pass: six runs on clones of the grown home; then the planted whole-copy refresh | in every run no byte is read outside the parts the pass added, at most their bytes are read, and the messages put equal the messages those parts hold; a failure names both counts; the planted run reads at least the whole copy and fails, its message naming `read <n> bytes` |
| `#3476.9936caa6` | the same six refreshes | within 1,000 ms, a resident memory rise under 64,000,000 bytes, and the longest unserved stretch of the 5 ms timer at most 50 ms, each judged on the five runs after the warm-up |

## Timing (#4609)

- Every limit is judged by `judgeLimit` from `scripts/benchmark.mjs`, imported, on five runs after a warm-up, each
  call given `loads` and `idle`.
- **Each run's `idle`** is `idleMark()` taken in the test process just before the run's child is spawned and
  `idleSince(mark)` just after it exits. The child opens a record of over 100 MB, so every run lasts well over 100 ms
  even when the refresh inside it takes less; the reading covers the run and the child's start around it, the work
  of this machine's other processes and the run's own included.
- **The load is pinned.** `helpers.ts`, on load and before `scripts/benchmark.mjs` is imported, sets the `node:os`
  module's `loadavg` to answer `2 × cores + 1` and calls `syncBuiltinESMExports()`; `os.cpus()` stays real. Each
  run's `loads` entry is read from it, so a judge that decides by the load reads every run loaded.
- **Verdicts.** FAIL fails the test. PASS passes. INCONCLUSIVE fails the test on a fit reference Mac with every run's
  `idle` at 1,000 or more, and is otherwise a skip whose message starts `INCONCLUSIVE`. Whether the machine is fit is
  the judge's own answer: one `judgeLimit` call on the same five `idle` readings, the same fingerprint, five runs of 0
  against a limit of 1, and loads of 0 beside them, so it asks the fingerprint and the cores only; PASS there and every
  `idle` at 1,000 or more is fit.
- **Criterion 1 holds no budget**; its counts are judged on any machine and never skipped. It asks the judge one more
  thing: whether the five runs whose reads it counted are runs the judge counts (their times against a limit twice the
  longest of them, which every run is within). On a fit reference Mac with a core or more idle over every run, an
  INCONCLUSIVE there fails the test; anywhere else that answer decides nothing.
- **What is timed** is the built TypeScript of the record and the evidence store (`dist`, from `tsc`); no Rust is
  timed. The one Rust helper the pass uses is built `--release`.
- **Wall time**, estimated, not run: the builds about 2 to 4 minutes when cached, the fixture and its first archive
  pass under a minute, seven first indexes of 100 MB about 10 to 40 seconds each, seven refresh children a few seconds
  each. About 6 to 10 minutes on a reference Mac; a cold `cargo` build of `deep-evidence` adds its own time.

## Wrong programs

- `twins/decides-by-load` (line form, `twins.json` names it for all three IDs): `judgeLimit` in
  `scripts/benchmark.mjs` takes a run as loaded when its one-minute load at start or end is at or above the core count
  and ignores `idle`. Under it, with the load planted above the cores, each test's own assertion on the verdict fails
  on a fit reference Mac with a core or more idle over every run.
- In the tests, as the criteria name them: the **one-commit refresh** (criterion 3) is the record's own refresh with
  the ledger held in one transaction from its start to its end (`BEGIN IMMEDIATE` before, `COMMIT` after), so the
  session and the event land in one commit; the **whole-copy refresh** (criterion 1) reads every part of the copy
  through the record's store, then runs the record's refresh. Each must fail the criterion's own check with the
  message the criterion names.

## Readings where the issue leaves a choice

- **MB** is 1,000,000 bytes, as #2365's suite counts; the bound is 1,000,000 bytes of text, the 64 MB limits are
  64,000,000 bytes.
- **The text a commit holds** is the bytes of the strings the commit inserts into the index (the folded text, for
  this index). A commit that puts one message may hold that message whole, even past the bound: #2365's fixture has a
  tool result of 2 MB, and one message is the least a commit can put. A commit of two or more messages over the bound
  fails.
- **Committed between two of them** is: the event's commit puts no message, and commits that put messages come both
  before it and after it.
- **Reads only the parts that pass added** is: every byte the record takes from the store during the refresh is from
  those parts, and no more bytes than they hold. **Puts only the messages they hold** is: the rows put equal the turns
  with text the shipped readers find in those parts (none of the fixture's new lines changes an earlier message).
- **The refresh** is `record.indexTranscripts()` after `archive.pass()` in a process that opened the record as the hub
  does, timed alone; the pass before it is not timed.

## Not proven here

- "On the merge base it reads the whole copy and puts every message again, and this test fails" is the before lane's
  run, not something this suite can show on its own checkout.
- The `idle` window includes the child's start and the record's open, not the refresh alone, because the refresh of
  1 MB can take under 100 ms.
- The memory rise misses a peak no 5 ms sample sees and that doesn't raise the process's lifetime maximum.
