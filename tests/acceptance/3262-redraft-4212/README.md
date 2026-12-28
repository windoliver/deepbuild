# Blind redraft for #4212 of #3262 AC3, `tests/acceptance/3262/ac3-script.test.mjs` and `ac3-suites.test.ts`

Written blind: this job saw only issues #3262 and #4212, the design as #4212 reads it, the base commit `16ebe63b5`
(origin/main, "Merge pull request #4657") and the original suite `tests/acceptance/3262/`. It never saw an
implementation of #4212; none was looked for. The implementing agent doesn't edit these files (AGENTS.md, Proof). The
original folder is unchanged; this one imports its script, scenarios and judges.

Criterion kept: AC3 `#3262.693f8038`, "Every reply equals the reply of a fresh hub that plays every kept call, on the
scenarios #806's, #393's, #384's, #1415's and #2694's suites play and on #3222's 16-session script. A planted canvas
side that keeps its hub across a world change that ended a session fails, naming the first call whose reply differs."

## Why a redraft

#4212's Scope: "#3262's criterion 3 takes a reference that agrees with the record; redrafting its suite is that job's
(design: Dogfooding)". The first draft's reference is a fresh hub that plays every kept call in the world as it is
now. After a session ends, that world no longer holds the session, so the fresh hub refuses the ended session's kept
calls (`no_session`) and holds none of its documents' revisions. The record says otherwise: each presented revision is
a `doc.patched` row, and a core started later opens its documents from those rows whoever is live (#1721). #4212's
design lines are "A session's end changes no document: its writer layer stays until it is settled" and "the canvas
core's revisions of a document are the record's: a core that lived through any change of the hub's world answers as
one started after it". So the first draft fails a correct #4212 at the first call after a session's end, and its
planted side `keeps-hub-when-session-ends` agrees with the record where its test needs it to differ.

## The reference

The reply to a call is that of a new hub (`deep-show run`, as in the first draft) that plays every kept call before
it, each at the time it was first played, then the call, in the world as the side last had it, **with every session
that has ended still in it**, as the side's world last held that session. Before any session ends this is the first
draft's reference unchanged. After a session ends, its kept calls are played as they were when it was live, so their
revisions, their numbers and their writer layers are in the fresh hub as they are in the record.

Why this reference:

- It agrees with the record. Every presented revision is recorded as `doc.patched` (`recordRevision`), and the record
  keeps an ended session's rows. A fresh hub whose world drops the session refuses its calls (`no_session`) and holds
  none of those revisions: the first draft's reference, which disagrees with the record. A fresh hub whose world keeps
  the session plays them as they were played and presented, so its documents are the record's: "A session's end
  changes no document: its writer layer stays until it is settled."
- It keeps the criterion's own words, "a fresh hub that plays every kept call", and its scenarios, clock and
  comparison. Only the world it plays in changes, and only by what the session's end took out.
- What it can't judge is refused, not passed: a call sent by a session after it ended would be accepted by this
  reference where the hub refuses it, so such a call makes the run BLOCKED. No scenario here sends one.

Rejected, and why: opening a fresh core from the record (`docs.<id>.recorded`, as the hub starts a core again,
#1721). `deep-show run` reads no `recorded`, only `deep-show canvas` does. A fresh `deep-show canvas` opened from the
rows agreed with a side that lived through a world change for documents the world didn't store whole (a scratch probe
at the base: 10 calls, every reply equal). But a document stored whole (`docs.<id>.document`, the 16-session script's
2D documents, seeded with an empty board at revision 0) opens from that alone at the base, as the hub's `shape` sends
it, and the record has no row for revision 0, so neither form of that core reads such a document as a side that lived
through the change does. The world-keeps-the-session reference has no such gap. The record is still read: each
session end must leave in the record (the `presented` revisions the side reported, as the hub writes them) a revision
the ended session wrote, else the run is BLOCKED, since the end would test nothing.

## Measured times are left out of the comparison

A 3D revision's reply carries what the GPU took to draw it (`snapshots[].finite.gpu_ms`, and `cpu_ms` beside it where
a reply has one). It is a reading of the machine, and two runs of one program on one call give two values: the first
run of this suite at the base failed at the script's call 17, before any session ended, on `gpu_ms` 0.02425 from the
side against 0.025875 from a fresh hub. No reference gives it, so every key named `gpu_ms` or `cpu_ms` is left out of
both replies before they are compared; every other field is compared whole. The first draft compares it too, so on
this base its `ac3-script` would fail at that call for the same reason, whatever the side does at a session's end.

## What changed, and what was kept

- Kept: the scenarios and the script, imported from `../3262/` (`scenarios.ts` `TRANSCRIPTS`, `script.mjs`
  `playScript`, which ends each of the 16 sessions after its last call and then reads a document it drew; #806's two
  figures, where the Codex session ends and both documents are read, rendered back and redrawn); the side's clock,
  what is kept (every call but the six reads and a render-back), the whole-reply comparison, the check that the
  comparison reports a reply the suite changed itself, and `deep-show canvas` and `deep-show run` as the surfaces.
  `callName`, `whereDiffer`, `timed`, `isKept`, `CLOCK` and `showBinary` are imported from `../3262/`.
- Changed: the reference after a session ends (above). Three checks are added so that it is really asked and never
  asked what it can't judge: every session end must leave in the record a revision the ended session wrote, the
  suites' run must hold at least one session end, and no call may come from a session that ended; else BLOCKED.
