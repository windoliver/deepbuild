# Acceptance tests for #4868: one compile a 3D frame, core_bound on chained drivers, a warm pass for stages and press

Written first, blind, from issue #4868 (its three gaps and three acceptance criteria) and base commit `a146ff74e`
(origin/main), by a job that never saw an implementation. The issue links no design section
(`node scripts/design-section.mjs --issue 4868`). The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

AGENTS.md, GLOSSARY.md, the issue, and #4820's suite for format. At the base, for surfaces only:
`crates/deep-canvas-scene3d/src/scene/scattered.rs` (`evaluate_any` compiles through `program_any`; `placed_at` and
`elements_at` call `Program::compile` themselves), `crates/deep-canvas-scene3d/src/module.rs` (`lit` compiles once
through `program_any` + `evaluate_compiled`), `crates/deep-canvas-scene3d/src/scene/tests.rs` (a scene fixture),
`crates/deep-canvas-motion/src/program.rs` (`Program::compile`, `compile_with`, the driver loop that compiles each
driver in ID order and pushes it to `drivers` after its range check, `writes`, `item_values`),
`crates/deep-canvas-motion/src/program/groups.rs` (`core_driver`'s range check at line 661, `core_bound`,
`core_bound_in`, `slot_bound`, `bounds`), `crates/deep-canvas-motion/tests/bounds.rs` and `figures_504.rs` (driver and
stages fixtures), `crates/deep-gpu-layer/src/warm.rs` (`reachable`, `applied`), `crates/deep-gpu-layer/src/live.rs`
(a control's input sets the session's `Choices` and draws `warm::applied(payload, choices)`; the warm-up compiles
`applied` over every `reachable` state), `crates/deep-canvas-export/src/page/list.rs` (a press is up, 0, or down, its
first key's value, else 1), `crates/deep-canvas/src/document/variants.rs`, docs/canvas-primitives.md's Control
(`stages: {ID → {label, keys, shot, lit, set: {path → value}, readout}}`), and `scripts/proof-change.mjs`
(`criterionId`).

## Run them

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  cargo test --locked --no-fail-fast -p deep-canvas-scene3d --test acceptance_4868_compiles
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  cargo test --locked --no-fail-fast -p deep-canvas-motion --test acceptance_4868_chained
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  cargo test --locked --no-fail-fast -p deep-gpu-layer --test acceptance_4868_warmed
```

Give the tree its own `CARGO_TARGET_DIR`. The `[[test]]` entries are in `crates/deep-canvas-scene3d/Cargo.toml`
(`acceptance_4868_compiles`, `compiles.rs`), `crates/deep-canvas-motion/Cargo.toml` (`acceptance_4868_chained`,
`chained.rs`) and `crates/deep-gpu-layer/Cargo.toml` (`acceptance_4868_warmed`, `warmed.rs`). Nothing draws on a GPU
and nothing is timed.

## Surfaces the tests assume

- **`deep_canvas_motion::program::compiled() -> u64`** (new): how many programs `Program::compile` and
  `Program::compile_with` have built in this process so far, from any thread. A program a cache hands back without
  building it again isn't counted. It is the smallest entry that lets "compiles once" be counted from outside;
  `compiles.rs` holds one lock over both its tests so no other compile in its binary lands between two readings.
- `deep_canvas_scene3d::scene::{evaluate_any, placed_at, Labels, Outlines}` and `deep_canvas_scene3d::look::Look3`, as
  at the base. The tests call `evaluate_any(doc, t, &look, &mut Labels::new(), None, Outlines::default())` and then
  `placed_at(doc, t)`, which is one 3D frame's two evaluations of its document.
- `deep_canvas_motion::program::Program::{compile, state, evaluate, item_values, bounds}` and
  `deep_canvas_motion::eval::Validity`, as at the base.
- **`crates/deep-gpu-layer/src/warm.rs` stays a file whose only imports are other crates** (no `crate::`), with
  `pub fn reachable(&Value) -> Vec<Choices>`, `pub fn applied(&Value, &Choices) -> Value` and
  `pub type Choices = BTreeMap<String, Value>`, as at the base. The crate is a binary, so `warmed.rs` includes that file
  by `#[path]`. The input value a session gets for a stages control is the stage's ID; for a press, `1` down (it has no
  `keys`) and `0` up, as the export page reads a press.

## Criteria to tests

IDs come from `scripts/proof-change.mjs`'s `criterionId`, computed from the live issue. Rust test names start
`ac<k>_<id hex>_`, and each failure message starts `AC<k> #4868.<id>`.

