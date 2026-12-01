# #4034 acceptance: compaction of the record's file and a sweep of orphan evidence, losing no event and no cited file

Written blind from the issue (#4034 as `gh issue view 4034` printed it on 2026-12-01: Scope, Fields, Design line, four
checkbox criteria and Proof; no comments), the design (`node scripts/design-section.mjs --issue 4034`: Numbers version 0
has to hold; One hub per user, a tiny hook client, and extensions in-process), `AGENTS.md` and the base `5522cf282`
(origin/main). No implementation was seen, and the oracle tests the Proof links were not read. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

At the base I read, for their surfaces: `packages/record/src` (`index.ts`: `openRecord`, `RecordStore`, the events
table and its append-only triggers, `raw`; `storage.ts`: `fileStorage`, `recordSize`, the 64 MiB `journal_size_limit`;
`projections.ts`: the projection tables, `readings` and `cites`), `packages/evidence/src/index.ts` (`openEvidenceStore`,
`retain`, `expiring`, `RETENTION_MS`, the `now` option), `packages/hub/src/retention.ts`, `evidence-access.ts`,
`hub-control.ts`, `server.ts` (the method allow-list, `DEEP_HUB_TEST_CLOCK`), `client.ts`, `paths.ts` (`rootOf`,
`deepHook`), `packages/extension-host/src/series.ts` (`citedEvidence`), the event schemas and fixtures of
`decision.created@1`, `claim.made@3` and `ask.created@6`, `scripts/proof-change.mjs` (criterion IDs),
`scripts/lanes-lists.mjs` and `scripts/alone-lint.mjs` (`lane.json`), and the suites `3440`, `20`, `1294` and `1431` for
their conventions.

## Run

Node 24, the checkout built (`npm ci && npm run build --workspaces`) and deep-hook built (`cargo build -p deep-hook`):
the hub the sweep tests start runs deep-hook from this checkout's `target/`, and `compactor.mjs` imports the record
package's built entry.

```sh
npx vitest run tests/acceptance/4034 --no-file-parallelism
```

About 11 s on the base, a minute or two once compaction exists. Every test works in a temp folder of its own,
`deep-4034-*` under the OS temp folder, removed after the test with its files. `compaction.test.ts` holds a `ledger.db`
of about 530 MB, and `kill.test.ts` one of about 380 MB (about 260 MB of events), each with what its compaction writes
beside it: under 1.5 GB on disk at once, run one file at a time. The processes the suite starts (the compacting process
and each hub) are stopped by their own PIDs.

## Requirement, check, proof

