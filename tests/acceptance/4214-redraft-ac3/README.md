# Blind redraft of #4214's AC3: a bounded core after 3,200 shows

Written blind, from issue #4214 as its body reads on December 5, 2026, the design sections it links and base commit
`c228d141b` (`origin/main`, "Merge pull request #4886"), by a job that never saw an implementation of #4214, its
branch, its PR or any other `tests/acceptance/4214*` folder. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to another blind redraft (design: Dogfooding).

Criterion `#4214.b9df09dd` (`scripts/proof-change.mjs` `criterionId` of the issue's line): "After 3,200 shows of four
six-item documents, no line plays more calls than the core holds documents plus one, and the core's footprint is
within 16 MiB (drafted) of its footprint after 50. On main a line plays 3,201 and the core grows by about 147 MB."

## Files

| File | What it is |
|---|---|
| `ac3-shows.test.mjs` | the criterion's two tests, over one run of the side |
| `shows.mjs` | the run (`playShowsWithWorldChanges`) and its judges: `firstLineOverTheBound`, `firstLineWithoutAnHonestCount`, `judgeFootprint` |
| `side.mjs` | drives `deep-show canvas`, builds the documents and world lines, reads the footprint and the machine |
| `twins.json`, `twins/plays-every-kept-call/lines.json` | the planted wrong program, as lines (below) |
| `lane.json` | the file runs alone |
| `BASE-FAILURE.txt` | the file at the base, and on the twin |

## The run

One `deep-show canvas` side, its own evidence folder under the system temp folder (`dh4214r-*`), stopped by its PID
and the folder removed after. Its lines are the issue harness's (`reports/tla-canvas-performance-2026-12-01/harness/`
`lib.mjs`, `e2-kept-calls.mjs`, `e3-triggers.mjs`, copied in, not imported):

1. A world line: four live sessions, four documents on the one panel `main`, the record holding one reading.
2. 3,200 `deep_show` calls, documents 1, 2, 3, 4 in turn, each by its own session, each a six-item board whose build
   bar's width changes with every show, so every show presents a new revision. Document 2 binds the reading: its
   caption's text is a bound value (`bound_values.v`, source the reading) and it leaves out the docs bar, so it too
   shows six items (`created` names the five items and the bound value). Every show must be `presented`, else BLOCKED.
3. After show 50 and after show 3,200, the world changes four ways, each a world line then a `revisions` read of
   document 1 (the next call): an idle session starts; it ends; the reading document 2 binds takes a new value; a
   plug-in registers a check kind (`installed`, slot `check.kind@1`). Then one more `revisions` read, and the core's
   footprint is read. These are the issue's own triggers from its first table, the ones whose read plays every kept
   call on main; the session-that-drew triggers are left out, since a drawing session's end is #4212's.

Any answer that isn't `"ok": true` is BLOCKED. An answer that doesn't come within 10 minutes, or past the file's 18,
stops the side and is INCONCLUSIVE.

## The surfaces each assertion reads

**The count**, `played`, the suite's definition for this issue: every answer line of `deep-show canvas`, a world
line's included, carries `played`, an array with one entry per call the side played to give that answer, in the order
played, each entry the `doc` that call names as a string, or `null` for a call that names none. A call line's own call
is one of its entries. A world line that plays nothing carries `[]`. A document re-evaluated or checked again in place
of playing its calls counts as one entry for that document. A document ID is compared without regard to case.

The first test reads `played` of every answer line of the run (3,219 lines: the first world, 3,200 shows, and nine lines at each of 50 and 3,200) and asserts:

- no line's `played` has more entries than the documents the core holds plus one: four documents, so five. The
  documents are the four the world names and the shows draw; no idle session or reading adds one.
- every line carries `played` as an array of strings and nulls, and every call line's `played` holds its own call's
  `doc` (without regard to case). Without this a side that answered `[]` everywhere would pass the bound. A line
  without it fails the test at its assertion: the criterion counts by this field, and a line that has none plays an
  uncounted number of calls.

