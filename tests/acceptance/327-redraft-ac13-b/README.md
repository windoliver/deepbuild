# #327's AC13, redrafted blind: the usage rows, with an undo the hub can do

`#327.fd4714c7`, the ID `tests/acceptance/327/README.md` gives AC13:

> In a replica session, three cards presented, one click refused before arming, one answer and one undo produce
> exactly those usage rows, with the card's `seq`, kind and host time; an app that records only answers fails,
> naming the missing row

Written blind at base `f982cff48a` from the issue, the design and the base alone. Nobody edits these files; a dispute
goes to a blind redraft.

## Why a redraft

`tests/acceptance/327/card.rs`'s AC13 case answers a taste call and then presses Undo on its receipt. The hub can't
undo that answer: `undo` in `packages/hub/src/human-answers.ts` refuses every ask that neither took its default nor
holds a yes before a step that can't be undone (#1101), naming it "didn't take its default". #1844 says the receipt
draws Undo only when the hub can undo what the answer did, and that Undo reaches the hub (#1806). So that case counts
an undo that only changes the card.

## Which answer is undone, and why

Allow on a push's authority card whose one plan step is public and can't be undone (`undo: "can't undo"`, the core's
own word for it, `public: true`), pressed Undo 4 s into the 10 s hold.

- The hub offers this undo at the base: the asks core holds a yes whose plan has a public step that can't be undone
  (`holdsYes` in `packages/asks/src/index.ts`), and the hub's `undo` accepts an ask it holds, withdrawing the yes
  (`approval.withdrawn`) so the ask is open again (#1101).
- The app offers it at the base: the card's receipt counts the hold down with Undo ("Starts in N s", Undo), and Undo
  inside the hold writes the `ask.undo` params the shell sends (`undo_answer` and `take_undos` in
  `crates/deep-app/src/question.rs`).
- Undoing a default was the other undo the hub offers, but AC13's undo follows "one answer", and a default isn't an
  answer from the card.

The test checks the receipt reads "Starts in" and Undo before pressing it, so the undo it counts is that one.

## What was read

- Issue #327: Scope, Fields and AC13; the closing comment.
- Design: `docs/canvas-primitives.md` Question card (an answered card keeps its slot as a one-line receipt with Undo;
  `seq`; a click before arming changes nothing) and Input router (a press's own platform timestamp);
  `docs/technical-design.md` An ask, and your answer getting back ("After you answer"; a default can be undone from
  Decided) and the usage recording line: one row per card presented, armed, answered, undone or changed and per click
  refused before arming, each with the ask, its kind, the card's `seq` and host time.
- Issues #1101, #1806, #1807, #4438 (closed) and #1844 (open), for what a receipt offers at the base.
- The base: `packages/hub/src/human-answers.ts` `undo`; `packages/asks/src/{index,model}.ts` (the hold, `cantUndo`);
  `crates/deep-app/src/{question,arming,kinds}.rs` and `question/{faults,took}.rs`; `crates/deep-replica/src/replica.rs`;
  `tests/acceptance/327/` (`README.md`, `card.rs`, `planted.rs`, `common.rs`, `fixtures/`).

## The surfaces

All at the base, in `deep_replica`: `Replica::{open, planted, append, advance, now, present, card_seen, press,
usage}`, `Input {at, source, on, phase}` with `Source::Hid`, `On::{Option, Undo}`, `Phase::{Down, Up}`, and
`Planted::RecordsOnlyAnswers`, which builds the app with `Faults { records_only_answers }`
(`crates/deep-app/src/question/faults.rs`): the planted twin reuses that wrong program. A usage row is
`{row, seq, ask, kind, at}`, `kind` as the record writes the ask's `data.kind`.

`ac13.rs` takes `tests/acceptance/327/common.rs` by `#[path]` (the fixture path, `live`, `stamped`, `raise_taste`,
`option_index`, `ms`, `ARM_AFTER`, `run`) and its fixtures `base.events.jsonl` and `live.json`. The push is
`live.json`'s, with its plan step's `undo` set to "can't undo"; the plan's `hash` is kept as given, since the card binds
the digest the record states.

## The tests

| Test | What it checks |
|---|---|
| `three_cards_presented_one_click_refused_before_arming_one_answer_and_one_undo_write_exactly_those_usage_rows_with_seq_kind_and_host_time` | A taste card is presented and clicked 200 ms in (refused); a push card is presented, Allow is clicked once armed (answered) and Undo 4 s into the hold (undone); a second taste card is presented. `usage()` holds exactly six rows: presented, refused (first card's `seq`, `taste`), presented, answered, undone (push card's `seq`, `authority`), presented (third card's `seq`, `taste`), each with its ask. A presented row's `at` is the clock when it was presented; a press's row's `at` lies between the host delivering its down and its up. Every press is stamped 100 ms before its delivery, so a row timed by the press's own stamp fails. Any row missing, or any other row, fails, naming it. |
| `planted_twin_an_app_that_records_only_answers_fails_naming_each_missing_row` | The same scenario and judge on `Replica::planted(.., Planted::RecordsOnlyAnswers)` fail, and the failure names the missing presented, refused and undone rows, and not the answered one. |

## How to run

From the checkout on macOS, cargo 1.99.1 and Node 24 on `PATH`:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-replica --test acceptance_327_redraft_ac13_b --no-run
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-replica --test acceptance_327_redraft_ac13_b
```

A positional argument narrows the run to the tests whose names hold it. Off macOS it prints INCONCLUSIVE and exits 1.

## What the implementer adds

The test target, beside the other #327 entries in `crates/deep-replica/Cargo.toml`:

```toml
[[test]]
name = "acceptance_327_redraft_ac13_b"
path = "../../tests/acceptance/327-redraft-ac13-b/ac13.rs"
harness = false
```

No other surface: every name above exists at the base.

## Assumptions a redraft may revisit

- "Exactly those usage rows" admits no `armed` row, though the design's usage recording lists one: the criterion
  counts only presented, refused, answered and undone. Undo returning the card to presented writes no presented row.
- One click, down and up, writes one refused row.
- Host time is the replica's clock as the host delivers the press, not the press's platform timestamp.

## Base run

`BASE-RUN.txt`: INCONCLUSIVE. The target builds at the base with the entry above, but no test grant came within
20 min, so neither test ran there. The first run under a grant settles both.
