# Acceptance tests for #4924: the operator check refuses an integer step that can leave the i32 range

Written first, from issue #4924 (its What happens, Scope, three acceptance criteria and Proof line) and base commit
`c14ec6f57` ("Merge pull request #4614 …", main), by a job that never saw an implementation. The issue links no
design section (`node scripts/design-section.mjs --issue 4924` prints none). The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4924: What happens, Scope ("an i32 step that can leave the i32 range is refused unless its input declares a
  range that keeps it in, or a guard step bounds it"), the criteria and Proof ("Fast tests in `deep-canvas-effects`'s
  check, on real operators").
- At the base, for surfaces and conventions only: `crates/deep-canvas-effects/src/check.rs` (`read_and_check`,
  `read_and_check_with`, `CheckOptions` and its planted flags `carried_exact`, `skips_bound`, `unit_float_textures`,
  `Checked.class`, `input_class`), `check/inner.rs` (`stepped_rules`, the class of a stepped operator),
  `graph.rs` (`Issue`, `Issue::to_json`, `Class`, the input reader: a storage input's `step: previous` and `range`),
  `graph/read.rs` (`stepped`, `carry`, `elements`, `ns_per_element`), `values.rs` (the value proof: `seed`, `int`,
  `refuse`, `origin_of`, `Why`); `particles/stepped/ops.rs` (a shipped stepped operator's JSON form).
- Sibling suite for form: `tests/acceptance/1397/` (README, `lane.json`, `common.rs`, `textures.rs`) and its
  `[[test]]` entries in `crates/deep-effects-render/Cargo.toml`; `scripts/proof-change.mjs` (`criterionId`),
  `scripts/lanes-lists.mjs` (how `lane.json` is read).
- Not seen: any branch, worktree, PR (#4912 included), session, `docs/evidence/4284`, or other issue's comments.

## Run them

Two Rust integration tests of the operator check. They are `[[test]]` targets of
`crates/deep-effects-render/Cargo.toml` (`acceptance_4924_overflow` and `acceptance_4924_planted`, each `path =
"../../tests/acceptance/4924/<name>.rs"`), beside 1397's and for 1397's reason: `deep-canvas-effects`' canvas lint
reads only files inside that crate, and a target rooted outside it is a finding there. That is the only change outside
this folder. The tests call only `deep_canvas_effects`.

```sh
cargo test --locked -p deep-effects-render --test acceptance_4924_overflow --test acceptance_4924_planted
```

Each file is its own test binary, so AC3's planted flag, which the base lacks, fails only `planted.rs`'s build;
`common.rs` is shared by `mod common;`. They need no GPU and read no clock. `lane.json` keeps the folder alone for its
build (deep-effects-render builds wgpu and naga).

## Surfaces the tests rely on

Present at the base: `deep_canvas_effects::check::{read_and_check, read_and_check_with, CheckOptions, Checked}`,
`Checked.class`, `graph::{Issue, Class}`, `Issue::to_json`, `Class::name`; the refusal code `operator.value` and its
`step` and `input` fields (as #1397's value proof writes them); a stepped compute operator's JSON as the base reads it
(`stepped: {rate}`, a storage input `from: {storage: {op, output, step: "previous"}}` with an optional `range: [lo,
hi]`, an output's `carry: {every, budget}`).

New, named by this job where the issue gives no name (an implementation builds exactly these, or disputes them):

| Surface | Used by | Why this name |
|---|---|---|
| `CheckOptions { skips_integer_steps: bool }`, off in every real build as the other flags | AC3 | The planted check the criterion names, "a planted check that skips integer steps": with it on, the value proof takes no integer step's overflow as a refusal (the base's behavior), so criterion 1's operator is accepted. |
| The refusal of criterion 1 is an `operator.value` issue (the code the value proof already refuses a float step with) whose `step` is the add's step ID and that names the carried input | AC1, AC3 | "Covers integer steps as it covers float steps": the same refusal. Read through `to_json`. |

Not pinned: message text; the `why` word (the issue names none; the base's `Why::Overflow`, `overflow`, would fit);
the `op` field; which field names the input (a value equal to `prev`, or a path ending `/prev`, anywhere but
`message`).

## Fixtures

One operator, `count`, an agent's (`origin: composed`) stepped compute operator at 120 steps a second over 64
elements: its input `prev` is the i32 storage `state` as the previous step left it (64 slots); steps `e =
element@1`, `x = read@1(prev, e)`, `n = add@1(x, 3)`, `w = write@1(state, e, n)`; output `state`, i32 × 64, carried
every 60 steps within 65,536 bytes; cost 1 ns an element. With no range on `prev`, `x` may be `i32::MAX` and `x + 3`
leaves the range (AC1, AC3). The twin declares `prev`'s `range: [-1000, 1000]`, so `n` is in [-997, 1003] (AC2).

## Criteria to tests

IDs are `#4924.` and the first 8 hex digits of SHA-256 of each criterion's text (`criterionId`; the issue lists its
criteria as a numbered list, so the IDs are computed from each item's text). Every test's name starts `ac<n>_<id>`.

| Criterion | Test | Asserts | Wrong program it fails on |
|---|---|---|---|
| `#4924.ce3c110b` undeclared i32 add refused, naming step and input | `overflow.rs` `ac1_ce3c110b_…` | `read_and_check` refuses `count` with an `operator.value` issue whose `step` is `n` and which names `prev` | the base (an integer step's overflow widens to the whole i32 range, never refused: `values.rs` `int_lane`); a refusal that names neither the step nor the input |
| `#4924.e745be33` declared range accepted, `exact` | `overflow.rs` `ac2_e745be33_…` | `read_and_check` accepts `count` with `prev` in [-1000, 1000], and its `Checked.class` is `Class::Exact` | a check that refuses every carried i32 add (ignores the declared range, e.g. `read@1` giving the whole i32 range as at the base); one that lowers the class |
| `#4924.dd304654` planted check skipping integer steps | `planted.rs` `ac3_dd304654_…` | under `skips_integer_steps` the check accepts criterion 1's operator, and criterion 1's judge (`overflow_refusal_failures`) fails it | (the plant itself) |

## Readings where the issue leaves a choice

- **"An i32 stepped operator whose add can leave the i32 range"**: an `add@1` of the carried value and the literal 3;
  any carried i32 with no declared range can be `i32::MAX`.
- **"Naming the step and the input"**: the issue's `step` field equals `n`, and some field other than `message`
  holds `prev` (or a path ending `/prev`).
- **"Stays `exact`"**: `Checked.class == Class::Exact`, the issue's own word. At the base a stepped operator's class
  is at least `same_machine` whatever its steps (`check/inner.rs`, "State a stepped operator carries between frames
  repeats only on the machine that stepped it"), so this half fails at the base too, unless the base reads the
  fixture otherwise; the issue says the base "accepts it as `exact`". If the class rule is out of #4924's scope, the
  dispute goes to a blind redraft, not an edit here.
- **"A planted check that skips integer steps"**: a `CheckOptions` flag, as the check's other planted programs are.
- **The test's home**: `deep-effects-render`'s `[[test]]` targets, as #1397's are; they test `deep-canvas-effects`'s
  check through its public entry.

## Base run

Not made: the coordinator approved the run but gave no GO within the job's 10 minutes, so nothing was built or run.
Read from the base's code, the expected result is: AC1 fails (the operator is accepted: `values.rs`'s `int` widens an
overflowing integer step to the whole i32 range and refuses nothing), AC2 fails on its class (`same_machine`, unless
the base reads the fixture otherwise), and `planted.rs` doesn't compile (`CheckOptions` has no
`skips_integer_steps`), which is no base red for AC3 by itself.

Run it from a clone outside `~/deepbuild` or from a worktree at main's head: a worktree under `~/deepbuild` at an
older base also reads the main checkout's `.cargo/config.toml`, whose `[patch]` table names vendored crates the base
lacks, and `cargo … --locked` then exits 101 before any test (`cargo metadata --locked --offline` shows it, with the
base's own manifests too).
