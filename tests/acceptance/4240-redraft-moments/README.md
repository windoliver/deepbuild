# Blind redraft for #4240: a body's three moments are held to the law no body breaks

Written blind from issue #4240's body (opening paragraph, Scope, acceptance criteria, Proof) and base commit
`1dd40ad06a66033116e361d65cf9477624fc6047` (main), by a job that never saw an implementation diff, the first
draft (`tests/acceptance/4240/` or any other `4240-*` folder), its wiring files, any other worktree, branch, stash
or pull request. It covers three of the issue's four criteria; the third (the behavior kit's worlds and the
recorded goldens) is another job's.

## What was read

- The issue body through `gh issue view 4240 --json body`. `node scripts/design-section.mjs --issue 4240` printed
  `BLOCKED` (the issue is closed, so not among the open issues it reads), so the design sections the issue links
  (The physics module; Body `body@1`) were not read.
- `AGENTS.md`, `GLOSSARY.md`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/check.rs` (`check`), `caps.rs` (`asked`,
  `RAPIER3D`, `RAPIER2D`), `roles.rs` (`TABLE`), `doc.rs` (`Refusal`, `read`), `doc/dims.rs` (how a body's
  `inertia` is read, and what a `dimensions: 2` world refuses as not run yet), `inertia.rs`, `lib.rs` (`Planted`:
  no planted name covers this issue).
- For form only: `tests/acceptance/4401/` (README.md, BASE-FAILURE.txt, lane.json),
  `tests/acceptance/4398-redraft-amended/lane.json`, `crates/deep-physics-rapier/tests/acceptance_4401.rs`.

## The surface

`deep_canvas_physics::check::check(doc, asked(doc), &TABLE)`, the check a world document passes before it runs,
called on a whole `physics.world@1` document; each criterion reads the `Refusal`s it returns (code, path, actual,
what). The suite is `moments.rs`, wired as a cargo test target of `deep-physics-rapier` by
`crates/deep-physics-rapier/tests/acceptance_4240_redraft_moments.rs` (a `#[path]` module, as 4401's wiring
file is), so it reaches the module crate only through its public entry and needs no edit to any source file.

## Readings where a criterion leaves a choice

- Criterion 1: the world is one dynamic body `top` of mass 1 on a unit box. "Naming `bodies/<id>/inertia`" is the
  refusal's path, `bodies/top/inertia`, and the only refusal. "The three values" is the refusal's `actual`
  equal to `[1, 1, 5]` and its `what` holding `[1, 1, 5]`; "the fix `[1, 1, 2]`" is its `what` holding
  `[1, 1, 2]`. The flat plate's `[1, 2, 3]` and `[2, 3, 4]` must raise no refusal at all.
- Criterion 1's planted reader: a check that holds each moment only above 0, built as the real check on the
  document with a triple of moments above 0 taken out (so it is read as if declared lawful). It passes the
  three-moments-above-0 check (a `[1, 1, 1]` body checks clean) and must fail the refusal test.
- Criterion 2: "in each order" is the three places the odd value can take, `[1, 1, x]`, `[1, x, 1]`, `[x, 1, 1]`.
  Each of `x = 2.000001` raises no refusal; each of `x = 2.00001` raises exactly one `out_of_range` at
  `bodies/top/inertia`. Its twin is a reader that bounds only the last moment by the others' sum, so it refuses
  `[1, 1, 2.00001]` and lets the other two orders through.
- Criterion 4, "checks as at the merge base": the base here already holds #4240, so the merge base's behavior is
  read from the issue's Scope ("A 2D world's one moment has no such bound and is held as today") and from what
  `doc/dims.rs` names as `#2098`'s, not #4240's: a `dimensions: 2` world refuses a body's `inertia` with
  `physics.unsupported` at its field, as not run in a 2D world yet, whatever its value. So a dynamic body on a
  circle in a `dimensions: 2` world, with `inertia` 2.5, 1e-9, 1e9, `[1, 1, 5]` or `[1, 2, 3]`, must raise
  exactly one refusal, `physics.unsupported` at `bodies/top/inertia`, and no `out_of_range`. Its twin is a
  reader that also holds a 2D body's inertia to the solid law, refusing a single moment or `[1, 1, 5]` with
  `out_of_range`.
- Each twin runs the criterion's own judge on its planted reader through `catch_unwind` and passes only when
  that judge panics.

## Criteria, tests and twins

| ID | Test | Twin |
| --- | --- | --- |
| #4240.e3edb12f | `ac1_inertia_1_1_5_is_refused_naming_its_values_and_the_fix_1_1_2_while_lawful_triples_check_clean` | `ac1_twin_the_planted_reader_holding_each_moment_only_above_0_fails_the_refusal_test` |
| #4240.88223d79 | `ac2_one_part_in_a_million_over_checks_clean_and_ten_are_refused_in_each_order` | `ac2_twin_a_reader_bounding_only_the_last_moment_fails_the_bound_test` |
| #4240.52abc841 | `ac4_a_flat_worlds_body_with_any_inertia_above_0_checks_as_at_the_merge_base` | `ac4_twin_a_reader_holding_a_flat_inertia_to_the_solid_law_fails_the_flat_test` |

## Run it

```sh
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-physics-rapier --test acceptance_4240_redraft_moments
```

The folder runs alone (`lane.json`, binary: it builds a `deep-physics-rapier` test binary).
