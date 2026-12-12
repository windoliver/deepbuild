# #1141's AC2, redrafted blind for #3149: equal to the merge base's whole-list reads, with the notifier's later rules

The criterion, `#1141.a41acab7`: "Each session's state, title and open asks, and the notifier's posts and withdrawals,
equal what the merge base's whole-list reads give on seeded streams of at least 1,000 records (asks with every close
kind and writer, decisions applied, undone defaults, moved deadlines, claims, verdicts, attention, tasks); a planted
reader that drops an ask's close fails, naming the ask".

Since #1141's merge base `15de8c5b`, later criteria govern the notifier, and this redraft's reference carries them:

- #994's Scope: "Asks that come due within 2 s of each other play one sound, and each session keeps one notification",
  and its AC4: "Ten asks across four sessions coming due in one tick play one sound and leave four notifications".
- #1458's "One way to write a time" ("A moment today reads "16:40", and on another day "tomorrow 16:40" or
  "Mon 16:40". An ask row's right edge is the moment its default applies, in the same words as its card and its
  notification") and its criterion "An ask's row, card and notification show one moment in one form".

The first draft's AC1 and AC3 stand. This folder redrafts only AC2 and its wrong program.

## What was read

- Issues #1141, #994 and #1458, their bodies only.
- `docs/technical-design.md`: Numbers version 0 has to hold; One event log, with tables built from it; States people
  see, with What a person reads on a plain surface; How we know version 0 works (Criteria to tests, Criteria in a
  checked shape, Wrong programs). `AGENTS.md` and `GLOSSARY.md`.
- The first draft, `tests/acceptance/1141/`: `README.md`, `app/folded.rs`, `app/surface.rs`, `app/reference/` and
  `BASE-FAILURE.txt`.
- The merge base's `crates/deep-app/src/states.rs` and `notify.rs`, by `git show 15de8c5b:<path>` (the first draft's
  `app/reference/states.rs` is that `states.rs`, verbatim but for its test module).
