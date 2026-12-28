# Acceptance tests for #4240: an inertia no body can have is refused

Written first, blind, from issue #4240 (title, opening paragraph, Scope, four acceptance criteria and Proof line), the
design sections it links (The physics module; Body `body@1`) and base commit `5aee25592`
(`5aee255928bfdc3877e68fb932d04ccb0f208dc9`, main), by a job that never saw an implementation, a diff of one, or any
other worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, its criteria's IDs by `scripts/proof-change.mjs`'s rule, and `node scripts/design-section.mjs --issue 4240`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/check.rs` (`check`), `src/doc.rs` (`Refusal`,
  `World`, `Body`), `src/doc/dims.rs` (`inertia`, `unrun` and their tests), `src/caps.rs` (`asked`), `src/roles.rs`
  (`TABLE`), `src/kit.rs` and `src/kit/fixtures.rs` (`kit::all`, `Fixture`), `src/golden.rs`.
- The recorded goldens that hold a world document: `docs/evidence/2010/golden-macos.json` and
  `docs/evidence/2012/golden-macos.json` (each `{world, golden: {step_hashes, …}}`), found by searching every JSON
  file at the base for `physics.world@1` beside a step hash. `tests/acceptance/2434/fixtures/before.json` holds a
  hash but no golden.
- For form: `tests/acceptance/4401` (README, BASE-FAILURE.txt, `lane.json`, a Rust child module).

## The surface

`crate::check::check(doc, asked(doc), &TABLE)`, the check every world goes through, and its
`Result<World, Vec<Refusal>>`, `Refusal { code, path, actual, what }`. The reader of a body's `inertia` is
`dims.rs`'s, which the check calls; the tests never reach it directly, so where the bound lives is the implementer's.
The fix is read from the refusal's `what` text, since `Refusal` has no field for it: the numbers in `what`, in order,
must hold `1, 1, 5` and `1, 1, 2` each in a row, so `[1, 1, 2]`, `[1.0, 1.0, 2.0]` and `1, 1, 2` all read.

## Readings where the issue leaves a choice

- The worlds: a 3D world of one dynamic body `spinner`, a box of half 0.5 m, mass 1 kg, with the inertia under test,
  so the path is `bodies/spinner/inertia`. "Checks clean" is `check` returning `Ok` with
  `bodies["spinner"].inertia` equal to the written triple.
- Criterion 1: `[1, 1, 5]` is refused with a refusal of code `out_of_range` at `bodies/spinner/inertia` whose
  `actual` is `[1, 1, 5]` and whose `what` says the three values and the fix `[1, 1, 2]`. The bound for `[1, 1, 5]`
  is 2, the other two together, which the fix also says. Other refusals beside it aren't judged.
- "Each order of the three values": all six permutations (three distinct for `[1, 1, x]`), each checked.
- "1 part in 10⁶ of it": `2.000001` is over 2 by 5·10⁻⁷ of the largest, `2.00001` by 5·10⁻⁶, so either reading of "it"
  (the largest or the sum) gives the same verdicts.
- Criterion 3, "check as at the merge base": each world's reading is `clean <sha256>` of the `{:?}` of the `World`
  `check` returns, or `refused <sha256>` of the `{:?}` of its refusals. `base-readings.json` is to hold every reading at the
  base, taken by the first base run from the same test (see "Filling base-readings.json"), keyed `kit/<fixture name>` for each of
  `kit::all()` and by path for the two goldens. A world in both must read the same; a world at the base must still
  be in the kit; a kit world that isn't in `base-readings.json` (one added since the base) must check clean.
- "#2242's hoop among them": #2242 is open and not merged at the base, so no hoop fixture is in `kit::all()` there.
  When it merges, its worlds are kit worlds new since the base and must check clean under the test above. And
  `ac3_a_ball_declaring_a_hoops_moments_checks_clean_in_each_order` checks a body declaring a hoop's moments, mass
  0.3 kg and radius 0.07 m, `[0.00147, 0.000735, 0.000735]` (on the bound, as a flat ring is) in each order.
- "Step hashes unchanged": the `World` `check` returns is everything the backend builds a run from, so a `World`
  identical to the base's, compared through its whole `{:?}`, steps to the base's hashes. No backend is reached here:
  `deep-canvas-physics` has no backend, and the issue's change is the check. The goldens' recorded step hashes are
  replayed by the existing `tests/acceptance/2012` suite (`ac3-goldens-on-linux.test.ts`, on the reference Mac),
  which this folder reuses rather than repeats.
- Criterion 4: a 2D world (`dimensions: 2`) of one dynamic circle body `spinner` with inertia `5`, `[1, 1, 5]` or
  `[1, 2, 3]`. "Checks as at the merge base" is the base's exact refusal list: one `physics.unsupported` at
  `bodies/spinner/inertia` with the written value and the base's `what`.

## Criteria → tests

| Criterion | Tests in `inertia.rs` |
|---|---|
| AC1 `#4240.e3edb12f` `[1, 1, 5]` refused with `out_of_range`, the values and the fix `[1, 1, 2]`; `[1, 2, 3]` and `[2, 3, 4]` clean | `ac1_inertia_1_1_5_is_refused_with_its_values_and_the_fix_1_1_2_while_1_2_3_and_2_3_4_check_clean`; planted twin: `ac1_the_planted_reader_holding_each_moment_only_above_0_fails_the_same_judge` |
| AC2 `#4240.88223d79` `[1, 1, 2.000001]` clean, `[1, 1, 2.00001]` refused, each order | `ac2_1_1_2_000001_checks_clean_and_1_1_2_00001_is_refused_in_each_order`; planted twins: `ac2_planted_readers_with_no_tolerance_or_one_part_in_10_to_the_5_fail_the_same_judge` |
| AC3 `#4240.30291390` kit worlds and recorded goldens' documents check as at the base, step hashes unchanged | `ac3_every_kit_world_and_recorded_goldens_document_checks_as_at_the_base`, `ac3_a_ball_declaring_a_hoops_moments_checks_clean_in_each_order`; planted twin: `ac3_a_planted_reader_that_sorts_each_bodys_moments_fails_the_same_judge` |
| AC4 `#4240.52abc841` a 2D world's body with an inertia above 0 checks as at the base | `ac4_a_2d_worlds_body_with_an_inertia_above_0_checks_as_at_the_base`; planted twin: `ac4_a_planted_reader_that_bounds_a_2d_worlds_moments_too_fails_the_same_judge` |

