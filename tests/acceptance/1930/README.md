# Acceptance tests for #1930: recipes that take a recipe

Written first, from issue #1930 ("Recipes that take a recipe": its opening paragraph, Scope and six acceptance
criteria), the design sections it links and the base commit `78ec768d5` ("Merge pull request #4194 …", main), by a
job that never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

**Not run at the base.** This job starts no build, so nothing here was compiled or run; `node --check` passed on
both `.mjs` files. Every fixture and call shape is from the base's sources and #2131's suite, read, not run. A
fixture the base refuses for a reason not foreseen here is a fault of this suite, for a blind redraft.

## What was read

- Issue #1930, in full. The oracle page it links (another repository) was not read.
- `AGENTS.md`; `docs/technical-design.md`: Dogfooding, Criteria to tests both ways, Wrong programs, Repo guards.
- `docs/canvas-primitives.md`: Recipe, Recipe: repeat over elements; `docs/technical-design.md`: Recipe (was group
  asset).
- At the base, for surfaces and fixtures only: `crates/deep-canvas/src/document/mod.rs` (re-exports, `Issue`),
  `check.rs` (`check_packed`, `CheckResult`), `packs.rs` (`INPUT_TYPES`, `MAX_DEPTH`, `Expansion`, `driven_counts`),
  `packs/expand.rs` (a `recipe` step's `ref_unresolved`, `cycle` and `out_of_range` depth refusals, `at` and the
  origin), `packs/cap.rs` (`MAX_EXPANDED` = 65,536, `expand_counted`), `packs/tests.rs` (chart and nest packs),
  `kinds.rs` (`test.rect@1` with `w`, `h`; `test.dot@1` with `radius`). `tests/acceptance/2131/` (layout, `lib.mjs`,
  `suite/`), `tests/acceptance/1857/` (README, `bounded.mjs`, `cases.ts`: the literal chain `tower.block` →
  `floor` → `room` → `shelf`, steps `floors`, `rooms`, `shelves`, `books`, each repeating 1,024 times, held in a
  child to a memory limit and a deadline). `scripts/proof-change.mjs` (criterion IDs).
- Not seen: any branch, worktree, pull request or other session.

## The surface

The canvas core's public API, no deep-show build: `deep_canvas::document::{Packs::admit, check_packed}` and
`deep_canvas::registry::core()`. As in #2131, the Rust tests live in a cargo package of the suite's own:

| File | What it is |
|---|---|
| `recipes.rs` | Thirteen Rust tests (twelve run by name, one `#[ignore]`d child), fixtures inline. |
| `suite/Cargo.toml`, `suite/src/lib.rs` | Package `acceptance-1930-suite`, target `acceptance_1930_recipes`, as #2131's. |
| `lib.mjs` | #2131's `lib.mjs` with its names changed to 1930. |
| `recipes.test.mjs` | Eleven `node:test` tests, of criteria 1 to 4 and 6, each named by its criterion ID, each asserting its Rust test printed `ok`. |
| `cap.test.mjs` | Criterion 5's one `node:test` test, asserting the same way; apart so that only it waits for a timed grant. |
| `lane.json` | `alone`, reason `binary` (and timing), with `cap.test.mjs` its only `timed` file: criterion 5 judges a check time. |

