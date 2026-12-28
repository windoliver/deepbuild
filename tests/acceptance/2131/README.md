# Acceptance tests for #2131: recipe steps that name a recipe, false conditions, break-outs and `at` with no `pos`

Written first, from issue #2131 (its scope, its eight acceptance criteria and "What goes wrong today"), the design and
the base commit `63c085dc6` ("Merge pull request #4244 …", main), by a job that never saw an implementation; none
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

## What was read

- Issue #2131, in full.
- `AGENTS.md`; `docs/technical-design.md`: Dogfooding, Criteria to tests both ways, Wrong programs, Repo guards (no
  comments in a new suite's files; home folders written as `~` in a run record).
- `docs/canvas-primitives.md`: Recipe (fields, semantics, cost), Recipe: repeat over elements.
- At the base, for surfaces and fixtures only: `crates/deep-canvas/src/document/mod.rs` (the public re-exports),
  `check.rs` (`check_packed`, `CheckResult`), `apply.rs` (`Writing`, `apply_ops`, `break_out`'s refusal text),
  `packs.rs` (`Packs::admit`, `Expansion`, the repeat arm of the pack check, `driven_counts`), `packs/expand.rs`
  (the recipe lets loop), `packs/curve.rs`, `kinds.rs` (`lookup`, `registry`), and the unit tests in
  `packs/tests.rs` whose fixtures the issue names: the chart test pack (`chart_pack`, `instance`, `board`), the nested
  test pack (`nest_pack`, `nested`, `rect_step`, `nest_doc`) and the curve test
  (`copies_along_a_curve_stand_at_their_arc_lengths_turned_to_it`). Conventions from `tests/acceptance/2130/`
  (its `LANES.md`, `lib.mjs`, `suite/`), `1312/`, `1397/`; `scripts/proof-change.mjs` (`isTestFile`, criterion IDs),
  `scripts/lanes.mjs` (lane.json reasons).
- Not seen: any branch, worktree, pull request (#2113 included) or other issue's comments.

## The surface

The canvas core's public API, no deep-show build: `deep_canvas::document::{Packs::admit, check_packed, apply_ops,
Writing}`, `deep_canvas::registry::core()` and `deep_canvas::kinds::{lookup, registry}` for the patch's `knows`.

The proof lanes count a criterion only by a `.test.mjs`/`.test.ts` test whose name starts with its ID, and the before
lane's copy of the base holds only the suite's own files, so (as #2130's suite does) the Rust tests live in a cargo
package of the suite's own, outside the workspace:

| File | What it is |
|---|---|
| `recipes.rs` | The eight Rust tests, one per criterion, fixtures inline. |
| `suite/Cargo.toml`, `suite/src/lib.rs` | Package `acceptance-2131-suite`, target `acceptance_2131_recipes`, depending on `deep-canvas` by path and serde_json with `preserve_order`. Empty `[workspace]`, no lockfile. |
| `lib.mjs` | #2130's `lib.mjs` with its names changed (`FILES = ['recipes']`, `acceptance_2131_*`, `target/acceptance-2131`): lays a copy of `suite/` at `target/acceptance-2131/suite` with the checkout's `Cargo.lock`, runs `cargo test` once, reads libtest's result per test; a missing cargo, a build failure or an unnamed test is `BLOCKED`, never a pass. |
| `recipes.test.mjs` | Eight `node:test` tests, each named by its criterion ID, each asserting its Rust test printed `ok`, with the Rust panic message as the failure. |
| `lane.json` | `alone`, reason `binary` (it starts a cargo build). |

## How to run

From the checkout root, with cargo (arm64 toolchain) and Node 24 on PATH:

    node --test tests/acceptance/2131/recipes.test.mjs

or the Rust target alone, after one run of the above has laid the suite:

    cargo test --no-fail-fast --manifest-path target/acceptance-2131/suite/Cargo.toml --target-dir target/acceptance-2131 --test acceptance_2131_recipes

## Criterion → test

| ID | `.test.mjs` test → Rust test | Reads |
|---|---|---|
| `#2131.e7e5120c` step whose kind is a recipe refused unless op `recipe` | `ac1_a_recipe_kind_under_op_mark_is_refused_at_steps_inner_op` | The nested test pack with `nest.box`'s step `inner` as `{op: mark, kind: nest.leaf@1}`; a document with `n1` of `nest.box@1`. `check_packed` is not ok and an error's path ends `steps/inner/op`. The pack's admission result is not required: if a fix refused the pack instead, the document check would run without it, and the criterion asks for the document check. |
| `#2131.ea018690` break-out of a nested derived item | `ac2_breaking_out_n1_inner_r_is_refused_naming_it_or_leaves_n1_expanding` | The nested test pack (`inner` op `recipe`). Precondition: the document checks ok and `n1` derives `n1.inner.r`. Then `break_out {instance: n1, item: n1.inner.r}`: either refused with an issue whose ids, path or text name `n1.inner.r`, or applied and the next check is ok and holds an expansion of `n1`. |
| `#2131.9c151fa0` break-out of a copy along a curve item | `ac3_a_copy_along_a_curve_item_breaks_out` | The curve test's recipe (`nest.row`, input `rail: ID = "rail"`, step `post` repeating `{along: rail, count: 4, as: i}`) and document (`n1` at `[10, 0, 0]`, item `rail` holding `points [[0,0,0],[4,0,0],[4,0,-2]]`), as the unit test has them. Precondition: the check expands `n1` to `n1.post.1`. Then `break_out {instance: n1, item: n1.post.1}` applies, `items/n1.post.1` exists and `items/n1/broken_out` holds `n1.post.1`. |
| `#2131.1bd7f8b9` false condition before curve and count | `ac4_a_false_condition_leaves_out_a_step_along_no_rail` | "The recipe above": inputs `fence: bool = false`, `rail: ID = ""`, step `post` with `when: fence, repeat: {along: rail, count: 4, as: i}`, plus a plain step `base`; instance `params {fence: false}`, no `rail`. Check ok, `n1` expands, and no derived ID starts `n1.post`. |
| `#2131.feebc8a1` `at` with no `pos` | `ac5_a_step_at_with_only_rot_stands_at_the_instances_origin` | The chart test pack with the step `bars`'s `at` replaced by `{rot: [0, 0, 90]}`; instance `c1` with `n: 1` at `pos [40, 40, 0]`. The derived `c1.bars.0`'s `at.pos` is `[40, 40, 0]`. |
| `#2131.225d3bba` channel on an input a count reads through a let | `ac6_a_channel_on_an_input_a_count_reads_through_a_let_is_refused_at_its_target` | Recipe `nest.fence`: input `posts` (integer, default 2), `let: {n: "posts * 2"}`, step repeating `{count: n, as: i}`; instance `f1`; document channel `grow` targeting `items/f1/params/posts`. An `out_of_range` at `channels/grow/target`. |
| `#2131.9f533089` failing let reported at the let | `ac7_a_failing_recipe_let_is_reported_at_items_id_let_n` | Recipe with input `zero` (number), `let: {n: "1 / zero"}`, a step reading `n`; instance `f1` with `zero: 0`. An issue at `items/f1/let/n`. |
| `#2131.335a7df9` count without `as` told `as` is missing | `ac8_a_repeat_with_a_count_and_no_as_is_told_as_is_missing` | A pack whose step `post` has `repeat: {count: 3}`, checked by `Packs::admit`. Some issue at a path ending `steps/post/repeat` has the word `as` in its text, and no issue there says the count is missing ("without a count", "no count", "count is missing", "missing count", "missing a count", "lacks a count", "has no count", "needs a count"). |

Readings the issue leaves open:

- AC1's "names": an error whose path ends `steps/inner/op` (the scope puts it at `steps/<step>/op`, under the item
  the check reports).
- AC2's "n1 still expands": the check's expansions hold one for `n1`.
- AC3: the curve test's document raises `unknown_field` (`test.rect@1` has no `points`) at the base already; the
  core build has no `curve@1` (it is scene3d's). The criterion asks nothing of the document's check, so the test
  doesn't either; it mirrors the unit test's document.
- AC4: the `base` step is added so "derives nothing" is told apart from the instance being dropped.
- AC5: `n: 1` so there is one derived item, as the criterion's "the derived item" reads.
- AC8: "names `as`" is read as the word `as` in the issue's text; the base's text already holds it (in `{count, as}`),
  so the test fails at the base only by saying the count is missing.

## At the base

All eight fail at their assertion, each for its criterion's reason (`BASE-FAILURE.txt`):

1. The check is ok with no issue; `n1` derives `n1.inner`, left unexpanded.
2. The break-out applies (`broken_out = ["n1.inner.r"]`); the next check is not ok, `bad_id` at `items/n1.inner.r`,
   and `n1` doesn't expand.
3. Refused `ref_unresolved` at `ops/0/instance`: "not a recipe instance that expands in this build".
4. Not ok: `ref_unresolved` at `items/n1/steps/post/repeat/along`; `n1` doesn't expand.
5. `c1.bars.0`'s `at` is `{rot: [0, 0, 90]}`, no `pos`.
6. Check ok, no issue.
7. `out_of_range` at `items/f1/params/n` ("let `n`: division by zero").
8. `out_of_range` at `recipes/nest.posts@1/steps/post/repeat`: "… one without a count has no count fixed at check".

What the base already does that the tests don't credit: the preconditions of AC2 and AC3 hold (the nested document
checks ok and derives `n1.inner.r`; the curve instance expands to `n1.post.0..3`); AC6's channel would be refused at
the base had the count read `posts` directly (not tested); AC7's let does fail and is refused, only at the wrong path.
