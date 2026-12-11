# Acceptance tests for #4232: friction and bounce by pair of materials

Written first, blind, from issue #4232 (title, opening paragraph, Scope, eight acceptance criteria and Proof line), the
design sections it links (The physics module; Contact material; World and backend `physics.world@1`) and base commit
`010bab90b` (main), by a job that never saw an implementation, a diff of one, or any other worktree, branch, stash or
pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

- The issue, its criteria's IDs by `scripts/proof-change.mjs`'s rule (`criterionId`), and
  `node scripts/design-section.mjs --issue 4232`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/kit.rs` (`Fixture`, `Measure::Travel`,
  `Measure::Apex`, `Measure::Sink`, `Tolerance`, `run`, `Planted`, a row's `fixture`, `measured`, `answer`, `what`),
  `kit/fixtures.rs` (`world`, `floor`, `slide`, `bounce`), `kit/small.rs` (`small_stack`), `kit/soft.rs` (a rope),
  `small.rs` (the `physics.small_body` lint), `doc.rs`; `crates/deep-physics-rapier/src/lib.rs` (`Twin`, `Rapier`),
  `runner.rs` (`Run::new`, `Run::answer`: `check`, `bake`, `restore`), `runner/posed.rs`, `runner/timeline.rs`
  (`seek`), `runner/dims.rs` (a checkpoint restored), `runner/contact.rs` (`planted`), `scripts/physics-wasm32.mjs`,
  `scripts/physics-budget.mjs`.
- For form: `tests/acceptance/4233` and its wiring files, and `tests/acceptance/2317/ac4-budget.test.ts` with the
  helpers it imports from `1921`, `2011` and `2317`.

## The surface

- The behavior kit: `kit::run` over `Fixture`s, on `Rapier::default()` with its public `twin` set, as 4233's suite
  runs it. The fixtures in `pairs.rs` are this suite's own copies of the issue's worlds, so the tests don't depend on
  the names the implementer gives the kit's fixtures.
- The runner `deep_physics_rapier::runner::Run`: `check` (refusals and the lint), `bake`, `seek`, `restore`.
- The kit's data `kit::all()`, and on wasm32 `node scripts/physics-wasm32.mjs` answering `{"call":"behavior_kit"}`.
- The step budget: #2011's `node scripts/physics-budget.mjs`, through #2317's helpers.

## Readings where the issue leaves a choice

- The field is `contact_pairs`, as drafted, rows `{between: [id, id], friction?, restitution?}`. A rename needs a
  blind redraft.
- AC1's world: 120 Hz, 4 substeps, g 9.81, combine `{friction: geometric, restitution: max}`, materials `a`, `b`, `c`
  and `f` each friction 0.5, restitution 0, density 1 (a box of side 1 m is 1 kg); a static floor of half
  `[30, 0.1, 10]` whose top is y = 0; boxes `box_a`, `box_b`, `box_c` at x = −15, y = 0.5, z = −3, 0, 3, `sleep:
  false`, at 5 m/s along +x; rows `[a, f]: {friction: 0.3}` and `[b, f]: {friction: 0.05}`; `checkpoint: {every:
  60}`. "Stop at": `Travel` from the start after step 1,440 (12 s; the slowest stops near 10.2 s). The answers are
  25 ÷ (2 μ 9.81): 4.2474, 25.484 and 2.5484 m, `Tolerance::Relative(0.01)`. One kit fixture per box, named
  `contact_pair_slide_<material>_f`.
- "Names the fixture, the pair and both values": the kit row is `fail` and its `what` holds the fixture's name (which
  holds the pair, `a_f` or `b_f`), its `measured` value and its answer. "Stops all three at 2.548 m": each box's
  `measured` within 1% of 2.5484 m; box `c`'s row, which no row names, passes and isn't judged a failure.
- "Swapped": the rows written `[f, a]` and `[f, b]`; the two bakes through the runner (1,440 steps) give the same
  `step_hashes`, built state included.
- AC2: a sphere of radius 0.1 m on material `a` at y = 1.1, a floor of `f`, both restitution 0 and friction 0.5,
  combine as above. `Apex` with base 0.1 over 240 steps: 0.25 m within 3% under `[a, f]: {restitution: 0.5}`, and 0 m
  within 1 mm (`Tolerance::M(0.001)`) under `[a, f]: {friction: 0.3}`. The issue names no planted wrapper for AC2;
  the one reading no rows is reused as its twin.
- AC3, "naming the row": the check reply holds a non-warning issue whose `what`, `fix`, `path` or `code` holds
  `contact_pairs/1` or `contact_pairs[1]`, the offending row, which every case puts second after a valid
  `[a, f]: 0.3`. The four cases: `[f, a]: 0.2` after `[a, f]`; `[glass, f]` with `glass` undeclared; `[b, f]:
  {friction: -0.1}`; `[jelly, f]` with `jelly` the `contact_material` of a three-particle `soft@1` rope. The three
  boxes' world with its two rows checks without a refusal.
- AC4, "byte-identical": the same world baked with and without its `contact_pairs`, every step hash equal, for the
  three boxes with rows `[a, b]` and `[c, c]` (boxes 3 m apart never touch; each touches only the floor) over 600
  steps, and for the small stack below over its steps. The small stack is #2308's `small_stack` from `kit::all()`,
  beside a static pad of a new material `rubber` at (1, 0.005, 0), with a declared material `ice` and rows
  `[rubber, ice]` and `[rubber, rubber]`: no row names the cubes' material. "End with the top one's centre within 2%
  of a side of 4.5 sides up": `small_stack`'s own measure (`Sink` of `cube5`, within 0.02 × 0.01 m).
- AC4, "topples them": the kit row fails, its `what` names `cube5`, and the top cube sank more than half a side.
- AC5: `small_stack`'s cubes moved to a copy of their material named `cubes`, with the row `[cubes, <the floor's
  material>]: {friction: 0.5}`. "Naming each cube and the row": for each of `cube1`…`cube5` a `physics.small_body`
  issue of severity `warning` names the cube (in `ids` or `body`) and holds `contact_pairs` in its `what`, `fix`,
  `path` or `code`. AC4's stack, whose rows name other materials, raises no such issue.
- AC6, "a seek to 1 s": a bake of the three boxes over 1,440 steps with a store, sought `to: 120` and played on to
  1,440; every hash from the restored step equals the straight bake's. "A checkpoint restored into a world built from
  the same document": the straight bake's kept checkpoint nearest step 120, given to `restore` with the same
  document, played to step 1,440; every hash from there equals the straight bake's, and each box's last `bodies` row
  equals the straight bake's, value for value.
- AC7 reads #2011's step budget (`node scripts/physics-budget.mjs`) on "the 800-body world", #1921's drop
  (`dropScene()`, world `drop`, 600 steps), as #2317's fourth criterion does, on the app host, the web host asked
  with no reference Mac. With no rows: the report lists the step's p50 and p95 on the merge base's release build and
  this one (`before` and `after`, #2317's `comparedFailures`) and the verdict is `PASS`. With every pair of its
  declared materials in a row (each unordered pair, a material with itself included, friction 0.4, restitution 0.1):
  the merge base can't read rows, so the request names no `before`, and the report must list `hosts.app.after` as
  `{p50, p95}`, five runs each, its p95s the runs it judges; the verdict there is read (PASS or FAIL) and not judged
  against the budget. Off the reference Mac or under load the reference-Mac rule reads `INCONCLUSIVE` and both tests
  fail with `INCONCLUSIVE:`, never passing.
- AC8, "once": every name in `kit::all()` is unique, and a kit fixture's world holds rows `[a, f]` friction 0.3 and
  `[b, f]` friction 0.05 (either order). Every kit fixture whose world holds `contact_pairs` is run. "On macOS arm64":
  the native kit on those fixtures, `INCONCLUSIVE:` on any other machine. "In the wasm32 build": `behavior_kit`
  through `scripts/physics-wasm32.mjs`, its `target` `wasm32-unknown-unknown`, each of those fixtures' rows `pass`.

## Criteria → tests

| Criterion | Tests |
|---|---|
| AC1 `#4232.b4d98d35` three boxes stop at 4.247, 25.48 and 2.548 m within 1%; swapped IDs hash the same; planted wrapper reading no rows fails | `pairs.rs`: `ac1_three_boxes_stop_at_4_247_m_25_48_m_and_2_548_m_within_1_percent_under_their_rows`, `ac1_swapping_the_two_ids_of_each_row_gives_the_same_step_hashes`; twin: `ac1_the_planted_wrapper_reading_no_rows_stops_all_three_at_2_548_m_and_fails_naming_the_fixture_the_pair_and_both_values` |
| AC2 `#4232.c88106f7` restitution row bounces 0.25 m within 3%; friction-only row under 1 mm | `pairs.rs`: `ac2_a_restitution_row_bounces_the_ball_to_0_25_m_and_a_friction_only_row_leaves_it_under_1_mm`; twin: `ac2_the_planted_wrapper_reading_no_rows_leaves_the_ball_unbounced_and_fails` |
| AC3 `#4232.70c385d2` four refusals, each naming the row | `pairs.rs`: `ac3_the_check_refuses_a_second_row_for_a_pair_an_undeclared_material_a_negative_friction_and_a_soft_bodys_material_each_naming_the_row` |
| AC4 `#4232.28999746` rows naming no touching pair hash as no rows; the small stack stands; planted every-pair hook topples it naming the top body | `pairs.rs`: `ac4_a_world_whose_rows_name_none_of_its_touching_pairs_steps_to_the_same_hashes_as_with_no_rows`, `ac4_five_1_cm_cubes_of_a_material_no_row_names_stand_in_a_world_whose_rows_name_others`; twin: `ac4_the_planted_wrapper_putting_every_pair_of_a_world_with_rows_under_its_hook_topples_the_stack_and_fails_naming_the_top_body` |
| AC5 `#4232.7e427a89` `physics.small_body` warns per cube naming the row; planted size-only lint fails | `pairs.rs`: `ac5_the_cubes_with_their_own_material_in_a_row_raise_physics_small_body_as_a_warning_naming_each_cube_and_the_row`; twin: `ac5_the_planted_lint_reading_only_body_sizes_passes_the_cubes_in_a_row_with_no_warning_and_fails` |
| AC6 `#4232.66ce22af` seek to 1 s equals playing; a restored checkpoint stops the boxes to the bit | `pairs.rs`: `ac6_a_seek_to_1_s_equals_playing_and_a_checkpoint_restored_into_a_world_from_the_same_document_stops_the_boxes_where_a_straight_run_does` |
| AC7 `#4232.604252ef` budgets on the reference Mac | `ac7-budget.test.ts`: `with no rows the 800-body world stays under its budget.step_p95, its step times listed beside the merge base's`, `with every pair of the 800-body world in a row the report lists the step's p50 and p95` |
| AC8 `#4232.a13f35f3` fixture in the kit once; passes on macOS arm64 and wasm32 | `pairs.rs`: `ac8_the_kit_holds_the_contact_pair_fixture_once_and_rapier_passes_it_natively_on_macos_arm64`, `ac8_rapier_built_for_wasm32_passes_the_kits_contact_pair_fixtures` |

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --stall 720 -- cargo test --locked -p deep-physics-rapier --test acceptance_4232
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/4232/ac7-budget.test.ts
```

Inside the frame the machine's coordinator asks for (grant, `-j 1`, a unit with its memory caps and disk guard).
No hub, network or model. The AC8 native test and AC7 run on the reference Mac; on another machine they read
`INCONCLUSIVE:`. The AC8 wasm32 test runs `node scripts/physics-wasm32.mjs`, which builds the crate for
wasm32-unknown-unknown. AC7 builds this checkout's and the merge base's release `deep-physics`. The folder runs alone
(`lane.json`).

## What the implementer adds outside this folder

1. `crates/deep-physics-rapier/tests/acceptance_4232.rs`:
   ```rust
   #[rustfmt::skip]
   #[path = "../../../tests/acceptance/4232/pairs.rs"]
   mod acceptance_4232;
   ```
   No `Cargo.toml` entry: it is an auto-discovered integration test of `deep-physics-rapier`.
2. Two new variants of `deep_physics_rapier::Twin`: `Twin::PairRowsIgnored` (a wrapper that reads no rows: every
   pair combines by the world's rule) and `Twin::EveryPairHooked` (a wrapper that, in a world with any row, puts
   every pair under its contact hook, so no pair keeps its contact points), each run by the kit as a
   `Rapier::default()` with its public `twin` set.
3. A planted runner name `lint_reads_body_sizes_only`, which `Run::new(Some(..))` accepts, for the
   `physics.small_body` lint that reads only body sizes (for example a `Twin::Small(Small::..)` set in
   `runner/contact.rs`'s `planted`, as `lint_reads_first_shape` is).
4. The world field `contact_pairs` (drafted name), read and refused by the check, naming a row as
   `contact_pairs/<index>` (or `contact_pairs[<index>]`), and `physics.small_body`'s issue naming `contact_pairs`.
5. The kit fixture(s) in `kit::all()` holding the three boxes' rows `[a, f]: 0.3` and `[b, f]: 0.05`.
6. `scripts/physics-budget.mjs` lists `hosts.app.after` as `{p50, p95}` when the request names no `before` (today it
   lists them only beside a `before`).
7. The tests reach only public items: `deep_canvas_physics::kit::{all, run, Fixture, Measure, Planted, Tolerance}`,
   `deep_canvas_physics::backend::Backend`, `deep_physics_rapier::{Rapier, Twin}`,
   `deep_physics_rapier::runner::Run` (`new`, `answer` with `check`, `bake`, `seek`, `restore`, and `behavior_kit`
   on wasm32), and the TS helpers of `tests/acceptance/1921`, `2011` and `2317`. A fix keeps those names and shapes.

## On the base

See `BASE-FAILURE.txt`: not run (no grant for this job). It gives each test's expected base reading, read from the
base's code.
