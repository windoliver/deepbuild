# Blind redraft of #327 AC13: the usage rows of a replica session

Criterion `#327.fd4714c7` (`scripts/proof-change.mjs`'s criterionId of the text; the first suite names it so in
`tests/acceptance/327/README.md`): "In a replica session, three cards presented, one click refused before arming, one
answer and one undo produce exactly those usage rows, with the card's `seq`, kind and host time; an app that records only
answers fails, naming the missing row".

Written blind at `f982cff48a` (main), from the issue, the design and the base alone. No implementation, branch or PR was
read. The implementer doesn't edit these files; a dispute goes to another blind redraft.

## What was read

- Issue #327 and its comment; the design: `docs/canvas-primitives.md`, Question card (`presented(seq, t)`, arming, a click
  before arming changes nothing, the receipt with Undo); `docs/technical-design.md`, An ask, and your answer getting back
  ("Every ask ends": a default can be undone; "After you answer": the row keeps its place while its Undo is live) and
  Dogfooding (the usage recording: "one row per card presented, armed, answered, undone or changed, per click the card
  refused before it armed ... each with the ask, its kind, the card's `seq` and host time").
- The issues that refined the receipt since: #1101 (a yes to a step that can't be undone is held 10 s with Undo), #1806
  (Undo reaches the hub), #1807 (the receipt keeps its place), #4438 and its AC4 redraft's README (the owner's ruling that
  the hub's `ask.undo` stays: it reopens a defaulted ask or a held yes, and refuses a plain answer), and #1844 (open: a
  receipt draws Undo only when the hub can undo what the answer did).
- At the base: `packages/hub/src/human-answers.ts` `undo` and `answer`'s hold; `packages/asks/src/index.ts` (`holdsYes`,
  `holdSteps`, `withdraw`, the `ask.answered` it writes) and `model.ts` `cantUndo`; `crates/deep-app/src/question.rs`
  (`record`, `undoable`, `undo_answer`, `held_by_yes`, `hold_changed`, `record_changed`), `question/faults.rs`,
  `kinds.rs` (`undoable`, `hold`, `HOLD_MS`), `states.rs` (`Reading::read`); `crates/deep-replica/src/replica.rs`.
- The first suite, `tests/acceptance/327/` (`README.md`, `common.rs`, `card.rs`, `planted.rs`, `fixtures/`).

## The surface

The replica the criterion names: `deep_replica::Replica`, the app headless on gpui's virtual clock, as the first suite
drives it. `usage.rs` takes the first suite's `common.rs` by path (`#[path = "../327/common.rs"]`): its fixtures
(`fixtures/base.events.jsonl`, three sessions, and `fixtures/live.json`'s `taste`, `push` and `plan.proposed`
templates), `raise_taste`, `hid`, `option_index`, `answers_for`, `next_id` and its harness `run` (no libtest: AppKit
needs the main thread). Everything it calls exists at the base: `Replica::{open, planted, append, advance, now, present,
press, usage}`, `CardSeen.{seq, options}`, `On::{Option, Undo}`, `Phase`, `Planted::RecordsOnlyAnswers`.

The replica has no hub, so the test writes what the hub records, as the asks core writes it: after the yes,
`ask.answered@6` (option `approve`, decision `allow`, the plan's hash, the app's token) and `approval.held@1` (until the
yes plus 10 s, the held step); after the Undo, `approval.withdrawn@1` (`restarted: false`).

## The session, and the rows it must write

Three asks are raised before any card shows: a taste call in S2 ("Which header colour?"), a push's authority ask in S1
whose plan's one step is `git push origin feat/cart`, public, with `undo: "can't be undone"`, and a taste call in S3
("Which footer colour?"). On device 0, with t0 the replica's clock when the first card shows:

| Host time | What happens | Row written |
| --- | --- | --- |
| t0 | the header card is presented | `presented`, header, `taste`, its seq |
| t0+100 | the push card is presented | `presented`, push, `authority`, its seq |
| t0+200 | a hardware click on Allow, before the card arms | `refused`, push, `authority`, the push card's seq |
| t0+700 | a hardware click on Allow, armed; the hub records the yes and holds its step | `answered`, push, `authority`, the push card's seq |
| t0+6700 | a hardware click on the receipt's Undo, 6 s into the hold; the hub withdraws the yes | `undone`, push, `authority`, the push card's seq |
| t0+6800 | the footer card is presented | `presented`, footer, `taste`, its seq |

Each row is `{row, ask, kind, seq, at}` (the fields the first suite pinned and the base's `Replica::usage()` returns),
`at` the host time, the replica's virtual clock when the action reached the app. Each click is a down and an up at the
same platform stamp, so its row has one host time whichever half writes it. The three cards' seqs must differ.

**Which answer is undone, and why.** The yes to the push, inside the hub's 10 s hold. At the base it is the one answer
both sides offer to undo: the hub's `undo` (`packages/hub/src/human-answers.ts`) reopens only a defaulted ask or a yes it
still holds before a step that can't be undone starts (#1101), and refuses any other answer ("didn't take its default ...
so there's nothing to undo"); a default is no answer of yours, so it can't be this session's "one answer". The app's
receipt offers Undo on that yes while the hold runs and no step started (`question.rs` `undoable`, `held_by_yes`: a
public step that can't be undone), and its Undo writes the `ask.undo` the hub takes. An answer to a taste call or a push
that can be undone would have an Undo only the app offers, which #1844 takes off the receipt.

## The two tests (`usage.rs`)

1. `three_cards_presented_a_click_refused_before_arming_a_held_yes_and_its_undo_write_exactly_those_usage_rows`: on
   `Replica::open`, the session above; the rows written are exactly the six in the table, each once, with its ask, kind,
   seq and host time, and no other row. A missing row, a row written twice and an unexpected row are each named.
2. `an_app_that_records_only_answers_fails_naming_each_missing_row`: the planted twin. The same session and judge on
   `Replica::planted(.., Planted::RecordsOnlyAnswers)` must fail, and its failure must name the missing `presented`,
   `refused` and `undone` rows. The twin is the base's own: `Faults { records_only_answers }` in
   `crates/deep-app/src/question/faults.rs`, which `question.rs` `record` reads to write only `answered` rows; nothing new
   is needed for it.

## Assumptions a later redraft may revisit

- Rows named `armed` are left out of the comparison. The design writes one per card armed; the criterion counts none.
  So an app that writes them as the design says passes, and so does one that doesn't. Every other row counts.
- Host time is the replica's virtual clock at the moment the action reached the app.
- The hub's records are written as the asks core writes them; the test plays the hub, since the replica has none.

## How to run

The implementer adds the target to `crates/deep-replica/Cargo.toml` (this job may not commit outside its folder; it was
added only for the base run and reverted):

```toml
[[test]]
name = "acceptance_327_redraft_ac13_a"
path = "../../tests/acceptance/327-redraft-ac13-a/usage.rs"
harness = false
```

Then, on macOS, with this checkout's own `CARGO_TARGET_DIR`:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-replica --test acceptance_327_redraft_ac13_a --no-run
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-replica --test acceptance_327_redraft_ac13_a
```

Off macOS it prints INCONCLUSIVE and exits 1: the replica runs on macOS only.

## The base run

Not run: no build grant came within the 30 min wait, so neither test was built or ran at the base (`BASE-RUN.txt`). The
suite has not been compiled yet; its first run, with the target above added, settles the base for both tests.
