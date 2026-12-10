# Acceptance tests for #4416: the question card's OS-confirmation binding, press-timestamp arming, and re-arming

These were written first and blind. The job saw only issue #4416, the design and base commit `5aee25592`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4416 as of December 3, 2026: its evidence note, three findings, Scope, four acceptance criteria and Proof,
  and its one comment. The note and the comment say finding 3 is wrong on main: `Machine::rearm(on, visible, t)`
  exists. So criterion 4 drives the base's own transitions: a moved slot or changed text is `present(t, slot)`, and a
  covered window is `rearm(Rearm::Occluded { seen: false }, ..)`. No new `slot_changed`, `occluded` or
  `content_changed` is assumed.
- The design: `node scripts/design-section.mjs --issue 4416`, chiefly the Trusted ring row ("arms after a short
  interval, re-arms when it moves, is covered or changes, refuses synthetic clicks") and Decided: Clicks on the
  question card ("Each OS confirmation answers one card once: it's asked after the option is chosen, its prompt names
  the question and the option, and it's never cached or reused"). Also AGENTS.md and GLOSSARY.md.
- The base, read for surfaces and never for expected values: `crates/deep-app/src/arming.rs` (`Machine`),
  `crates/deep-app/src/question.rs` and `question/took.rs` (the `Controller`'s calls into it), and
  `crates/deep-replica/src/replica.rs`. For format: `tests/acceptance/4471`, `tests/acceptance/4479/model.test.ts` and
  `tests/acceptance/327`.

The surfaces the tests name, as the brief for this job fixed them:

- `deep_app::arming::ConfirmationId(pub u64)`, Copy, Eq and Debug.
- `Outcome::NeedsConfirmation { seq, option, prompt: ConfirmationId }`.
- `Machine::confirmed(&mut self, prompt: ConfirmationId, confirmed: bool) -> Outcome`.
- `Machine::confirming(&self) -> Option<Confirming>`, with `pub struct Confirming { pub prompt, pub seq, pub option }`.
- Host time reaches the machine only through `Machine::tick(t)` and a hardware press's own timestamp. Every other
  `Machine` method keeps its base signature.
- The model is `formal/tla-trust/QuestionCardArming.tla` with `QuestionCardArming.cfg`.

## Run them

```sh
npm ci
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/4416
node node_modules/typescript/bin/tsc -p tests/acceptance/4416/tsconfig.json
cargo test --locked -p deep-app --test acceptance_4416_arming
```

Without `JAVA` and `TLA2TOOLS`, `model.test.ts` throws `BLOCKED:`. The Rust tests run only after the wiring below.

The suite has no `lane.json`. Nothing in it needs the alone block: no binary under `target/`, no timing gate and no
shared resource. `model.test.ts` runs in the parallel block, and `arming.rs` runs under cargo.

## Wiring the Rust tests

The implementer adds this wiring. It is not in the base. `arming.rs` uses only `deep_app::arming`'s public API. Add
to `crates/deep-app/Cargo.toml`, beside the other `acceptance_*` entries:

```toml
[[test]]
name = "acceptance_4416_arming"
path = "../../tests/acceptance/4416/arming.rs"
```

## Criteria and tests

| Criterion | Test | At base |
| --- | --- | --- |
| 1 `#4416.6cbeb157` | `model.test.ts`: TLC checks `formal/tla-trust/QuestionCardArming.tla` with its `.cfg` and finds 0 violations of `NoEarlyArmingBeforeRealHostTime`, `NoArmedWhileMovedOrCovered`, `NoConfusedDeputyOptionSwap` | Fails: the `.tla` does not exist |
| 2 `#4416.6cd0bd00` | `arming.rs` `c2_overlapping_untrusted_clicks_on_option_0_then_1_and_the_os_confirming_prompt_p0_never_answers_option_1`: P0's yes answers option 0 or nothing | Fails: does not compile (no `ConfirmationId`, no `prompt` field, `confirmed` takes one argument) |
| 2 `#4416.6cd0bd00` | `arming.rs` `c2_an_os_prompt_answers_only_the_option_it_was_opened_for_and_an_id_never_issued_answers_nothing`: `confirming()` holds P0, seq 1 and option 0; a yes to an id never issued answers nothing; P0's yes answers option 0 | Fails: does not compile |
| 3 `#4416.2ca19243` | `arming.rs` `c3_a_synthetic_repeat_or_off_option_press_down_stamped_since_plus_arm_after_never_arms_before_real_host_time_does`: synthetic, accessibility, repeat and off-option downs stamped `since + 500` at host time `since + 499` leave the card presented; `tick(since + 500)` arms it | Fails: does not compile. The base's `press_down` calls `tick(press.t)` first, so it would arm |
| 4 `#4416.b424ab10` | `arming.rs` `c4_moving_the_slot_by_1_pt_covering_the_card_or_changing_its_text_while_armed_disarms_it_cancels_its_down_and_prompt_and_needs_a_fresh_500_ms`: for each change, with a hardware down held and an untrusted prompt open, the card is presented at once, the prompt is gone, it doesn't re-arm 499 ms on and does 500 ms on; then the old prompt and the old down answer nothing | Fails: does not compile |

Every Rust test fails at the base on the build, against the new surfaces, so the base counts as failing for criteria
2 to 4. That is not a behavioural failure. The twins below give each Rust criterion one.

### Twins

Each twin is a `lines.json` that edits `crates/deep-app/src/arming.rs`. It finds only a signature line the brief
fixes, so it applies to any implementation that keeps those signatures.

| Criterion | Twin | Wrong program | Fails |
| --- | --- | --- | --- |
| 2 `#4416.6cd0bd00` | `confirmed-answers-the-pending-prompt` | `confirmed` ignores the prompt id it is given and answers whatever `confirming()` holds: the criterion's "planted `confirmed(bool)` without nonce binding" | The never-issued id answers option 0 |
| 3 `#4416.2ca19243` | `press-down-ticks-on-its-own-stamp` | `press_down` calls `self.tick(press.t)` before any check, as the base does | The spoofed down arms the card at host time `since + 499` |
| 4 `#4416.b424ab10` | `covering-keeps-the-card-armed` | `rearm` returns at once for `Occluded { seen: false }` | Covering leaves the card armed |

Criterion 1 has no twin. A wrong model's lines don't exist yet. Its wrong program is the base reading the issue
describes: one pending slot and `confirmed` with no prompt id. TLC must report a `NoConfusedDeputyOptionSwap`
violation on that model. The implementer can show that once, by hand.

### How the tests were checked before the implementation

The tests and twins were run once against a scratch adaptation of the base. It was never committed, and was reverted
after the run. In that adaptation:

- `ConfirmationId` and `Confirming` were added.
- One pending prompt was kept, and a new untrusted click replaced it.
- `confirmed` answered only its own prompt.
- `press_down` ticked only for a trusted, on-option, non-repeat press.

All four Rust tests passed on it, and each twin failed its criterion's test. That shows the tests can pass and that
each twin is caught. It does not show that the implementation is right. See `BASE-FAILURE.txt`.

## Readings

See `BASE-FAILURE.txt`: one run at the base, and one on the scratch adaptation and each twin.
