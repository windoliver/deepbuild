# Acceptance tests for #4240: a body's three moments of inertia obey the triangle law (blind redraft, draft 2)

Written blind from issue #4240's body (its opening paragraph, Scope, acceptance criteria and Proof line), the design
sections it links and base commit `1dd40ad06a66033116e361d65cf9477624fc6047` (main), by a job that never saw an
implementation diff, the first suite (`tests/acceptance/4240`) or any other draft, worktree, branch, stash or pull
request. The base already holds #4240, so the suite is expected to pass there and each planted twin to fail. Nobody
edits these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

This draft covers three of the issue's four criteria. The third (the behavior kit's worlds and the goldens) is not in
it.

## What was read

- `gh issue view 4240 --json body` only.
- `node scripts/design-section.mjs --issue 4240` answers `BLOCKED` (the issue is closed), so the two linked sections were
  read by anchor through the same script: `docs/canvas-primitives.md#body-body1` and
  `docs/technical-design.md#the-physics-module`.
- `AGENTS.md`, `GLOSSARY.md`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/lib.rs`, `check.rs` (`check`), `caps.rs` (`asked`),
  `roles.rs` (`TABLE`), `doc.rs` (`Refusal`), `doc/dims.rs` (the 2D reader and `inertia`, and its tests' world forms).
- For form only: `tests/acceptance/4401/` (README.md, BASE-FAILURE.txt, lane.json),
  `tests/acceptance/4398-redraft-amended/lane.json`, `crates/deep-physics-rapier/tests/acceptance_4401.rs`.

## The surface

The world check, `deep_canvas_physics::check::check(doc, asked(doc), &TABLE)`, and the `Refusal`s it returns (code,
path, actual, what). "Checks clean" is no refusal. That is the smallest surface the issue names ("is refused at
check"), and it needs no engine, so `moments.rs` is a child test module of `deep-canvas-physics`'s `lib.rs` rather than
a `deep-physics-rapier` `[[test]]` target.

## Readings where a criterion leaves a choice

- Criterion 1: the world is one dynamic body `top` on a 1 m half-size box with `mass: 1`. "Naming the three values and
  the fix `[1, 1, 2]`" is read as the refusal's `what` holding the text `[1, 1, 5]` and `[1, 1, 2]`, in the issue's
  own notation; the field is its `path`, `bodies/top/inertia`. `[1, 2, 3]` and `[2, 3, 4]` must give no refusal at all.
- Criterion 1's planted reader holds each moment only above 0: for three moments all above 0 it checks the world with
  them replaced by three equal moments (the largest), so no law can refuse them, and refuses nothing more.
- Criterion 2: "in each order" is read as the three rotations of each triple, which put the largest moment in each of
  the three places. Each of `[1, 1, 2.000001]`'s gives no refusal; each of `[1, 1, 2.00001]`'s gives an `out_of_range`
  at `bodies/top/inertia`. Its two planted readers: one bounding only the last moment against the first two (it misses
  the other orders), and one bounding with no tolerance (it refuses `2.000001`).
- Criterion 4: "as at the merge base" is read from the Scope line "a 2D world's one moment has no such bound and is
  held as today": the merge base refuses any `inertia` on a `dimensions: 2` body as `physics.unsupported` at
  `bodies/<id>/inertia` (`doc/dims.rs`, #2098: "a body's inertia isn't run in a 2D world yet"). So a 2D dynamic body
  `puck` on a circle with inertia `1` must be refused exactly that way, and with each of `5`, `0.001`, `1e6`, `[5]`,
  `[1, 2, 3]`, `[1, 1, 5]`, `[1, 1, 2.00001]` and `[5, 1, 1]` it must give the same refusals (code, path, text) as
  with `1`: no `out_of_range` from the three-moment law. The base here already holds #4240 and git history was not
  read, so the observed base result stands in for the merge base's. Its planted reader adds the three-moment law's
  refusal to a 2D body's three numbers.

## Criteria → tests

| ID | Test | Planted twin (must fail its judge) |
|---|---|---|
| `#4240.e3edb12f` | `ac1_inertia_1_1_5_is_refused_with_its_fix_and_1_2_3_and_2_3_4_check_clean` | `ac1_planted_reader_holding_each_moment_only_above_0_fails_the_judge` |
| `#4240.88223d79` | `ac2_1_1_2_000001_checks_clean_and_1_1_2_00001_is_refused_in_each_order` | `ac2_planted_readers_bounding_only_the_last_moment_or_with_no_tolerance_fail_the_judge` |
| `#4240.52abc841` | `ac4_a_2d_bodys_inertia_above_0_checks_as_at_the_merge_base` | `ac4_planted_reader_bounding_a_2d_bodys_three_numbers_fails_the_judge` |

Each criterion has one judge function, run once on the real check (the test) and once on its planted reader (the twin
test asserts the judge fails).

## Run it

Wire the module by appending to `crates/deep-canvas-physics/src/lib.rs`:

```rust
#[cfg(test)]
#[path = "../../../tests/acceptance/4240-redraft-moments-2/moments.rs"]
mod acceptance_4240_redraft_moments_2;
```

then

```sh
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-canvas-physics --lib acceptance_4240_redraft_moments_2
```

The folder runs alone (`lane.json`, binary). See `BASE-FAILURE.txt` for the run at the base.