- Changed: the planted side. `keeps-hub-when-session-ends` agrees with the record, so it no longer differs from the
  reference. The wrong program now is `refuses-ended-sessions-calls`: a side that, when a session ends, lets its hub go
  and plays the kept calls again in the new world, where the ended session's calls are refused. That is the base's
  own side, so the twin is kept as lines: its `lines.json` takes out of the change's
  `crates/deep-show/src/canvas_side.rs` the lines that give a fresh hub's kept calls the sessions that ended.

## Files

| File | What it is |
|---|---|
| `ac3-script.test.mjs` | the 16-session script on one side, each session ending after its last call, every reply against the reference |
| `ac3-suites.test.ts` | the five suites' 18 scenarios, #806's figures with a session's end, every reply against the reference |
| `judge.mjs`, `judge.d.mts` | `recordPlan` (the fresh hubs' scenarios, in a world that still holds the ended sessions; the record of presented revisions; each session end), `endsWithNothingRecorded`, `firstDifference` |
| `side.mjs`, `side.d.mts` | `compareWithRecord`: drives `deep-show canvas`, runs `deep-show run` four at a time, compares |
| `twins.json`, `twins/refuses-ended-sessions-calls/` | the planted side |
| `lane.json` | the folder runs alone |
| `tsconfig.json` | the type check |
| `BASE-FAILURE.txt` | each file at the base |

## How to run

```sh
npm ci --ignore-scripts
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
cargo build --locked --bin deep-show
node --test tests/acceptance/3262-redraft-4212/ac3-script.test.mjs
node node_modules/vitest/vitest.mjs run tests/acceptance/3262-redraft-4212/ac3-suites.test.ts --testTimeout=1200000
node node_modules/typescript/bin/tsc -p tests/acceptance/3262-redraft-4212/tsconfig.json
```

Node 24 first on `PATH`. In a worktree under a checkout whose `.cargo/config.toml` adds a patch, `--locked` fails;
build elsewhere and give its folder as `DEEP_BIN_DIR`. Each file builds `deep-show` itself (`../3262/side.mjs` `showBinary`) unless `DEEP_BIN_DIR`
names the folder of a built one; to run the planted side, build `deep-show` with the twin's `lines.json` applied to
`crates/deep-show/src/canvas_side.rs` and give its folder as `DEEP_BIN_DIR`. Temporary folders are `/tmp/dh3262r-*`,
removed after; every process is stopped by its PID. Nothing uses the network.

## Criteria to tests

| Criterion | Test | What it asserts | What fails it |
|---|---|---|---|
| AC3 `#3262.693f8038` | `ac3-script` | On the 16-session script, every reply equals the reference's | `refuses-ended-sessions-calls`, the base |
| AC3 `#3262.693f8038` | `ac3-suites` | The same on the 18 scenarios | the same |

A failed criterion is node:assert's `AssertionError`. What can't be judged is a plain `Error` starting `BLOCKED` or
`INCONCLUSIVE`, never a pass.

## What isn't asserted

- That an ended session's new call is refused: no scenario sends one, and no criterion says so.
- The record's numbers only growing: #4212's criterion 4.
- Times, and the hub's side (`packages/hub`): the record here is read from the side's answers as the hub writes it.
- That a core started again from the record answers as one that lived through it: #4212's criterion 3.

## Base behavior

At the base the side lets its hub go when a session ends and plays the kept calls again in a world without that
session, which refuses its calls: the planted side, byte for byte. Both files fail there at their assertion, at the
first call after a session's end (BASE-FAILURE.txt; load 170 to 210):

- `ac3-script` (14 min): call 153, the `revisions` read of session 0's 2D document after it ended, "`reply.revisions[0].state`
  is "current" from the side and "superseded" from a fresh hub": the side holds only the document's seed, the
  reference its revisions. Every call before it, 152 of them, agrees.
- `ac3-suites` (6 min): #806's two figures, call 3, the `revisions` read of the ended Codex session's document:
  nothing from the side, revision 1 by that session, `current`, from the reference. The 17 other scenarios agree on
  every call.

The first draft's criterion 3 tests require, after a session's end, the reply of a fresh hub that refuses the ended
session's calls, so a side that agrees with the record (#4212) fails them at these same calls; on this base the first draft's `ac3-script` also
compares `gpu_ms` (above). Retiring them is `scripts/known-failures.json`'s, by the owner's approval, as for
`tests/acceptance/1016-redraft-4578/`.

## What was read

Issues #3262 and #4212 (`gh issue view`); `node scripts/design-section.mjs --issue 4212` (Revision, Writer layer,
Writer connection); `AGENTS.md`; `tests/acceptance/3262/` (README, `side.mjs`, `side.d.mts`, `judge.mjs`,
`scenarios.ts`, `script.mjs`, `ac3-script.test.mjs`, `ac3-suites.test.ts`, `twins.json`, `twins/`); the precedent
redraft `tests/acceptance/1016-redraft-4578/` and its entries in `scripts/known-failures.json`. At the base, to learn
surfaces only: `crates/deep-show/src/canvas_side.rs` (the answer line's `presented`, the world's `docs.<id>.recorded`),
`crates/deep-show/src/shared/minted.rs` (`recorded`), `hub/presented.rs` (`presented_revision`), `hub.rs`
(`open_recorded`), `evidence.rs`, `shared.rs` (`writer_of_text`), `main.rs` (`run` leaves `recorded` empty); `packages/hub/src/canvas.ts` (`play`, `shape`) and `hub-canvas.ts` (`recordRevision`,
`recordedRevisions`); `scripts/proof-runs.mjs` (how a twin is laid).