- Source at the base commit `850a2d2bf1`, to reach the app through the first draft's surface and to see which later
  rules the notifier carries: `crates/deep-app/src/{notify.rs,states.rs,record.rs,local_time.rs,copy.rs,handed.rs}`,
  `views.rs` and `views/read.rs` (the sidebar's read), `copy/en.json`, `contracts/plain-states.json`,
  `packages/contracts/schemas/ask.machine@1.json`, `crates/deep-app/Cargo.toml`; and, for this folder's own files,
  `scripts/proof-runs.mjs` (twins), `scripts/comment-ratchet.mjs`, `scripts/alone-lint.mjs` and
  `scripts/lanes-lists.mjs` (`lane.json`).

No other issue, pull request or comment was read, and no account of why the first draft is redrafted.

## Old test → new test → criterion

| Old test (`tests/acceptance/1141/app/folded.rs`) | New test (`app/equal_reads.rs`) | Criterion |
|---|---|---|
| `ac2_each_sessions_state_title_and_open_asks_and_the_notifiers_posts_and_withdrawals_equal_the_merge_bases` | `ac2_each_sessions_state_title_and_open_asks_and_the_notifiers_posts_and_withdrawals_equal_the_merge_bases_whole_list_reads` | AC2 `#1141.a41acab7` |
| `plant_drops_close_a_reader_that_drops_an_asks_close_fails_naming_the_ask` | `twin_plant_drops_close_a_reader_that_drops_an_asks_close_fails_ac2_naming_the_ask` | AC2's wrong program |

The old AC2 tests stay where they are; this job edits no file of the first draft.

## The surface

The app is reached only through the first draft's `app/surface.rs`, included by path, unchanged: `views::sidebar()`
(each session, its title and its state, as the sidebar draws them), `View::open_asks`, `View::deadline`, and
`Notifier::start` and `Notifier::due` over the one reader's view. Beside it: `record::install_local` and
`record::feed` (the record held in memory, fed one event at a time as the hub's stream would), and `Notifier::{new,
saw, delivered}`, `Notification` and `NOTIFY_AFTER` from `deep_app::notify`.

The reference is the merge base's whole-list reads:

- `states.rs`: the first draft's `app/reference/states.rs`, included by path, unchanged.
- `app/later_notifier.rs`: the merge base's `notify.rs` over the whole list, with only these changes, each a later
  rule above:
  - #994: a tick posts one notification per session, its newest (`newest_of_each_session`), and of the asks it posts
    only the first plays the sound, and only when no ask posted in the 2 s before (`SOUND_WINDOW`, `last_posted`);
  - #1458: the moment an ask's default applies reads "16:40" today, "tomorrow 16:40" or "Mon 16:40" (`moment`), in
    the notification's sentence "If you don't answer: Yes, at <moment>.".
  It also counts the notifications a tick replaced by their session's newer one (`replaced`), which the test reads
  only to show the streams reached that rule. It carries no comment (the comment ratchet gives a blind suite's file
  none), and drops what the test doesn't call (`next_due`).

## How to run

From the checkout, on a shared machine:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-app --test acceptance_1141_redraft_3149 --no-run
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-app --test acceptance_1141_redraft_3149
# The twin: the same with the build feature.
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-app --features plant-drops-close --test acceptance_1141_redraft_3149 --no-run
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-app --features plant-drops-close --test acceptance_1141_redraft_3149
```

A test passes only on PASS. A failure starts `FAIL:` (the program is wrong) or `BLOCKED:` (the streams missed a case
the criterion lists, so nothing was proven). The `[[test]]` entry is in `crates/deep-app/Cargo.toml`, beside the first
draft's `acceptance_1141`.

## The streams and the judge

12 seeds, 1,200 records each, over 8 working sessions and a ninth that only stops and gets notices. Asks (taste and
authority, raised by the core or an agent, each with options, a default and a deadline from 30 min to 72 h out) are
closed by each of the seven close kinds, written by each of `core`, `app`, `hook` and `mcp:agent`, half with the ask's
session column; decisions applied name another ask as their subject than the ask their data names; `default.undone`
by the core and others, with and without a deadline; `deadline.moved` by the core and others; claims with
`run.started` and `run.finished`, half followed at once by a verdict and a third of those by its `verdict.stale`;
verdicts of all five outcomes; `claim.sent_back` with rounds; `session.attention` in four states; `task.created` naming
a session's thread, with or without a session column; tool calls, prompts and stops. About one step in 450 is a
burst: ten asks across four sessions raised within under a second, then a second's quiet, so they come due in one tick
(#994's AC4).

The app holds the first 300 records when it starts (`install_local`), with Notification Center holding each session's
newest open ask; the other 900 reach it one by one (`feed`), the event's `ts` being now. After each record: every open
ask (the app's `View::open_asks(None)` against the base's `open_asks`), and every third record each session's open
asks and each open ask's deadline too; then a notifier tick, the record's session open in the focused window every
fourth record: the app's posts and then what its Notification Center holds must equal the reference's; every 24th
record and at the end, the sidebar's rows (session, title, state). The first difference fails the test as
`FAIL: seed <n>, after log_pos <p>: <the ask, notice or session> …`, the ask named first.

The test is `BLOCKED` unless the streams reach every case: each close kind by each writer, each close kind deciding an
ask's close, a decision applied closing the ask its data names, a default the core undid, an open ask's deadline the
core moved, each of the merge base's 11 state words, a session titled by its task, asks notified, notices posted,
notifications withdrawn, a tick posting asks of several sessions with one sound, a session's notification replaced by
its newer one in the same tick, an ask posting within 2 s of the one before with no sound, and a moment of each form
(today, tomorrow, another day).

## The base run

At the base `850a2d2bf1`, which holds #1141, #994 and #1458, the AC2 test passes (44 s in a dev build) and the twin
test reports ignored. `BASE-RUN.txt` has the run. The first build waited scripts/lease's default 30 min for a grant and
got none; with `DEEP_LEASE_WAIT=600` it built.

## The twin and how it fails

`twins.json` maps `#1141.a41acab7` to `plant-drops-close`. It is no folder of wrong lines: it is the build feature
`plant-drops-close` in `crates/deep-app/Cargo.toml`, the first draft's plant, which the implementation carries
(`Table::apply` in `crates/deep-app/src/states.rs` folds no `ask.moot`, so an ask whose close is an `ask.moot` stays
open in the reader's table). A planted wrong program behind a build feature is one the design allows (Wrong programs),
and the release build compiles none of these features.

In a build with the feature, the AC2 test fails, naming the ask, and the twin test runs AC2's judge and passes only if
it fails naming first an ask whose close, as the merge base reads the record up to the failing `log_pos`, is an
`ask.moot`. In the default build the twin test is ignored with its reason, so the criterion's run reports it ignored,
never passed. In the twin build the AC2 test fails at its first check, on seed 1 with the first 300 records held,
naming `ask:01KR0001000000000000000063`, which the core closed with `ask.moot` at log_pos 67, and the twin test passes.
See `TWINS-RUN.txt`.

## Readings where the criteria leave a choice

- **"Come due within 2 s of each other."** An ask comes due when the notifier posts it. Asks posted in one tick are
  one group, and an ask posted less than 2 s after the last posted ask plays no sound, so a run of asks each within
  2 s of the one before plays one sound, the first's. An ask that came due while its session was open in the focused
  window posted nothing, and so neither sounds nor starts the 2 s.
- **"Each session keeps one notification."** Read as #994's AC4 says it: a tick posts one notification per session,
  its newest (the last in the merge base's order: notices, then asks in the order they came due), and Notification
  Center holds one per session, as it did at the merge base. The sound goes on the first ask notification left.
- **The moment in the notification.** #1458 gives the moment's words; the merge base's sentence keeps its own words
  around it: "If you don't answer: Yes, at 16:40.", "…, at tomorrow 16:40." and "…, at Mon 16:40.". The day is the
  local calendar day of the process's time zone, read through chrono's `Local`, apart from the app's own clock code.
- **Notices.** A notice's words for a state with no open ask come from the state's words, and at the base those lead
  with the plain sentence of "What a person reads on a plain surface" (`notify.rs` cites #3495 for it), a later rule
  outside the two above. The criterion lists no notices among its records, so the streams send notices only to the
  ninth session, which stays queued and has no sentence: notices are posted, collapsed and compared, and no state's
  plain sentence is judged here.
- **An ask opened again while it waits to notify.** The merge base's notifier queues an ask once for each event that
  opens it (its raise, the core's undo of its default, the core's move of its deadline), so two such events before
  its first post would post it twice; the app at the base queues it once while it waits (a later rule no criterion
  above names). The streams write the core's undo or move with a deadline only for an ask last opened 30 s or more
  before, well past the 1 s an ask waits with a tick after every record, so the two never meet.
- **Sounds on.** Every tick is told this device plays sounds, as in the first draft, so the sound rule is judged
  alone; which device plays them is #326's and isn't redrafted.
- **What `View` holds** stays the implementation's: no test reads a field of it.
