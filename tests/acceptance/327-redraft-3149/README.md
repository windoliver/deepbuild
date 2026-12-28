# Blind redraft of #327 AC6's per-kind render, under #1458's one moment

Criterion `#327.c4f81936`, the per-kind part only: "Each of the seven card kinds (batched authority, taste, unblock,
stalled claim, choice, exception, early question about done) renders from its fixture in a replica, and its text
snapshot holds the question, every option's label, the deadline, the default and when it applies, and the fields this
issue's Scope lists for that kind; a card that leaves out the default fails, naming the kind". The batched-approval half
of AC6 (`card.rs` `ac6_a_batched_approval_…`) stands and is not redrafted here.

Written blind at base `850a2d2bf1` (origin/main) from the issues, the design and the base alone. No other issue, PR,
comment or branch was read, and no account of why the first draft is redrafted.

## What was read

- Issue #327's body: Scope (the seven kinds and their fields), Fields, the AC6 text.
- Issue #1458's body: Scope, "One way to write a time" ("A moment today reads "16:40", and on another day "tomorrow
  16:40" or "Mon 16:40". An ask row's right edge is the moment its default applies, in the same words as its card and
  its notification"), and its criterion "An ask's row, card and notification show one moment in one form".
- `docs/technical-design.md`: Decided ("Ask deadlines and defaults": per-kind deadlines and defaults), States people see.
- `docs/canvas-primitives.md`: Question card (the shell draws the question, its options, its deadline and default).
- The first draft, `tests/acceptance/327/`: README.md (with "Assumptions a redraft may revisit"), card.rs, common.rs,
  planted.rs, fixtures/.