| ID | Criterion | File: test | What it judges | Base |
|---|---|---|---|---|
| `#4868.5458fa94` | AC1: a 3D frame compiles its document's program once (a counting test over `evaluate_any` and `placed_at` on one frame) | `compiles.rs`: `ac1_…_evaluate_any_and_placed_at_on_one_frame_compile_the_document_once` | A scene of a camera and a box a linear channel lifts from 0 to 2 over 1 s. `evaluate_any` then `placed_at` at 0.5 s raise `compiled()` by exactly 1, and the box is placed at `[3, 1, 0]`. | build fails: no `compiled` |
| | twin | `compiles.rs`: `ac1_…_a_document_edited_between_the_two_calls_is_compiled_again_and_placed_as_edited` | `evaluate_any` on the box at x = −4, then `placed_at` on it at x = 7, at 1 s: 2 compiles, and the box is placed at `[7, 2, 0]`. A cache that ignores the document fails it. | build fails, as above |
| `#4868.f1360d34` | AC2: `core_bound` either has a failing case fixed or a property test showing the bound holds for chained drivers | `chained.rs`: `ac2_…_a_driver_reading_a_slot_a_later_driver_writes_is_held_to_its_range` | Driver `a_reads` (`x`, reading `items/a/at/pos/1`, range [0, 1]) sorts before `b_writes` (`t * 10` into that slot). Compile refuses it, or every value `a_reads` takes over the span, sampled 21 times, is inside [0, 1] and inside its bound from `bounds()`. | fails: compile takes it and `a_reads` is 1.5 at 0.15 s |
| | property | `chained.rs`: `ac2_…_every_chained_driver_compile_takes_stays_inside_its_range_and_its_bound` | 400 seeded chains of 2 to 4 drivers over six slots, IDs shuffled so a reader may sort before its writer, the first `t * k`, each next `x * s + o`, about two in three with a range. For each chain compile takes, every driver's sampled value lies inside its range and inside its bound from `bounds()`. At least 40 taken chains carry a range. | fails: the same order, a reader `d2` before its writer `d5`, reaches 1.5 outside [0, 1] |
| | twin | `chained.rs`: `ac2_…_the_property_finds_a_bound_that_reads_a_chained_slot_as_unwritten` | The same chains checked against a wrong bound: a reader's bound as if its slot held its unwritten base (the point `o`). The property must find a chain that leaves it. | passes (it bites) |
| `#4868.2e525ddc` | AC3: the warm pass warms `stages` and `press` controls as it does `choice` | `warmed.rs`: `ac3_…_every_stage_a_stages_control_changes_to_is_a_warmed_document_that_shows_the_stage` | A payload with a stages control (stages a, b, c set the ball's y to 10, 50, 70; default a), a press bound to the ball's x and a variant choice on its z. For each stage, `applied(payload, {steps: stage})`, the document a first change draws, is one of `applied` over `reachable(payload)`, and `placed_at` puts the ball at that stage's y. | fails: the base warms no stage |
| | | `warmed.rs`: `ac3_…_a_press_control_held_down_and_let_up_is_a_warmed_document_that_shows_its_value` | The same for the press down (`1`: ball x = 1) and up (`0`: x = 0). | fails: the base writes no press |
| | | `warmed.rs`: `ac3_…_a_stage_and_a_press_changed_together_are_a_warmed_document` | Stage c, press down and option `deep` at once: a warmed document with the ball at `[1, 70, −6]`. | fails |
| | reference | `warmed.rs`: `ac3_…_every_option_a_choice_control_changes_to_is_a_warmed_document_that_shows_the_option` | The same check for the choice, which the base warms: it passes on the base, so the check holds for what "as it does `choice`" names. | passes |

## Choices where the issue left one

- **"One frame".** The issue names `evaluate_any` and `placed_at`; the test calls both on one document at one time,
  which is what a frame's callers do. How the program is shared (a cache keyed by the document, or a compiled program
  passed down) is the implementer's, as long as the count over those two public calls is 1 and an edited document is
  compiled again.
- **AC2's branch.** The issue allows a failing case fixed or a property test. The suite has both: one named case (a
  reader sorting before its writer, which the base's driver loop range-checks before the writer is pushed) and a
  seeded property over chains. "The bound holds" is read as: every value an accepted driver takes lies inside its
  declared range and inside the bound `bounds()` reports for it. The property's own twin is a wrong bound it must catch;
  `core_bound` is private, so no wrong `core_bound` can be planted from outside.
- **AC3's "as it does choice".** A change of a stages or press control must draw a document the warm pass already
  reached, as a choice's does, and it must show the stage's `set` or the press's value where it binds; a warm pass
  that enumerates a state but draws it the same as the default fails the second half.

## Not tested here

At the base, AC1's placement assertions were not reached: its build stops at the missing counter (BASE-FAILURE.txt).


That the live session's first stages or press change compiles no pipeline on a GPU (the #432 suite's reading); this
suite judges the warm pass's states, which the session draws through `applied`.