Criterion 5's child: the Rust test runs its own test binary again (`current_exe() --ignored --exact
ac5_child_… --nocapture`), the child admits the pack, times `check_packed` alone with `Instant` and prints one
JSON value after the mark `ACCEPTANCE-1930-AC5` (`ms`, `ok`, each issue's code, path, ids and text). Under
`--nocapture` libtest prints `test <name> ... ` on the same line before it, so the parent reads the first JSON value
after the mark wherever it sits in a line, and ignores what follows it. The parent waits on the child's end, which a thread
blocked in `wait()` sends on a channel; each 10 ms `recv_timeout` that ends without it, the parent reads the child's
resident memory by PID with `ps -o rss=` and stops it (its own child, by PID, with `kill -KILL <pid>`) past 64 MB
or 30 s, as #1857's `bounded.mjs` does (`ulimit -v` can't be set on macOS). No fixed wait and no clock in an
assertion (scripts/wait-ratchet.mjs): the 30 s deadline is read outside any assertion, and the under-1-s
judgement is on the check time the child reports, as #1857's `cap.test.ts` judges `timing.check_ms`. 64 MB is
#1857's limit for its literal chain. A planted expander that counts only literal steps makes 1,024^4 items and is
stopped, and the test fails naming why.

## How to run

From the checkout root, with cargo and Node 24 on PATH:

    node --test tests/acceptance/1930/recipes.test.mjs
    node --test tests/acceptance/1930/cap.test.mjs

or, after one run has laid the suite:

    cargo test --no-fail-fast --manifest-path target/acceptance-1930/suite/Cargo.toml --target-dir target/acceptance-1930 --test acceptance_1930_recipes

Each file runs `cargo test` for the one target once in its own process (lib.mjs's run cache is per process), so
each runs the twelve Rust tests that run by name (and through ac5's, its child) and reads only its own.

## Fixtures

One pack `test/fence@1.0.0` (name `fence`):

- `fence.run@1`: inputs `length` (number, 6), `spacing` (number, 1.5), `post` `{type: recipe, signature: {height:
  number}}`; step `post` `{op: recipe, kind: post, repeat: {count: "length / spacing + 1", as: i}, params:
  {height: "1 + 0.1 * i"}, at: {pos: ["i * spacing", 0, 0]}}`.
- `fence.turned@1`: `height` (number, 1), `radius` (number, 0.05); steps `shaft` (`test.rect@1`, `w: 2 * radius`,
  `h: height`) and `top` (`test.dot@1`, `radius: radius`).
- `fence.square@1`: `height`; step `shaft` (`test.rect@1`, `w: 0.1`, `h: height`).
- `fence.lamp@1`: `radius` only. `fence.picket@1`: `height` a choice of `low`, `high`. `fence.rail@1`: `height`
  and `color` (text, no default).
- Depth chains `fence.d1@1` … `fence.d4@1` / `fence.d5@1`, and the cap chain `fence.block@1` → `floor` → `room` →
  `shelf` (steps `floors`, `rooms`, `shelves`, `books`, each `repeat: {count: 1024}`, `books` a `test.rect@1`):
  each recipe but the last has `inner` `{type: recipe, signature: {size: number}, default: {recipe:
  fence.<next>@1, params: {}}}` and one step `{op: recipe, kind: inner, params: {size: 1}}`.

## Criterion → test

| ID | Rust test (its `node:test` test in `recipes.test.mjs`; criterion 5's in `cap.test.mjs`) | Reads |
|---|---|---|
| `#1930.8ff9ba99` | `ac1_fence_run_with_fence_turned_lays_5_posts_at_x_0_to_6_from_1_0_to_1_4_tall` | `f1` with `post: {recipe: fence.turned@1, params: {radius: 0.06}}` checks ok; `f1.post.<i>.shaft` at x = 0, 1.5, 3, 4.5, 6 with `h` 1.0 … 1.4; no `f1.post.5`. |
| `#1930.8ff9ba99` planted twin | `ac1_planted_twin_each_post_has_the_values_radius_0_06_not_the_recipes_default_0_05` | Each `f1.post.<i>.top` has `radius` 0.06; the failure names the item and `radius`. |
| `#1930.8ff9ba99` | `ac1_fence_run_with_fence_square_lays_5_boxes_0_1_wide_at_the_same_places_and_heights` | `post: {recipe: fence.square@1}`, the same `fence.run@1`: five `test.rect@1` `w` 0.1 at the same x and `h`. |
| `#1930.4ee81d25` | `ac2_fence_lamp_without_height_and_a_choice_height_are_refused_at_params_post` | Not ok; an error at a path holding `params/post` naming `fence.lamp` and `height`; for `fence.picket@1` an `out_of_range` there naming `fence.picket`, `height`, `number`, `choice`. |
| `#1930.4ee81d25` | `ac2_a_value_setting_height_and_fence_rail_with_no_color_set_are_refused_at_params_post` | `{recipe: fence.turned@1, params: {height: 2}}`: an error at `params/post` naming `fence.turned` and `height`; `fence.rail@1`: naming `fence.rail` and `color`. |
| `#1930.6bde67db` planted twin | `ac3_planted_twin_fences_of_radius_0_06_and_0_04_expand_under_two_keys_and_draw_their_own_radius` | `f1` 0.06, `f2` 0.04: different `Expansion.key`; every `<f>.post.<i>.top` has its fence's radius and is in `draws`. |
| `#1930.6bde67db` | `ac3_two_fences_with_equal_post_values_share_one_key` | `f1`, `f2` both 0.06: equal keys. |
| `#1930.fcb8d25c` | `ac4_fence_run_passed_as_its_own_post_is_refused_with_cycle_naming_the_chain` | `post: {recipe: fence.run@1, params: {}}`: not ok, a `cycle` whose text names `fence.run`. |
| `#1930.fcb8d25c` planted twin | `ac4_planted_twin_a_chain_of_values_five_recipes_deep_is_refused_naming_5_and_4` | Precondition: the four-deep chain checks ok and expands. Five deep: not ok, no expansion of `n1`, an `out_of_range` naming 5 and 4 as whole numbers. |
| `#1930.02669818` | `ac5_four_recipe_values_each_repeating_1024_are_refused_over_budget_in_a_child_under_64_mb_in_under_1_s` | The child above: not stopped, check under 1,000 ms, not ok, an `over_budget` whose ids hold `t1` or an ID under it, whose path holds `steps/floors`, `rooms`, `shelves` or `books`, naming 65536 (commas allowed). |
| `#1930.b5c512e9` | `ac6_a_channel_on_items_f1_params_post_params_radius_is_refused_naming_it_and_the_path` | Channel `grow` targeting `items/f1/params/post/params/radius`: not ok, an error at `channels/grow…` (or ids holding `grow`) whose text holds the target. |
| `#1930.b5c512e9` | `ac6_a_driver_bound_to_items_f1_params_post_is_refused_naming_it_and_the_path` | Driver `grow` `{target: items/f1/params/post, expr: "1"}`: the same at `drivers/grow…`. |