- At the base: `crates/deep-replica/src/replica.rs` (`Replica::open`, `present`, `CardSeen`, `Planted`),
  `crates/deep-app/src/question.rs` and `question/closed.rs` (the card's rows, `default_line`, `applies_at`),
  `question/faults.rs`, `kinds.rs` (`Model::read`, the kinds' fields), `states.rs` (`moment`), `local_time.rs`,
  `copy/en.json`.

## Old test → new test → criterion

| Old test | New test | Criterion |
|---|---|---|
| `tests/acceptance/327/card.rs` › `ac6_each_kind_renders_from_its_fixture_with_question_options_deadline_default_and_its_fields` | `kinds.rs` › `each_card_kind_renders_from_its_fixture_with_question_options_default_the_moment_it_applies_and_its_scope_fields` | `#327.c4f81936` (per-kind render) |
| `tests/acceptance/327/planted.rs` › `ac6_a_card_that_leaves_out_the_default_fails_naming_the_kind` (`Planted::NoDefault`) | twin `leaves-out-the-default` (the same `Planted::NoDefault`, run through the new test) | `#327.c4f81936` (a card that leaves out the default fails, naming the kind) |
| none | twin `default-as-time-left` | `#327.c4f81936` read under #1458's one moment |

## The surface

The replica the criterion names: `deep_replica::Replica`, the app headless on gpui's virtual clock. For each of the
seven kind fixtures, `Replica::open(fixture)` then `present(0, ask)` on the fixture's first `ask.created`; the judge reads
`CardSeen.text`, the card's text snapshot (each row the window drew as a named node, in reading order). The first
draft's harness and fixtures are taken read-only by path (`#[path = "../327/common.rs"]`): `fixture`, `fixture_ask`,
`fixture_ask_data`, `KINDS` (file and the criterion's name per kind), `DAY`, `HOUR` and the `run` harness (no libtest:
AppKit needs the main thread). Nothing new is needed of the base.

`main` sets `TZ=UTC` before anything runs, so the app's "your time zone" and the moment the test computes are one zone,
whatever the machine's zone. The replica's clock starts at `NOW`, 2027-01-15 08:00 UTC (a Friday). The fixtures'
deadlines then read, by #1458's rule:

| Kind | Fixture | Deadline | Default (its option's label) | Moment the card must write |
|---|---|---|---|---|
| batched authority | `kinds/batched.events.jsonl` (the push) | NOW + 23 h 50 min | Hold the push | tomorrow 07:50 |
| taste | `kinds/taste.events.jsonl` | NOW + 71 h 50 min | Blue header | Mon 07:50 |
| unblock | `kinds/unblock.events.jsonl` | NOW + 47 h 50 min | Leave it blocked | Sun 07:50 |
| stalled claim | `kinds/stalled.events.jsonl` | NOW + 47 h 50 min | Split it into two claims (0.00 USD) | Sun 07:50 |
| choice | `kinds/choice.events.jsonl` | NOW + 47 h 50 min | SQLite | Sun 07:50 |
| exception | `kinds/exception.events.jsonl` | NOW + 47 h 50 min | Change nothing | Sun 07:50 |
| early question about done | `kinds/definition.events.jsonl` | NOW + 3 h 50 min | Leave it out | 11:50 |

So all three of #1458's forms are exercised: today, tomorrow and a weekday.

What the test holds each card's text snapshot to, every failure prefixed `<kind> card <ask>:`, the kind by the
criterion's name:

1. the ask's question;
2. every option's label;
3. a line naming the default (it holds "default", any case) that holds the default option's label and the moment the
   default applies, which is the ask's deadline, written as above;
4. the fields #327's Scope lists for the kind: batched authority "diff", "public", "undo"; taste "reference"; unblock
   each of its steps and the check that proves it (`publish`); stalled claim "split", "fund", "accept" and "USD";
   exception "waive" and "change"; early question about done "done"; choice none.

## How to run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-replica --test acceptance_327_redraft_3149 --no-run
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-replica --test acceptance_327_redraft_3149
```

macOS only; elsewhere it prints INCONCLUSIVE and exits 1. A twin is run by laying its `twins/<twin>/lines.json` over the
source, building and running as above, then restoring the source exactly.

## The base run

BASE-RUN.txt: at `850a2d2bf1` the one test passes. All seven cards hold their question, labels, default line and Scope
fields, and each default line reads as #1458 asks, e.g. "Default: Hold the push · at tomorrow 07:50".

## The twins

`twins.json` maps `#327.c4f81936` to both. Each is a `lines.json` over base source; the test is unchanged.

- `leaves-out-the-default`: the wrong program the criterion names, "a card that leaves out the default". It is the
  first draft's own plant, `Planted::NoDefault` (`Faults.no_default`, which drops the card's default row), switched on
  for every replica by one line of `crates/deep-replica/src/replica.rs`
  (`unwrap_or_default()` → `unwrap_or(Planted::NoDefault.faults())`), so `Replica::open` builds the planted app.
  It fails with seven lines, one per kind, each "<kind> card <ask>: its text snapshot leaves out the default … and the
  moment it applies, …: no line names a default".
- `default-as-time-left`: a card that writes when its default applies as the time left ("in 23 h") where #1458 wants
  the moment ("tomorrow 07:50"): `applies_at` in `crates/deep-app/src/question/closed.rs` returns
  `format!("in {} h", …)` in place of `states::moment(…)`. The base's own env plant `default-in-hours` writes the same.
  It fails with seven lines, one per kind, each naming the moment it wanted and the line it got, e.g. "batched
  authority card …: its text snapshot leaves out the moment the default applies, its deadline "tomorrow 07:50", on its
  line "Default: Hold the push · at in 23 h"".

TWINS-RUN.txt holds both runs.

## Readings where the criteria leave a choice

- **The deadline, and when the default applies, are one moment.** Decided ("Ask deadlines and defaults") makes the
  default apply at the deadline, and #1458 has the card write "the moment its default applies" in one form. So the test
  asks for that moment once, on the default's line, and not for a second deadline string. A card that wrote the
  deadline elsewhere and the default with no moment would fail here.
- **The moment's form** is #1458's: "HH:MM" today, "tomorrow HH:MM" the next day, "Ddd HH:MM" (Mon … Sun) on another
  day, 24-hour with two-digit hours. The first draft read it as the time left ("1 d", "4 h"); #1458 came later and
  governs, so a length left fails. The fixtures' deadlines are all within the week, where the weekday form is
  unambiguous.
- **The time zone.** Neither issue names one for a test; the test fixes the process's zone to UTC before the app starts
  and computes the moment in UTC, as the first draft's AC3 redraft does.
- **"The default"** is the option the ask's `default` names, matched by its label, and it must sit on a line that names
  it as the default (the word "default"). Without that word a card that drops its default line would still show the
  default's label among its options and pass.
- **A kind's Scope fields** are matched as words, as the first draft did, and only those #327's Scope lists. Choice has
  none of its own. Exception's "what it would waive or change" and the early question's "what done means" are carried
  by the fixtures' questions ("Waive the coverage rule …, or change the rule to 70%?", "Should done include …?"), and
  their defaults ("no change", "leave the requirement out") by their default options, "Change nothing" and "Leave it
  out". The first draft also asked of unblock its where, why and cost and of taste its screen and element; #327's Scope
  doesn't list them, so this test doesn't.
- **The batched authority card** is the batch's first ask, the push, as in the first draft.