The planted twins are in the test file, each a checker built around `check` with the issue's wrong program, run
through the same judge as the real `check`, which must fail it:

- `holds_each_moment_only_above_zero`: the issue's planted reader. It is also the base reader itself, so the base
  run of the AC1 test is its failing reading: `[1, 1, 5]` checks clean there.
- `refuses_any_excess_at_all` and `allows_one_part_in_ten_to_the_five`: no tolerance, and ten times the issue's.
- `sorts_each_bodys_moments`: a reader that reorders the moments it holds, which changes the pendulum arm's
  `[0.018, 0.018, 0.0004]` in the kit's `frames` fixture.
- `bounds_a_flat_worlds_moments_too`: the bound held in a 2D world as well.

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --stall 720 -- cargo test -p deep-canvas-physics --lib --locked acceptance_4240
```

On the Spark, inside the frame the machine's coordinator asks for (`-j 1`, a guard, a unit). No hub, network, model,
GPU or timing. The folder runs alone (`lane.json`): it is a Rust child module, not a vitest file.

## What the implementer adds outside this folder

At the end of `crates/deep-canvas-physics/src/check.rs`:

```rust
#[cfg(test)]
#[path = "../../../tests/acceptance/4240/inertia.rs"]
mod acceptance_4240;
```

The tests reach `crate::check::check(&Value, &Caps, &[Row]) -> Result<World, Vec<Refusal>>`, `crate::caps::asked`,
`crate::roles::TABLE`, `crate::kit::all()` (each `Fixture`'s `name: String` and `world: Value`),
`crate::doc::{Refusal, World}` (`World.bodies: BTreeMap<String, Body>`, `Body.inertia: Option<[f64; 3]>`,
`Refusal { code: &'static str, path: String, actual: Value, what: String }`) and
`deep_canvas::canon::sha256_hex`. A fix keeps those names and shapes. Nothing else is needed: no planted name,
feature or `Cargo.toml` entry, since the planted twins are in the test file.

## Filling base-readings.json

The base run that takes the readings did not run (below), so `base-readings.json` holds only a seed,
`{"seed-of-the-base-reading": ""}`. It must be filled by the first base run, before the AC3 test proves anything.
With the wiring above added at base commit `5aee25592`, run
`cargo test -p deep-canvas-physics --lib --locked acceptance_4240::ac3_every_kit_world`. It fails on the seed and
prints one line starting `READINGS `. Write that line's JSON object, keys sorted, into `base-readings.json`, then
run the whole folder at the base for `BASE-FAILURE.txt`. Take it at the base, never at the change: readings taken
from an implementation prove nothing.

## On the base

See `BASE-FAILURE.txt`: INCONCLUSIVE. The base run had no grant within AGENTS.md's one-hour bound and was withdrawn,
so `inertia.rs` is uncompiled and the file gives each test's expected base reading, read from the base's code, not
observed.
