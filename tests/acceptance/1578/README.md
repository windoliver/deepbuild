# Acceptance tests for #1578: a clean restart doesn't fold the record again

Written first and blind, at base commit `4989395e`, from issue #1578 (its problem, Scope, six acceptance criteria and
Proof), `docs/technical-design.md` (Socket roles and contract versions, States people see, Dogfooding, Repo guards) and the
base, before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1578; the design sections above.
- At the base: `crates/deep-app/src/{record.rs,record/opening.rs,hub.rs,main.rs,single.rs,open.rs,address.rs,card.rs,answer.rs,plain.rs,empties.rs,views.rs}`,
  `crates/deep-replica/src/live.rs`, `crates/deep-show/reference-macs.json`, `packages/hub/src/{vfs.ts,paths.ts}`,
  `packages/record/src/index.ts`; the suites `16`, `34` (helpers, AC11), `1454` (probe), `2661` (sampling the window's
  thread) and `1461`.

## How to run

macOS only (the app's window). With Node 24.22 first on `PATH`, cargo on `PATH`, Xcode's command line tools, in a
logged-in, unlocked session, one file at a time:

```sh
npm ci && npm run build --workspaces
caffeinate -di npx vitest run --root tests/acceptance/1578 --no-file-parallelism --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/1578/tsconfig.json
```

- **Builds.** `helpers.ts` builds `deep-app` and `deep-hook` once a run:
  `cargo build --locked -p deep-app --bin deep-app -p deep-hook --bin deep-hook --features deep-app/env-plants,deep-app/test-confirm`.
  `CARGO_TARGET_DIR` is honored.
- **Records.** Each large record is written by the suite at run time into a temp home: a real hub is started and stopped
  once there, then filler events (`machine.slept`, writer `core`) are put in its `ledger.db` with one SQLite statement and
  the record's `log_block_end` and `durable` set past them. Every temp home is removed by the suite (`cleanup`); nothing
  is checked in.
- **Permissions.** `card.test.ts`'s presses and `silent.test.ts`'s words read the window through #1454's probe
  (Accessibility, Screen Recording). Without them those parts fail `BLOCKED: …`, never pass. `/usr/bin/sample` needs none
  for the app the suite started.
- **Lane.** `lane.json`: alone, for timing; `restart.test.ts`, `card.test.ts` and `silent.test.ts` are timed.

## The surface

- **The real hub** (`deep hub run`) on the temp home, and **the real app** (`target/debug/deep-app`) with `HOME` set to
  it. The app's `config.json` names `hub.address` as a relay socket (`unix:<temp>/r.sock`), which the design's address
  setting allows; the relay passes each line on to the hub's own socket unchanged and logs each call the app makes
  (method, params, time). That log is how reads are counted: "a read" is a call whose method ends `.read`
  (`events.read`, `inbox.read`, `agents.read`, …), and "a read from position 0" is `events.read` with `after` 0.
- **A clean restart** is SIGTERM to the hub and `deep hub run` again on the same home. **A lost tail** is #34 AC11's:
  the hub under the test VFS (`DEEP_HUB_TEST_VFS` with `cutAfter`), a FULL commit (`test.load {verdicts:1}`), six hooks
  the app's subscription carried, then SIGKILL.
- **The window's thread** is read from outside with `/usr/bin/sample <pid> <s> 1` (1 ms between samples), its report
  demangled with `/usr/bin/c++filt`. A sample of the main thread is *idle* under `__CFRunLoopServiceMachPort`, *blocked*
  when its innermost frame is a waiting system call (`read`, `recvfrom`, `poll`, `__psynch_cvwait`, …), and *busy*
  otherwise; samples under the window's `draw`/`present` are left out of "held". A call is named by its innermost three
  frames of `deep_app`/`deep_replica`.
- **Presenting a card** is the address `ask/<id>` written to the app's own socket `~/.deepbuild/app.sock`, as
  `deep open` sends it; the app replies `opened ask/<id>` on its next tick. **Pressing an option** is the accessibility
  press a screen reader sends (#1454's probe), with `DEEP_APP_TEST_CONFIRM` holding `confirmed`, so a taken press sends
  the answer, which the relay sees (`ask.answer`, or `device.pair` first).
- **The silent hub** is a Unix socket server, named in `hub.address`, that accepts each connection, reads what comes and
  never writes a byte. A hub token sits in the home's `app/hub.token` so the app gets as far as its hello.

## Criteria

| ID | Test | What it does | Surface | Runs |
|---|---|---|---|---|
| #1578.c927f390 | `restart.test.ts` › `#1578.c927f390 …` | 1,000,000-event record; app launched and caught up (it subscribed and 3 s passed with no read); clean restart; counts the app's calls through the relay from the restart until it is caught up again. Fails if any is `events.read` from 0. Prints the counts (`#1578 reading:` line) for the PR. | relay log | the three `restart.test.ts` tests: 57 s at the base |
| #1578.004257b2 | `power-cut.test.ts` | #34 AC11's lost tail with the app connected: checks the six positions are gone and the start ID is new, then that the app read the inbox again and read events from at or before the last kept position. **Passes on the base**, as the criterion expects. | relay log, `events.read` | 12 s |
| #1578.38648fb9 | `restart.test.ts` › `#1578.38648fb9 …` | During the first fold of a fresh 1,000,000-event record (from the app's first `events.read`), samples the window's thread for 20 s. Fails if more than 5% of samples are held outside drawing (so over 5% of frames wait past 100 ms) or if it waited 100 ms or more in a blocking call, naming the call. Then a second fresh record with the planted app (`DEEP_HUB_PLANT=fold-on-window-thread`): its judge must fail and name a `deep_app::` call. | `sample` | shared |
| #1578.dde221e3 | `restart.test.ts` › `#1578.dde221e3 …` | The 1,000,000-event restart above and one on 1,000 events: each reconnect is at most 5 reads. Reference Mac only (`crates/deep-show/reference-macs.json` against `hw.model`); elsewhere it is skipped as `INCONCLUSIVE`, never a pass. Prints both counts. | relay log | shared |
| #1578.1873d0ea | `card.test.ts` | 200,000-event record with 20 open taste asks. 20 presents (each a different ask) and 20 taken presses (each ask's first option). Each step is sampled for 2 s; its time is the larger of the window thread's held ms outside drawing and, for a present, the reply time less one 250 ms tick, for a press the probe's press time less a no-match press. Fails at a read from 0 during a step, or a p95 over 100 ms, naming the step (and the call). Reference Mac only, as above. | app socket, AX press, relay log, `sample` | 79 s at the base (presents only) |
| #1578.a8dc72e9 | `silent.test.ts` | App pointed at the silent hub; from its first connection samples the window's thread for 30 s; fails if it waited 100 ms or more in blocking calls (a frame held over 100 ms), naming the call. Meanwhile polls the window's accessibility names; fails unless one says "The hub isn't answering" within 2 s of the connection. | `sample`, AX tree | 47 s |

The 1,000,000-event flow is one lazily started run shared by the three `restart.test.ts` tests; each reads its part, and
an error in the flow fails each as `BLOCKED: …`.

## Plant

- `fold-on-window-thread`: in a build with `deep-app/env-plants`, `DEEP_HUB_PLANT=fold-on-window-thread` makes the
  window's reader fold the record on the window's thread, as the base does. The implementer provides it, selected by
  `plain::planted` like the base's plants.

## Readings a reviewer may dispute

- "Paints within 100 ms at the 95th percentile" during a fold and on the silent hub is read from sampled main-thread time,
  not from frame timestamps: a debug build's drawing is left out, so the tests judge what stalls the thread besides
  drawing. On the silent hub, "no frame over 100 ms for 30 s" is read as fewer than 100 ms of waiting in blocking calls.
- "A forced fold" is the first fold in a fresh home: no folded table exists there to keep.
- "A restart's reconnect" is the window from the restart until the app subscribed and made no read or subscription for
  3 s; calls that aren't reads (`canvas.drawn`, `notifications.report`) are counted but not judged.
- The card's step time for a present includes the work after the tick that took it, so it can only overstate.
- `deep-live --watch` (#1546) was not used for the silent hub: at the base it writes no frame until the reader is
  connected, so it can never show a hub that doesn't answer.

## Suite time

At the base, one file at a time on the reference Mac: 194 s of Vitest time for the four files, writing the records
(1,000,000, 200,000 and 1,000 events) included, with the binaries already built. A fixed program also runs the planted
fold on a second 1,000,000-event record (about one more minute) and the card's presses (about 90 s).

## What the base showed that the issue didn't say

- At the base a present doesn't read the record from 0: the reader reads it once when the app starts and keeps it, and a
  present copies the kept events on the window's thread (`record::history`). The card test still fails at the base, on
  paint time, naming the step and `deep_app::record::history`.
- A restart's reconnect on 1,000 events is 3 reads at the base, within 5; the budget fails at the base on the
  1,000,000-event record (1002 reads).

## Not testable here

- Every criterion is tested. The card's press half and the silent hub's words need Accessibility for the process running
  the suite; without it they are `BLOCKED`.
