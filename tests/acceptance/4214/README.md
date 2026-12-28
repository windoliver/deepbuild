# Acceptance tests for #4214: a change in the hub's world plays no kept call again

Written first, blind, from issue #4214 as it reads on December 5, 2026 (its opening table, scope, four acceptance
criteria, Proof and `Runs on:` lines), the design sections it links (`node scripts/design-section.mjs --issue 4214`:
The canvas core, Bound value, Admission and latch, and Dirty classes and content key beside them), and base commit
`c228d141b` (`origin/main`, "Merge pull request #4886"), by a job that never saw an implementation of #4214. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-idle-session-end.test.mjs` | AC1 `#4214.2de84b58` | one canvas core, 800 shows on four documents, five warm reads, an idle session's start and end, the first read after it |
| `ac2-bound-reading.test.mjs` | AC2 `#4214.7ac14c3d` | the same 800 shows, then a new value of the reading document 2 binds, then a `revisions` read of document 2 |
| `ac3-bounded-core.test.mjs` | AC3 `#4214.b9df09dd` | 3,200 shows of the four six-item documents; after show 50 and after show 3,200 an idle session starts and ends, a read follows, and the core's resident memory and footprint are read; then the issue's ten world changes, each followed by a read |
| `ac4-planted-core.test.mjs` | AC4 `#4214.5cbc6a16` | four documents shown twice, one binding a reading that then takes two new values, each followed by a read, a query, a render-back and a show of that document; every reply against #3262's reference as redrafted for #4212 |
| `core.mjs` | | drives `deep-show canvas` one line at a time and times each answer; the documents, world and calls; the memory readings |
| `judge.mjs` | | the judges of AC1 to AC3 |
| `twins.json`, `twins/keeps-hub-on-a-bound-reading/lines.json` | AC4 | the planted core |
| `lane.json` | | the folder runs alone; AC1 to AC3 are timed; every file is slow |
| `BASE-FAILURE.txt` | | each file run at the base, and the planted core |

The documents, the world and the calls are those of the issue's own harness (`e2-kept-calls.mjs`, `e3-triggers.mjs`,
`lib.mjs` in `reports/tla-canvas-performance-2026-12-01/harness/`, which writes out #3262's script and
`packages/hub/src/canvas.ts`'s `shape` and `showCall`), copied into `core.mjs`: six-item 2D documents (a backdrop,
three bars, a title, a caption) on one panel, each `deep_show` asking for `issues` and `pixels`, a bar's width moving
with each show so every show presents a new revision. Document 2 binds `reading:01JB3000000000000000000001` to its
caption; document 3 names `ask:01JB3000000000000000000003` in its description.

## How to run

```sh
npm ci --ignore-scripts
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
cargo build --locked --bin deep-show
node --test tests/acceptance/4214/ac1-idle-session-end.test.mjs
node --test tests/acceptance/4214/ac2-bound-reading.test.mjs
node --test tests/acceptance/4214/ac3-bounded-core.test.mjs
node --test tests/acceptance/4214/ac4-planted-core.test.mjs
```

One file at a time: three of them read times or memory. Each builds `deep-show` itself (`../3262/side.mjs`
`showBinary`) unless `DEEP_BIN_DIR` names the folder of a built one. Temporary folders are `/tmp/dh4214-*` and
`/tmp/dh3262r-*`, removed after; every process is stopped by its PID. Nothing uses the network. `footprint` is
macOS's (`/usr/bin/footprint`).

## The surface under test

- **The side**, `deep-show canvas`, as `packages/hub/src/canvas.ts` drives it: `{"world": {...}}` and `{"call": {...}}`
  lines in, one answer line each. A time is the wall time from writing a line to reading its answer, as the issue's
  harness reads it.
- **`held`** is not read: "800 kept calls" are the 800 shows the test sent, which the base keeps (`held` 800), and
  which a change may keep fewer of.
- **The footprint** is the core process's resident memory, `ps -o rss= -p <pid>`, the reading the issue's table names
  ("The core's resident memory") and its criterion's main figure comes from ("grows by about 147 MB"). Beside it the
  test reads the physical footprint, `footprint -f bytes --noCategories -p <pid>` (`Footprint: <n> B`), which counts
  compressed and swapped pages, to tell a core that kept little from a machine that took its pages away (below).
- **A fresh hub**, `deep-show run`, through `../3262-redraft-4212/side.mjs` `compareWithRecord`, imported unchanged.

### `played`, which the base doesn't have

AC2 and AC3 count "the calls the line plays", and the base's answer lines carry no such count. The implementer adds it,
and these tests read it exactly so:

> Every answer line of `deep-show canvas`, a world line's included, carries `played`: an array with one entry per call
> the side played to give that answer, in the order played, each entry the `doc` that call names as a string, or
> `null` for a call that names none. A call line's own call is one of its entries. A world line that plays nothing
> carries `[]`. A document re-evaluated or checked again in place of playing its calls counts as one entry for that
> document.