| Criterion | Test | Passes when | Wrong program |
|---|---|---|---|
| `#4034.b97c1d62` after inserting and deleting 500 MB of projection/retention rows in a fixture `ledger.db`, compaction shrinks `.db` + `-wal` by at least 80% of `dead_bytes`, every append-only event and tip `seq` bit-identical | `compaction.test.ts` | A record file is written through `openRecord` with 2,001 events (a `session.start` and 2,000 `tool.after` of 4,000 characters each). With the record closed, 125,000 rows of 4,000 bytes, 500,000,000 bytes, are inserted into its `readings` projection table and deleted. The record is reopened. `storage().dead_bytes` equals `freelist_count * page_size` read on the file, and is at least 500,000,000 (else BLOCKED). After `compact()`, the bytes of `<path>` plus `<path>-wal` (by `stat`) are at least `0.8 × dead_bytes` fewer than before; every row of `events` (every column, read with exact integers, in `log_pos` order) has the same digest as before; the count, the tip (the newest `log_pos` and its `seq`) and `max(seq)` are unchanged | the merge base (no `storage()`, no `compact()`); a compaction that only checkpoints, planted in a throwaway stand-in |
| `#4034.31adedf3` an orphan evidence blob nothing cites, past retention, is removed by sweep; a cited one of the same age is preserved byte-for-byte | `sweep.test.ts` | On a fresh home, four evidence files are stored on the store's clock at T0 (2026-10-01): an orphan, one a `decision.created` cites, one a `claim.made` cites and one an open ask's `ask.created` cites, each citing it in the event's `evidence` list. Each file's mtime is set to T0. A hub (`deep hub run`) starts on that home with its clock at T0 + 31 days and is asked `hub.maintain`; it answers with no refusal and is stopped. The orphan's file is gone; each cited file is on disk with its stored bytes, and the evidence store reads it back byte-for-byte; the ask was still open (else BLOCKED) | the merge base (no `hub.maintain`; its retention at start removes the claim- and ask-cited files); twin `sweeps-by-mtime` |
| `#4034.7894c2d7` killing the process mid-compaction leaves a valid, readable `ledger.db`, 0 committed events lost on restart | `kill.test.ts`, `compactor.mjs` | A record file with 30,001 events (8,000 characters each) and 100 MB of projection rows inserted and deleted. A second Node process (`compactor.mjs`) opens it with `openRecord`, appends 20 small events one after another, printing `committed <id>` once each append resolves, stops appending, then prints `compacting` and calls `compact()`. Once compaction touches the record's files, seen as the first change, through a watch on the folder, to the size or mtime of a file there other than `-shm` (or a file added or removed) since `compacting` (its `wal_checkpoint(TRUNCATE)` resets `-wal` at the start), and compaction not finished (else BLOCKED), the test kills it by its PID with SIGKILL. The record then reopens through `openRecord` (the restart); `SELECT integrity_check FROM pragma_integrity_check` gives `ok`; every event the fixture held has the same digest of every column, and every event the process said it committed is there | the merge base (no `compact()`) |
| `#4034.b401eb12` planted: a sweeper that deletes evidence solely by mtime without checking decision/claim references fails criterion 2 | `mtime.test.ts` | As `sweep.test.ts`, with an uncited file and one each that a decision and a claim cite, stored at T0; the uncited file's mtime is T0, the cited ones' 400 days before T0. After `hub.maintain` at T0 + 31 days, the uncited file is gone (else BLOCKED: the sweep didn't run) and both cited files are there byte-for-byte, on disk and through the store | twin `sweeps-by-mtime`, which `twins.json` also names for criterion 2; the merge base |

Every failure message names what it measured: the sizes before and after and `dead_bytes`; the event that differs; the
counts of events lost; the hash of the file that went. `BASE-FAILURE.txt` has each test's failure on the base.

## Surfaces

What exists at the base and is used as it is:

- `openRecord({ path, now, evidence? })`, `RecordStore.append`, `raw` and `close`, `ulid` (`packages/record/src/index.ts`,
  `@deepbuild/record`).
- `openEvidenceStore({ root, now, readOnly? })`, a writer's `put`, `read` (`packages/evidence/src/index.ts`).
- `deep hub run` (`packages/cli/dist/main.js`) on a home whose root is `<home>/.deepbuild` (`ledger.db`, `evidence/`,
  `hub.sock`, `control.token`), its clock set by `DEEP_HUB_TEST_CLOCK`; its socket's line protocol as the CLI speaks it
  (hello, `{ hello: 'cli', token }`, then `{ id, method, params }`), as `tests/acceptance/1294` drives it.
- The files: `<path>` and `<path>-wal` by `stat`; the evidence store's file for a hash, `evidence/<2 hex>/<rest>…`.
- `better-sqlite3`, read-only, for what the tests read of the file themselves: `freelist_count`, `page_size` and the
  `events` rows.

What the implementer builds, exactly:

- **`RecordStore.storage()`**, on the store `openRecord` returns (`packages/record/src/index.ts`, `@deepbuild/record`),
  with its type exported from that entry:

  ```ts
  /** The record's file as the hub's storage reading counts it (#4034), all in bytes. */
  export interface RecordStorage {
    /** The log's file, `path`. */
    ledger_bytes: number;
    /** Its free pages: `freelist_count * page_size`. */
    dead_bytes: number;
    /** Its write-ahead file, `${path}-wal`. */
    wal_bytes: number;
  }
  // on RecordStore:
  storage(): Promise<RecordStorage>;
  ```

  The test checks only `dead_bytes`, against `freelist_count * page_size` read on the file while nothing writes. The
  hub's reading takes its `ledger_bytes`, `dead_bytes` and `wal_bytes` from here.
- **`RecordStore.compact()`**, on the same store:

  ```ts
  /**
   * Compacts the record's file under its writer (#4034): appends already queued land first and appends made meanwhile
   * wait; `PRAGMA wal_checkpoint(TRUNCATE)`, `VACUUM`, and a checkpoint that resets the write-ahead file again; the
   * event count and the tip seq read before and after must match, or it rejects. Resolves once it is done.
   */
  compact(): Promise<unknown>;
  ```

  The tests await it and read nothing it returns. It must be crash-safe: a process killed anywhere inside it leaves a
  file that `openRecord` reopens with every committed event. A compaction whose `-wal` keeps the vacuumed copy after it
  resolves fails `compaction.test.ts`, which counts `-wal` bytes.
- **`hub.maintain`**, a method of the hub's socket served to the `cli` role (the control token): the issue's on-demand
  maintenance action. Params `{}`. It runs the record's `compact()` and the evidence sweep, and answers once both are
  done with a result (any object; the tests read only that the reply is no refusal). The app's Settings button and the
  idle trigger call the same action; neither is tested here.
- **The sweep** that `hub.maintain` runs removes each evidence file past retention (30 days after it was stored, on the
  hub's clock) that no decision, claim or open ask cites, and never one that any of them cites; "cites" here is the
  hash in the `evidence` list of a `decision.created`, a `claim.made`, or the `ask.created` of an ask that is open.
  What the base's retention keeps it keeps too. No path that deletes evidence may delete a file a decision, claim or open
  ask cites: the hub's retention pass at start, which runs before `hub.maintain` in both sweep tests, removes the claim-
  and ask-cited files on the base.

No `plant` option is asked for: the twin is the shipped code with its lines replaced (`twins/README.md`).

## The fixture rows (criterion 1)

"Temporary projection/retention rows" are rows of the record's `readings` projection table, written into the fixture's
`ledger.db` through SQLite with the record closed and then deleted. `readings` is a projection the record keeps beside
the log (the newest value of each reading), so its rows are replaceable by design and are not the append-only `events`,
which triggers keep from being updated or deleted; its primary key is the short reading name, so 4,000-byte values fill
overflow pages and the index stays small. The rows are named `scratch.4034.<n>`, so none can be taken for a real
reading. Deleting them leaves about 517 MB of free pages, `dead_bytes`. The fixture is written under the OS temp folder
in the test and never committed.

## The compacting process (criterion 3)

`compactor.mjs` is run as `node tests/acceptance/4034/compactor.mjs <path> <session>`. It opens the record with
`openRecord` from `@deepbuild/record` (the built entry), as the hub does. With no `compact()` it prints `no compact` and
exits 3. Otherwise it appends 20 `tool.after` events of the fixture's session, each after the last resolved, printing
`committed <id>` once each has; then it stops appending, prints `compacting` and calls `compact()`, printing
`compacted` if that ever resolves. An append that rejects prints `append failed …` and stops the appends. The test
waits for no time: it snapshots the sizes of the files in the record's folder when the process says `compacting`,
watches the folder (`fs.watch`), and kills the process at the first change after which a file there other than `-shm`
differs in size or mtime, or a file was added or removed. Nothing else writes the folder then, so that is compaction
starting: its `wal_checkpoint(TRUNCATE)` resets the `-wal` the 20 appends left, before the long `VACUUM`, whose copy
SQLite builds in an unlinked temp file outside the folder. A plain `VACUUM` of its 260 MB of events took about 3 s on the Mac this was drafted on (1-minute
load 18 from other sessions). A compaction that resolved before the kill, or the process ending first, is BLOCKED, not
a pass. No event is appended while compaction runs, so "committed" is every event whose append resolved before it.

## Planted programs

`twins.json` names `sweeps-by-mtime` for criteria 2 and 4, and `twins/README.md` says what it breaks, the file its lines
change and the assertion it fails at. Its `lines.json` is the implementer's to add once the lines it replaces exist.

## How the tests were checked

On the base, all four fail at the assertion named (`BASE-FAILURE.txt`). No product file of the repository was edited.
For criteria 1 and 3 a stand-in fix, `storage()` and `compact()` patched onto the open store by a throwaway copy of the
test and of `compactor.mjs` (a second connection running `wal_checkpoint(TRUNCATE)`, `VACUUM`, `wal_checkpoint(TRUNCATE)`),
passed both tests; the same stand-in without `VACUUM` failed `compaction.test.ts` at its shrink assertion. For criteria 2
and 4 the base hub was run on the same home without `hub.maintain`: its retention at start removed the orphan, kept the
decision-cited file, removed the claim- and ask-cited files, and left the ask open. The throwaways aren't kept and prove
nothing about the real change.

## Not named by the issue, so assumed

- **"Running compaction"**: `RecordStore.compact()` above, in the process that holds the record's writer.
- **`dead_bytes`**: as the Scope defines it, `freelist_count * page_size`, read through `storage()` before compaction.
- **"The on-disk `.db` + `-wal` size"**: the bytes of `<path>` and `<path>-wal` by `stat`, before `compact()` and after
  it resolves. "Shrinks by at least 80% of `dead_bytes`": before minus after `>= 0.8 × dead_bytes`.
- **"500 MB"**: 500,000,000 bytes of row values; the test asks that `dead_bytes` is at least that, else BLOCKED.
- **"Every append-only event … bit-identical"**: every column of every `events` row, integers read exactly, digested
  with SHA-256, in `log_pos` order. **"Tip `seq`"**: the `seq` of the event with the highest `log_pos`, and
  `max(seq)`; both unchanged.
- **"An orphan evidence blob"**: an evidence file the store holds that no event cites. **"Past retention"**: stored 31
  days before the sweep, on the store's and the hub's clocks; both files' mtimes say the same age.
- **"Cited by a decision, claim or ask"**: in the `evidence` list of a `decision.created`, a `claim.made` and an open
  ask's `ask.created`, all appended by the core (the Fields' "open ask"). The schemas allow that list on every event.
- **"Removed by sweep"**: the file is gone from `evidence/` after `hub.maintain` answers. **"Preserved
  byte-for-byte"**: the file on disk holds the bytes stored, and the store's `read` returns them.
- **"Killing the process mid-compaction"**: SIGKILL to the process that opened the record and is inside `compact()`,
  once compaction first changes a file in the record's folder. **"On restart"**: `openRecord` on the same path. **"Valid, readable"**: it opens, and
  `integrity_check` says `ok`. **"0 lost committed events"**: every event in the log before the process started and
  every event whose append resolved in it is there; the fixture's are unchanged.
- **"A sweeper that deletes … solely by mtime"**: `sweeps-by-mtime` (`twins/README.md`). The criterion's own test is
  criterion 2's assertion on decision- and claim-cited files whose mtimes are past retention.

## Not covered here

- The hub reading's `storage` object (`ledger_bytes`, `dead_bytes`, `wal_bytes`, `evidence_bytes`, `orphan_bytes`,
  `last_compacted_at`) in the hub's health reading: no criterion reads it. Only the record's `dead_bytes` is checked.
- The app's Settings button, and the automatic idle trigger at 256 MB or 30% of `ledger.db`: no criterion names them.
- Online incremental auto-vacuum, and how long hub writes wait while compaction runs.
- The design line the issue adds to docs/technical-design.md has no criterion.
- The oracle tests the Proof links (#136's lane) were not read or run.
- Linux wasn't run; nothing here is macOS-only.

## Lanes

`lane.json` runs the folder alone (`shared:` the disk and the hub's deep-hook build): two files hold ledgers of hundreds
of MB and their compactions' copies, and two start a hub. `compaction.test.ts` and `kill.test.ts` are listed as slow. No
test judges a time.

## Files

- `compaction.test.ts`, `sweep.test.ts`, `kill.test.ts`, `mtime.test.ts`: one tagged test each, no subtests.
- `helpers.ts`: the criteria's IDs, the temp folders and their cleanup, the fixture log and rows, the file sizes and
  digests, the compacting process, the home, its evidence and citing events, and the hub's start, stop and socket call.
- `compactor.mjs`: the process killed mid-compaction.
- `twins.json`, `twins/README.md`: the planted wrong program.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.

No fixture holds a secret or personal data; every path is a temp folder's.
