# Acceptance tests for #3930: the GPU surface ring never shows an older frame and never freezes on a lost completion

Written first, blind, from issue #3930 (its body and its two acceptance criteria) and base commit `0c4a8e6a2`
(origin/main), by a job that never saw an implementation; none existed. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

AGENTS.md, GLOSSARY.md (GPU surface, slot), `docs/canvas-primitives.md`'s GPU surface section (the issue links no
section through `node scripts/design-section.mjs --issue 3930`; the issue names this one), and at the base, for
surfaces only: `crates/deep-gpu/src/ring.rs` (`Ring::new`, `record`, `take_record`, `begin`, `gpu_done`, `latch`,
`hide`, `sampled`, `completed`, `on_screen`, `Mark`, `audit`), `crates/deep-gpu/src/view.rs` (`Ui::latch`,
`committed`, `completed`, `retire`; `View::recover` and `rebuild`, which abandon in-flight renders but leave retiring
slots as they are), `scripts/proof-change.mjs` (`criterionId`), `scripts/lanes-lists.mjs` (lane.json), and suites
1414 and 4820 for format.

What the base does, by reading: `latch` shows the newest ready slot by frame among the ready slots only, never comparing
it with the frame on screen, so a frame signalled done after a newer one was latched replaces it. A retiring slot frees
only when every command buffer that sampled it completes; nothing bounds that wait, and `audit` has no rule about it, so
on a 2-slot ring one lost completion leaves `begin` with no free slot for every later frame while `audit` returns `Ok`.
`on_screen` returns the first slot in state `on_screen`, which can be a retiring one, so these tests read the frame on
screen from `latch`'s answer, not from `on_screen`.

## Run them

**The implementer adds these entries** (this job may write only here):

```toml
# crates/deep-gpu/Cargo.toml
# Issue #3930: the acceptance tests, written blind in tests/acceptance/3930.
[[test]]
name = "acceptance_3930_latch"
path = "../../tests/acceptance/3930/latch.rs"

[[test]]
name = "acceptance_3930_retiring"
path = "../../tests/acceptance/3930/retiring.rs"
```

Then, from the worktree root:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 30 -- \
  cargo test --locked --no-fail-fast -p deep-gpu --test acceptance_3930_latch --test acceptance_3930_retiring
```

No GPU: both files drive the ring as plain data. `retiring.rs`'s first test paces its 1,000 frames 16 ms apart (one
60 Hz frame), about 17 seconds, so a bound counted in time and one counted in frames both have room to act.

## Criteria → tests

IDs come from `scripts/proof-change.mjs`'s `criterionId`, computed from the live issue's checkbox lines. Rust test
names can't hold `#` or spaces, so each test's name starts `ac<k>_<id hex>_` and each failure message starts
`AC<k> #3930.<id>`.

| ID | Criterion | File: test | What it judges | Base |
|---|---|---|---|---|
| `#3930.2611edb9` | AC1: `latch` never presents a frame older than the one on screen | `latch.rs`: `ac1_…_a_frame_signalled_done_after_a_newer_frame_is_on_screen_is_never_presented` | A 2-slot ring begins frames 1 and 2; frame 2 is signalled done and latched; then frame 1 is signalled done. The next `latch` still answers frame 2. Frame 3 then takes a slot (the refused frame doesn't hold one for good) and is presented, and the fence record's `Shown` frames never go down. | fails: the latch after frame 1's late `gpu_done` answers frame 1 |
| | twin | `latch.rs`: `ac1_…_frames_signalled_done_in_order_are_each_presented_in_turn` | Ten frames on a 2-slot ring, each done, latched, sampled by its GPUI buffer and completed in order, are each presented once, in order. A latch that refuses every replacement, or one that freezes, fails it. | passes |
| `#3930.a0136b71` | AC2: a retiring slot whose reader completion never arrives is bounded or reclaimed, or flagged by `audit()` and recovered on view or device reset, rather than skipping frames forever | `retiring.rs`: `ac2_…_a_two_slot_view_whose_lost_completion_never_arrives_presents_frames_again_or_audit_flags_it_and_a_reset_recovers` | A 2-slot ring shows frame 1, GPUI buffer 1 samples it and never completes; frame 2 replaces it, so frame 1's slot retires. Then 1,000 frames (3 to 1,002) are attempted, 16 ms apart, each latched, sampled by its own GPUI buffer and completed, as GPUI keeps committing. It passes if frame 1,002 is on screen at the end (the wait was bounded or the slot reclaimed). Otherwise `audit` over the record must return an error, and after `hide()` the next ten frames must each be presented. | fails: 1,000 of 1,000 frames skipped, frame 2 stays on screen, audit reports clean |
| | twin | `retiring.rs`: `ac2_…_a_two_slot_view_whose_every_completion_arrives_skips_no_frame_and_audits_clean` | The same view, but buffer 1 completes before frame 3. Frames 3 to 12 are each presented, none is skipped and `audit` returns `Ok`. An audit that flags every record, or a reclaim that breaks a healthy view, fails it. | passes |

The planted wrong program for each criterion is the base's own `ring.rs`: both first tests fail on it for the reason
the issue reproduced. Each twin is the contrasting healthy case, which passes at the base and fails a fix that
over-reaches.

## Choices where the issue left one

- **Generation.** The tests take the frame number given to `begin` as the frame's sequence: GPUI's frames and the
  renderer's frames both count up, and the issue's "older" is read as a lower frame number.
- **The view or device reset.** The ring's own reset is `hide()` ("the view closed or its device was lost"). A fix that
  recovers through a new method reachable only from `View` would need this file redrafted; the tests name no surface the
  issue doesn't.
- **Which outcome AC2 takes.** Either is accepted: frames presented again within the 1,000 paced attempts, or a flag in
  `audit` plus recovery after `hide()`. What fails is the base's outcome, every frame skipped with a clean audit.
- **What the flag says.** The test asks only that `audit` returns an error over the stuck run. The twin asks that it
  returns `Ok` over a healthy one, so a flag on every record fails.
- **After a reclaim.** If buffer 1 completes after its slot was reclaimed, nothing here judges it.

## Not tested here

Whether the vendored GPUI patch loses completions in production (the issue says it wasn't established), and the `View`
and app wiring of whatever reset a fix adds.