The AC6 tests are themselves the planted twin: a check that reads only inputs a repeat count reads admits both.

## Readings

- Signature types are the input type names as strings: `{height: "number"}`; a `choice` input's type is `choice`.
- A step's `kind` names the input by its bare name (`kind: post`).
- A value is written `{recipe: "fence.turned@1", params: {radius: 0.06}}`; `params` may be omitted
  (`{recipe: "fence.square@1"}`, as the criterion writes it).
- Lengths are plain numbers in metres (6, 1.5, 0.06); no unit literals.
- "Radius" is `test.dot@1`'s `radius` param, height `test.rect@1`'s `h`, a box's width `test.rect@1`'s `w`, a
  post's x its mark's `at.pos[0]` (the mark has no `at`, so it stands at its nested instance's origin, as the base
  places marks).
- Derived IDs follow the base: `<instance>.<step>.<index>.<step of the passed recipe>`, e.g. `f1.post.2.top`.
- "Names the input's path" is a path holding `params/post` (as `items/f1/params/post`); the Scope's "naming … the
  recipe" is read for all four AC2 refusals as the recipe's ID (`fence.lamp`) in the issue's text.
- "Names" a word or number is the issue's code, path, ids, actual, what and fix, read as one text.
- The depth and cap chains pass each recipe through an input's `default` value, which the Scope allows, so no value
  needs a recipe value inside its params. Five recipes deep is `d1` … `d5`, `d1` the instance's own recipe; four
  deep must still check.
- AC4's cycle value passes `fence.run@1` with no params; any other refusal it also raises (signature, unset
  `post`) is allowed beside the `cycle`.
- AC5: "four recipes, each passed to the one above" is read as #1857's chain, the instance's recipe the first of
  the four. "The instance" is `t1` or a derived ID under it, and "the step" any step of the chain, as #1857's
  suite reads them; the cap is 65,536 (`MAX_EXPANDED`). The memory limit is 64 MB, the deadline 30 s.
- AC6: the refusal's code is not read; "names the channel" is its path under `channels/grow` (or `grow` among its
  ids), "names the path" the target's text anywhere in the issue.

## At the base

Forecast: every test fails at its fixture's admission, since `recipe` is not among the base's input types, so the
precondition "the test's fence pack is admitted" fails (AC5 by its child printing no line).