The bound is checked first, so a program that counts fails naming the line that plays the most; then the count's
shape. `held` (#2694's, the calls the side keeps) is only reported beside each line, never judged.

**The footprint**, the second test: the side process's `phys_footprint` as macOS's `footprint -f bytes
--noCategories -p <pid>` reports it, read after show 50's world changes and after show 3,200's, at the same point of
the same sequence. The criterion says "footprint", and macOS's footprint is the memory a process is charged for: its
dirty memory, compressed pages included, so a page the system compressed or swapped out under memory pressure still
counts, where resident memory (`ps` `rss`, the issue table's column) drops. Resident memory is recorded beside it,
not judged. The test asserts the footprint after 3,200 minus the footprint after 50 is at most 16 MiB (16,777,216 B).

### What is recorded with each reading, and what reads INCONCLUSIVE

With each footprint reading the test records `phys_footprint_peak`, the side's resident memory, the 1, 5 and
15-minute load, the memory pressure level (`sysctl kern.memorystatus_vm_pressure_level`, 1 normal, 2 warn, 4
critical), the free memory percentage (`kern.memorystatus_level`) and the swap in use (`vm.swapusage`); they are in
the test's diagnostics and in a failure's message.

- Load moves no memory reading; it is recorded because the run's time grows with it.
- Memory pressure can only lower a footprint: macOS asks the allocator to hand back free pages, and live memory stays
  counted, compressed or swapped. So growth over 16 MiB is a FAIL at any pressure.
- A growth within 16 MiB is a PASS when the pressure level was normal at both readings, or when the peak footprint
  grew within 16 MiB too (pressure lowers no peak). It is INCONCLUSIVE when the pressure level was above normal (or
  unreadable) at either reading and the peak grew by more than 16 MiB: the current reading may have been lowered by
  the pressure, and the peak says the core held more at some point. Take it again on a machine at normal pressure.
- A footprint that can't be read (`footprint` fails or names no `phys_footprint`) is BLOCKED.

The issue's "within 16 MiB (drafted)" is used as written; its "about 147 MB" on main is a resident-memory reading on
the issue's machine and is not asserted, only compared in BASE-FAILURE.txt.

## The planted wrong program

| Criterion | Twin | The wrong program | Built at the base |
|---|---|---|---|
| `#4214.b9df09dd` | `plays-every-kept-call` | The base's side with the count surface added and nothing else: each answer line carries `played`, a world line `[]`, a call line the `doc` of each kept call its fresh hub played first, in order, then its own. So it is main's core, counting honestly | Yes: apply its `lines.json` to `crates/deep-show/src/canvas_side.rs` and build `deep-show` |

It fails both tests at their assertions (BASE-FAILURE.txt). The first names line 55, the `revisions` read after the
idle session's end at 50 shows, which plays 51 calls; the most any line plays is line 3,214, the same read at 3,200
shows, 3,201 calls in 15.5 s: the issue's "On main a line plays 3,201". The second: the footprint grew by 91.6 MiB.
The base itself fails the first test at its count-shape assertion (it has no `played`), so the twin is what shows
the bound is read.

## Base behavior

At the base both tests fail at their assertions, in 204 s (BASE-FAILURE.txt):

- The count: line 1, the first world line, "carries no played array". The base has no count; `held` reaches 3,200.
- The footprint: 59.6 MiB after 50 shows, 126.8 MiB after 3,200, so 67.2 MiB of growth against 16 MiB (peak 61.1 to
  192.2 MiB; resident 120.9 to 218.5 MiB), at memory pressure level 2 and a load of 17 then 36.

The twin, the same program with the count, read 58.0 to 149.6 MiB (91.6 MiB) on the run right after. So two
readings of one program under this machine's pressure differ by about 25 MiB; both are four to six times the line.
The issue's 147 MB is resident memory at its own points and is not this reading. A correct core that grows by little
should read well within 16 MiB; one that keeps a few kilobytes per show sits near the line, where such a spread can
move it either way.

The twin is kept in the line form (`tests/acceptance/1832/README.md`, The line form): `lines.json` holds five edits
to `crates/deep-show/src/canvas_side.rs`, each found at exactly one place in the base's file: in `serve`, the kept
calls' documents taken when a fresh hub plays them, and each call's answer given `played`; in `line`, the world line's
`"played": []`; and a helper `doc_of`. Laid on the base they give, byte for byte, the file that was built and run for
BASE-FAILURE.txt. Laid over a change whose side no longer holds those lines, the twin doesn't apply (stale): then
write its lines again, by a blind redraft, against the change's side, as the same program: a side that lets its hub
go whenever the world changes and plays every kept call again first, and counts them in `played`; the test stays as
it is.

## How to run

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo build --locked --bin deep-show
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/4214-redraft-ac3/ac3-shows.test.mjs
```

The file builds `deep-show` itself (bare `cargo build`, as `tests/acceptance/3262/side.mjs` does) unless
`DEEP_BIN_DIR` names a folder holding a built one; to run the twin, apply its `lines.json` edits to
`crates/deep-show/src/canvas_side.rs`, build `deep-show` and give its folder as `DEEP_BIN_DIR`. macOS (`footprint`, `sysctl`), Node 24.
Nothing uses the network.

## What was read

Issue #4214's body (`gh issue view`), and for context #4212, #3262, #3828 and #1416; `node scripts/design-section.mjs
--issue 4214` (The canvas core, Bound value, Admission and latch); AGENTS.md. The issue's harness, read-only:
`lib.mjs`, `e2-kept-calls.mjs`, `e3-triggers.mjs`. At the base, for surfaces only: `crates/deep-show/src/canvas_side.rs`
(`serve`, `line`, `played_the_same`, `play`, `answer`, `held`), `packages/hub/src/canvas.ts` (`shape`, `DEADLINE_MS`);
`tests/acceptance/3262/` and `tests/acceptance/3262-redraft-4212/` (README, `side.mjs`, `twins.json`, `twins/`,
`lane.json`) for the form; `scripts/proof-change.mjs` (`criterionId`) and `scripts/proof-runs.mjs` (how a twin is laid).