Example: `{"ok": true, "reply": {...}, "presented": null, "held": 4, "played": ["01JC3200000000000000000002", "01JC3200000000000000000002"]}`
for a `revisions` read of document 2 that played document 2's newest show again first.

A document ID is compared without regard to case: the hub holds one in lower case.

## Criteria to tests

IDs are `criterionId` in `scripts/proof-change.mjs`. Each test's name starts with `AC<n> #4214.<id>`.

| Criterion | Test | What it asserts | What fails it |
|---|---|---|---|
| AC1 `#4214.2de84b58` | `ac1-idle-session-end` | After 800 shows, an idle session starts and ends; the first `revisions` read after the end answers in at most 2 times the median of five warm reads taken just before | the merge base |
| AC2 `#4214.7ac14c3d` | `ac2-bound-reading` | After the same 800, the world with a new value of document 2's reading, then a `revisions` read of document 2: neither line's `played` holds a call of another document, and the two lines together answer within the median of document 2's last 20 shows | the merge base |
| AC3 `#4214.b9df09dd` | `ac3-bounded-core` | No line of the whole run (3,200 shows, the two idle sessions, ten world changes and their reads) has more than 5 entries in `played` (four documents plus one), and the resident memory after show 3,200 is within 16 MiB of that after show 50, each read after an idle session's end and a read | the merge base |
| AC4 `#4214.5cbc6a16` | `ac4-planted-core` | Every reply equals that of #3262's reference as redrafted for #4212 (a fresh hub that plays every kept call in the world as the side had it) | `keeps-hub-on-a-bound-reading`. It passes at the base: behaviour that must not change |

A failed criterion is node:assert's `AssertionError`, thrown from the test file. What can't be judged is a plain
`Error` starting `BLOCKED` (a world or call the core refuses, a show not presented, a memory reading that can't be taken, a
line with no `played` where nothing else already failed) or `INCONCLUSIVE` (below). Neither is a pass.

## The times and the footprint are readings

The issue's `Runs on:` line: "The times are readings, before and after on one machine at one time, each with its
load." Each timed test takes one reading, without waiting for a quiet machine, and its message holds the one-minute
load before and after and the core count. Then:

- **AC1.** Within 2 times passes. Over 2 times fails, unless the read's `played` holds one entry, its own call: then the
  line played no kept call again, the time over is the machine's, and the test is `INCONCLUSIVE`. Over 2 times with no
  `played` fails: nothing is there to excuse it.
- **AC2.** A call of another document in either line's `played` fails, whatever the time. Over one show fails when a
  line carries no `played`, or when the two lines together played more than two calls of document 2 (its
  re-evaluation and the read); over one show with at most those two is `INCONCLUSIVE`.
- **AC3.** The memory is read twice in one run of one process, so it holds no load term. Resident memory over 16 MiB
  fails, either way. Within 16 MiB passes, unless the physical footprint moved more than 16 MiB: then the machine may
  have compressed or swapped the core's pages out of residence, and the test is `INCONCLUSIVE`.

An `INCONCLUSIVE` box stays unticked (AGENTS.md, Delivery).

## Readings where the issue and the design leave a choice

- **"An idle session's end"** is the world sent again without a session that has called nothing, after the world that
  started it and a read in that world, as `e2-kept-calls.mjs` does it. The first read after the end is judged.
- **"A warm read"** is a `revisions` read of document 1 with nothing changed; the median of five taken right before.
- **"The next call"** of AC2 is a `revisions` read of the document that binds the reading. The world line that carries
  the new value is judged with it, for both the count and the time: a core that played every document's calls when
  the world line came, and nothing on the call, would otherwise pass.
- **"One show of that document"** is the median time of document 2's last 20 shows among the 800, each a `deep_show`
  of a six-item document with `issues` and `pixels`.
- **"The core holds documents"** is the four documents of the world, each shown 800 times; no other is minted.
- **"No line"** of AC3 is every answer line of its run: the starting world, the 3,200 shows, and the ten world lines of
  the issue's table and the read after each (the same world again, an idle session's start and end, a session that
  drew ends and starts again, a reading no document names, the bound reading's two new values, the named ask
  answered, a plug-in's check kind). Without the world changes no line of the base plays more than one call.
- **"The core's footprint"** is its resident memory, the issue's column, not macOS's physical footprint: at the base
  the physical footprint grew 16.2 MiB in one run and 45.4 MiB in another, where resident memory grew 103 and 95 MiB
  (BASE-FAILURE.txt), so judged by it the criterion's line would sit near the base's own reading.
