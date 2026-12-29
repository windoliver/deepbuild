# Acceptance tests for #2038, Oracle lane: an upstream engine's expanding-children case, pinned by commit, run against our check

Written blind from issue #2038, its Oracle page (`doneright/oracles/issues/2038.md`, branch `doneright`,
DeepBuildAI/deepbuild, as saved for this job), the one upstream file the page pins (read from its vendor copy), the
design sections the issue links (`docs/canvas-primitives.md`: Units and axes, Recipe, Auto layout, Pack, Frame and
group) and base commit `fa4e657bee61ad16d5baf371015b4d6719743aad`, by a job that never saw an implementation of #2038.
From the base tree only call shapes were read: `tests/acceptance/433/helpers.ts`, `408/helpers.ts`, `5519/`,
`2039-oracle/`, `3989-live-check/helpers.ts`, `399/helpers.ts`, `crates/deep-show/src/query.rs` and `familiar.rs`.
#136's rule applies: the linked test counts only when run against our output, so the case builds our documents and
asserts on what `deep-show run` answers, never on an engine called directly. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Scope: criterion 2, `#2038.f45c7be2`, the one the page links an upstream test to.

## Sources

| Criterion | Upstream, pinned | File (lines) | Use | License |
|---|---|---|---|---|
| 2 | godotengine/godot, commit `ed1daf0bf001b61586d9930840f2f1394092c079` | `tests/scene/test_box_container.cpp` (535-600: the VBoxContainer subcase "Expanding children") | port | MIT |

No upstream code is copied. The case's setup and expected numbers are re-expressed in `expanding-children.test.ts`,
whose `SOURCE` constant names the upstream file, commit and license.

## The surface under test

As the coordinator fixed it: the pack `packs/scene_m-1.3.0` installed as `deepbuild/scene_m` and named
`deepbuild/scene_m@1.3.0` in the document's `packs`; the words `VBoxContainer` (inputs `position`, `size`,
`separation`) and `Control` (inputs `size`, `size_flags_vertical`) written as item kinds, a Control's `parent` naming
the VBoxContainer instance; `deep_show` and then `deep_query` of `items/<instance>.frame/bounds` at `0s` through
`deep-show run`; the scenario's `planted: "scene2d_expand_dropped"`. The document is a `figure` of 1920 × 1080 u with
no camera and no `requires`; that envelope is this job's choice.

## Upstream's case as ours

Upstream: a VBoxContainer of size (100, 100) with its separation overridden to 0 and two Control children.

| Upstream step | Upstream expects | Ours | Asserted, within 1 u |
|---|---|---|---|
| Child 1 flagged SIZE_EXPAND_FILL vertically | child 1 size (100, 100) at (0, 0); child 2 size (100, 0) at (0, 100) | `first` with `size_flags_vertical: "SIZE_EXPAND_FILL"`, `second` with no params | `first.frame` 100 u tall at (0, 0); `second.frame` 0 u tall at (0, 100) |
| Child 2 given the custom minimum size (0, 20) | child 1 size (100, 80) at (0, 0); child 2 size (100, 20) at (0, 80) | `second` with `size: [0, 20]` | `first.frame` 80 u tall at (0, 0); `second.frame` 20 u tall at (0, 80) |
| Child 2 flagged SIZE_EXPAND_FILL too | each child size (100, 50); child 2 at (0, 50) | both with the flag, `second` with no `size` | each frame 50 u tall; `second.frame` at (0, 50) |
| Child 2 given stretch ratio 3 | child 1 (100, 25), child 2 (100, 75) | not ported | |

Each step is its own document, since a document states one arrangement and upstream changes one tree in place. A
height is the evaluated box's y1 − y0, and a position its (x0, y0). The tolerance is the criterion's 1 u; upstream
compares with the engine's approximate equality.

## What was left out, and why

- **The custom minimum size as such.** The surface has no minimum-size input; a child's `size` is how a document
  gives it a height, so step 2 writes `size: [0, 20]`.
- **The minimum kept on child 2 in step 3.** Upstream's child 2 still holds its 20-unit minimum while it expands,
  and the result is 50 and 50 either way. Ours writes no `size` on it there: the surface doesn't say what a `size`
  means on a child that fills, and the criterion names no such case.
- **The stretch ratio (upstream's last step, 25 and 75).** The surface has no stretch-ratio input.
- **The widths.** Upstream's children are 100 wide because the engine's default horizontal flag fills across the
  column. The surface defines the expand flag along the container's axis only and says nothing of the cross axis,
  and the criterion is held to heights. The x of each child's start, 0, is kept.
- **The HBoxContainer twin of the case** (the same file, lines 257 on) is outside the page's pin.

## The planted wrong program

`scene2d_expand_dropped` (`twins.json`): the expand flag is accepted and drawn as SIZE_FILL, so `first.frame` keeps
its hug height. The second test runs the same three documents under it and holds that the same judge fails with a
sentence naming `first.frame`, the expanding child.

## Run

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2038-oracle --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2038-oracle/tsconfig.json
```

The file builds `deep-show` once (`cargo build --locked --bin deep-show --no-default-features --features full`, as
#433's `useShow` does) and copies it out; `lane.json` says it runs alone for that reason. Nothing is timed.
`BASE-FAILURE.txt` is a placeholder: this job ran no cargo, vitest or deep-show, and the coordinator produces the
base run elsewhere.
