# Blind redraft of #34's criteria ed028526 and 6ce4b9ff: the app's cold start and a power cut's lost tail

A blind redraft (design: Dogfooding) of two criteria of issue #34, the API the app and the CLI share. It was written
from the issue's text, the design and base commit `e678f7a3c` only. Nothing under `tests/acceptance/34*` was read, and
no implementation, history, PR or other issue's text was either. The implementing agent doesn't edit these files
(AGENTS.md, Proof).

## Criteria

| ID | Criterion |
|---|---|
| `#34.ed028526` | Cold start: the app reads the inbox at `log_pos` 800, an ask is appended at 801 before the app's subscription opens, and the app subscribes after 800 and shows the ask; an app that subscribes from the stream's current end misses it and fails this test, naming the ask |
| `#34.6ce4b9ff` | With the test VFS, a power cut drops the events at `log_pos` 900 to 905 after the app has shown them; the restarted hub's first frame carries a new start ID, and the app redoes its reads and no longer shows those events; an app that resumes after 905 keeps showing them and fails this test, naming `log_pos` 900 |

## What was read

- The issue: its Scope, its criteria and Proof.
- `AGENTS.md`, `GLOSSARY.md`.
- `docs/technical-design.md`: One event log, with tables built from it (log positions, the block a power cut skips,
  `synchronous=NORMAL` stream commits); the App API row (the stream by `log_pos`, every read's `log_pos` and start ID,
  "the app subscribes from exactly there and misses nothing appended between the read and the stream", a new start ID
  means redo the reads); Socket roles and contract versions ("The hub's start ID changes only when startup finds a lost
  tail"); Fault injection (the test VFS keeps writes in memory until a sync and drops the rest at a cut).
- The base: `crates/deep-app/src/record.rs` and `record/opening.rs` (the app's one record reader), `crates/deep-app/src/hub.rs`
  (the hello, `NEEDS`, the token beside the socket), `crates/deep-replica/src/live.rs` (`deep-live --watch`),
  `packages/hub/src/server.ts` and `vfs.ts` (the hello line, `stream.subscribe`, the test VFS), and for conventions
  `tests/acceptance/2661`, `2026`, `3924` and `1316-redraft-4a7ba9f4`. This suite imports nothing from them.

## Tests

| File | Test |
|---|---|
| `cold-start.test.ts` | `#34.ed028526 cold start: the app reads the inbox at log_pos 800, an ask appended at 801 before its subscription opens, and the app subscribes after 800 and shows the ask` |
| `power-cut.test.ts` | `#34.6ce4b9ff with the test VFS, a power cut drops the events at log_pos 900 to 905 after the app has shown them; the restarted hub's first frame carries a new start ID, and the app redoes its reads and no longer shows those events` |

**The app** is `deep-live --view needs-you --watch` (#1546): the real app window, read through the app's one record
reader on its tick, writing one line per frame with every name Needs you drew. A frame shows an ask when one of its
names holds the ask's question.

**The hub** is a test hub on the app's socket (`$HOME/.deepbuild/hub.sock` of a temp HOME, with its `control.token`
beside it). It speaks the hub's wire as the base serves it: the hello line with its start ID, the contract and the
methods the app needs; the app's hello with the control token; `inbox.read` and `events.read`, each with the start ID
and the `log_pos` it reflects; `stream.subscribe` after a `log_pos`, whose reply carries the start ID and is followed
by a frame for every event after that `log_pos`, then each event appended later. A subscribe with no `after` starts at
the stream's current end.

- **Cold start.** The test hub's log holds 800 events (`tool.before`), so the app's inbox read reflects `log_pos` 800.
  When the app's `stream.subscribe` arrives, before the hub opens the subscription, it appends an `ask.created` at 801.
  The test requires the subscribe to ask after 800 and a frame of Needs you to show the ask within 30 s. The failure
  names the ask by its handle and question.
- **Power cut.** The log holds 899 events, so the app reads and subscribes at 899. Six `ask.created` events, one per
  session, are appended at 900 to 905 and the test waits until one frame shows all six (else `BLOCKED`). Then the
  power is cut as the test VFS cuts it: everything up to 899 was synced and 900 to 905 were not, so the hub closes every
  connection, and a hub restarted on the same socket holds the log through 899 and carries a new start ID in its hello
  and in every read's and subscribe's reply. The test requires the app to redo its inbox read on the restarted hub and
  its last frame after that to show none of the six. The failure names each ask still shown by its `log_pos`, starting
  at `log_pos` 900.

## A deviation to weigh

The criterion names the test VFS, the hub's own (`DEEP_HUB_TEST_VFS`). Through the real hub's surfaces a test can't put
six events at exactly `log_pos` 900 to 905 in a `synchronous=NORMAL` commit after 899 synced ones: the hub's own start,
hooks and asks append events of their own at positions the test doesn't choose, and the asks it raises come with their
requests and rows between them. So the test hub plays the hub across the cut with the test VFS's rule (what was synced
stays, the unsynced tail is gone, the restart has a new start ID), and the test judges the program the criterion's
wrong app lives in, the app's record reader. The owner may want a real-hub reading of "the restarted hub's first frame
carries a new start ID" beside it; this suite doesn't add that requirement.

## Wrong programs (`twins.json`)

| Criterion | Twin | What it breaks | Fails at |
|---|---|---|---|
| `#34.ed028526` | `subscribes-from-current-end` | `record.rs`'s connect subscribes with no `after`, so the stream starts at its current end, 801, past the ask | `subscribedAfter` and `shown`: the ask `ask:<ID>` is never shown |
| `#34.6ce4b9ff` | `resumes-after-905` | `record.rs`'s connect redoes its reads only on its first connect, so after the cut it keeps the old start ID and view and subscribes after 905 | `redidReads` false and `stillShown` `[900, …, 905]`, its message starting "still shows log_pos 900" |

## How to run

On a Mac with a shown, unlocked display, from the repository root:

```
node node_modules/vitest/vitest.mjs run tests/acceptance/34-redraft-ed028526-6ce4b9ff/
```

It needs `npm ci` (for vitest) and cargo: each file builds `deep-live` once with
`cargo build --locked -p deep-replica --bin deep-live` into the checkout's `target/` (or `CARGO_TARGET_DIR`), which is
how a twin applied to `crates/deep-app/src/record.rs` reaches the window. No hub, CLI build or deep-hook is needed.
The suite runs alone (`lane.json`): it builds a binary and shows a real window that another suite's window covering it
would freeze. Processes it starts are stopped by their PIDs; HOME is a temp folder under `/tmp`.