- **"Its footprint after 50" and after 3,200** are read as the issue's harness read its table's memory column
  (`e2-kept-calls.mjs`): after the core has answered an idle session's start and end and the read after each, at each
  mark. Read before any world change, the base's physical footprint moved only 8.6 MiB over the 3,150 shows
  (BASE-FAILURE.txt, first run): the base grows most when it plays its kept calls again.
- **"Within 16 MiB"** is either way: the difference's size.
- **AC4's calls after each new value**: a `revisions` read, a `deep_query` summary, a `render_back` of document 2's
  last revision, and a `deep_show` of the same document 2 again. Any of them can show the value the core resolved; the
  first that differs is named.

## The planted core (twin)

| Criterion | Twin | The wrong program |
|---|---|---|
| `#4214.5cbc6a16` | `keeps-hub-on-a-bound-reading` | When a new world gives a new value to a `reading:` handle that a kept call names, the side keeps the hub that played the calls before it, with the value they were played with, and answers every later call from it; every other world change is handled as the change handles it |

Its `lines.json` makes two edits to `crates/deep-show/src/canvas_side.rs` as the base holds it: the last line of
`played_the_same`, `!changed.any(|handle| self.names(handle))`, also lets a changed `reading:` handle pass, and `line`
keeps, for each `reading:` handle a kept call names, the record object the side held before in place of the new one.

Why both: the base's hub reads the record from the side's world on every call, so a side that only keeps its hub
(the first edit alone) answers every call of `ac4-planted-core` exactly as the base does. A scratch run at the base
showed it: the read after the new value took 0 ms against the base's 62 ms, so the hub was kept, and all of the 19
replies probed (`revisions`, `deep_query`, `render_back`, two shows) were equal. The hub a change keeps holds what
it resolved, and a kept hub that answers with the old value is the wrong program the criterion names; at the base
that means keeping the value too.

If the change's side no longer holds those lines, the twin is stale (`scripts/proof-runs.mjs`); write its
`lines.json` again against the change's own side, making the one wrong program above, by a blind redraft of this
twin; the test stays as it is.

AC1 to AC3 name no twin: their wrong program is the merge base itself, the side that plays every kept call again on
any world change a kept call may depend on and keeps every call it takes, and each of their tests fails it at its
assertion (BASE-FAILURE.txt). `scripts/proof-runs.mjs` runs the twins only of a criterion the merge base didn't
already prove.

## What isn't asserted, because no criterion says so

- Any other trigger's time (the issue's first table), the 50 to 3,200 table beyond 800, CPU time, and a release build.
- What `held` reads, and that the replies of AC1 to AC3 equal a fresh hub's: AC4 and #3262's suites hold the replies.
- The hub's side (`packages/hub`, its deadline), and the TLA+ model's properties.
- The memory after the world changes of AC3's run.

## What the implementer adds outside this folder

- `played` on each answer line of `deep-show canvas` (above).
- The two tables of the issue's Proof line, on the merge base and the change: the issue's harness is the issue's.

## What the base does

`BASE-FAILURE.txt` has each file's run at the base (`c228d141b`, the debug build), one at a time through the
machine's throttle, and the planted core's:

- `ac1-idle-session-end` fails at its assertion: 6428 ms against a warm read's 2.7 ms.
- `ac2-bound-reading` fails at its assertion on the time: 5730 ms against one show's 39.4 ms. The base has no `played`.
- `ac3-bounded-core` fails at its assertion: resident memory +95.4 MiB. The base has no `played`.
- `ac4-planted-core` passes at the base and fails on `keeps-hub-on-a-bound-reading` at its assertion, naming call 12,
  the `render_back` of document 2 after the reading's new value.

Each was run before this folder was committed, and the judges were also checked against planted inputs in a scratch
script outside the suite (21 checks: each bound at its edge, each `INCONCLUSIVE` and `BLOCKED` path).

## What was read

Issues #4214, #4212, #3262, #3828 and #1416; `node scripts/design-section.mjs --issue 4214`; AGENTS.md;
`tests/acceptance/3262/` and `tests/acceptance/3262-redraft-4212/` (README, `side.mjs`, `judge.mjs`, `script.mjs`,
twins); the issue's harness (`lib.mjs`, `e2-kept-calls.mjs`, `e3-triggers.mjs`) and its kept outputs, for shapes and
the expected order of the base's numbers, never as a test's value. At the base, for surfaces only:
`crates/deep-show/src/canvas_side.rs` (`serve`, `line`, `played_the_same`, `names`, `play`, `answer`),
`main.rs` (`record_objects`), `packages/hub/src/canvas.ts`; `scripts/proof-runs.mjs` (`twinOverlay`, which twins
run), `scripts/twins-lint.mjs`, `scripts/proof-change.mjs` (`criterionId`), `scripts/lanes-lists.mjs` (`laneLists`).
