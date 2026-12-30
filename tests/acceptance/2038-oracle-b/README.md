# Acceptance test for #2038, Oracle lane: the upstream expanding-children case, pinned by commit, run against our output

Written blind from issue #2038, its Oracle page (`doneright/oracles/issues/2038.md`, branch `doneright`,
DeepBuildAI/deepbuild), the one upstream file the page pins (its vendor copy), the design sections the issue links
(Units and axes, Recipe, Auto layout, Pack, Frame and group), the surface the coordinator fixed (below) and base commit
`fa4e657bee61ad16d5baf371015b4d6719743aad`, by a job that never saw an implementation of #2038; none existed. For call
shapes only it read `tests/acceptance/433/helpers.ts`, `408/helpers.ts`, `5519/`, `1500-oracle/`, `3989/`,
`crates/deep-show/src/familiar.rs` and `query.rs`, `scripts/proof-change.mjs` and `scripts/lanes-lists.mjs`. #136's rule
applies: the case builds our documents and asserts on what `deep-show` answers, never on an engine called directly.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

Scope: criterion 2 (`#2038.f45c7be2`), the only one the page links an upstream test to, and only the rule the page
names: the leftover-height rule the column word's expanding child is held to. The issue's own fixture (300 u, gap 8,
three button words) stays with the #2038 suite.

## Sources

| Criterion | Upstream, pinned | File (lines) | Use | License |
|---|---|---|---|---|
| 2 | Godot Engine, commit `ed1daf0bf001b61586d9930840f2f1394092c079` | `tests/scene/test_box_container.cpp` (535-600: the VBoxContainer test case's "Expanding children" subcase; its container is set up at 347-352) | port | MIT |

No upstream code is copied. Its setup and assertions are re-expressed in `expanding-children.test.ts` and
`helpers.ts`; `helpers.ts` names the upstream file, commit, license and copyright notice in its `SOURCE` constant, and
both tests print it in their failure messages.

## The surface under test (as the coordinator fixed it)

- The pack `packs/scene_m-1.3.0` (`scene_m` 1.3.0), installed in the scenario's `packs` as `deepbuild/scene_m` and
  named `deepbuild/scene_m@1.3.0` in each document's `packs`.
- A word is an item's kind as the engine spells it, with the engine's property names as params: `VBoxContainer`
  (`position`, `size`, `separation`) makes `<id>.frame`, a `frame@1` with `layout: column`; `Control` (`size`,
  `size_flags_vertical`: `SIZE_FILL` or `SIZE_EXPAND_FILL`) makes `<id>.frame`, a `frame@1`. A Control whose `parent`
  names the VBoxContainer is a flow child of its frame. px map to u one for one and y points down in both.
- Reads through `deep-show run`: the `deep_show` reply's `outcome`, `issues`, `notices` and `expansions`, and
  `deep_query` `items/<id>.frame/bounds` at `0s`, `[[x0, y0, 0], [x1, y1, 0]]` in u.
- The planted wrong program `scene2d_expand_dropped`, the scenario's `planted`: every Control word recipe accepts
  `SIZE_EXPAND_FILL` and draws it as `SIZE_FILL`, so the derived frame keeps hug along its container's axis.

Each document is a `figure` of 100 × 100 u holding `vbox_container` (a VBoxContainer at [0, 0] of size [100, 100],
separation 0) and the Controls `child_control_1` and `child_control_2` under it.

## Upstream's case as ours

| Upstream step | Ours | Kept numbers |
|---|---|---|
| a 100 × 100 VBoxContainer, separation overridden to 0, two Controls; child 1 flagged `SIZE_EXPAND_FILL` vertically | document 1: the same words, child 1 with `size_flags_vertical: SIZE_EXPAND_FILL` | child 1 is 100 u tall at (0, 0); child 2 is 0 u tall at (0, 100) |
| child 2 given a custom minimum size of (0, 20) | document 2: child 2 written with `size: [0, 20]`, which is how a document gives a child a height | child 1 is 80 u tall at (0, 0); child 2 is 20 u tall at (0, 80) |
| child 2 also flagged `SIZE_EXPAND_FILL` | document 3: both children flagged, neither with a `size` | each is 50 u tall, at (0, 0) and (0, 50) |
| (none: our wrong program) | documents 1 and 2 under `planted: scene2d_expand_dropped` | both documents still check; the height comparison fails in each, naming `child_control_1`; child 2 keeps its 20 u |

Heights and positions are compared within 0.01 u, standing in for upstream's `is_equal_approx`.

Left out, and why:

- The children's width of 100 (upstream's `Size2(100, …)`): it comes from the engine's default horizontal `SIZE_FILL`
  across the column, and the surface states a rule only for the expand flag along the container's axis. The x of each
  child (0) is kept.
- The custom minimum size as such: the surface has no minimum-size input. Step 2 gives the non-expanding child its
  20 u through `size`. In step 3 upstream's child 2 still carries the 20-unit minimum while expanding; ours carries no
  `size` there, since `size` on an expanding child is not a minimum. Upstream's result (50 and 50) does not depend on
  that minimum, which is below the even share.
- The stretch-ratio steps (upstream line 588 on: ratio 3 giving 25 and 75, and what follows): the surface has no
  stretch-ratio input.
- Upstream's steps in one tree, changed in place and processed between: ours are three documents, each checked whole.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 240 -- \
  npx vitest run --root tests/acceptance/2038-oracle-b --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/2038-oracle-b/tsconfig.json
```

The file builds `deep-show` once with cargo (the full set, as #433's `useShow` does) and copies it out, so `lane.json`
runs the folder alone. Nothing is timed. `twins.json` names the planted program for the criterion.
`BASE-FAILURE.txt` is a placeholder: the coordinator produces the base run elsewhere, and this job ran no test.
