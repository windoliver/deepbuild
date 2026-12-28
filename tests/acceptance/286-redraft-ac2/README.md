# #286 blind acceptance redraft: criterion 2 (once per evaluated time)

A blind redraft of one criterion of #286 (Vertex steps before skinning), written from the issue, the design, the
oracle page, AGENTS.md, the owner's surface brief and the base commit `31ee05376b` (main at 688ae8c4f2 with #528's
morph targets merged). No implementation of #286 was read. It replaces the first draft's AC2 test, whose frame drew
the item in 6 passes (7 with the look's ambient occlusion), not 8.

## What was read

- The issue: `gh issue view 286 --repo windoliver/deepbuild`.
- The design: `node scripts/design-section.mjs --issue 286`: GPU operator, Operator output, Operator output: vertex
  steps before skinning, Asset: skinned playback, Asset: meshes.
- The oracle page (`doneright/oracles/issues/286.md`): no upstream test for criterion 2.
- For surfaces, read only: `tests/acceptance/526-redraft-b/helpers.ts` and `reference.ts` (`passCountDoc`,
  `passLook`, `view3d`, `runGpu`, `skinningRows`, the 10,000-vertex walker at frame 6 of 24 fps),
  `526/gpu/helpers.ts`, `526/gpu/walker.ts`, `487/helpers.ts` (`operator`, `step`).
- The base renderer, to choose the scene: `crates/deep-scene3d-render/src/skins.rs` (`skinning_per_pass`: under
  `preskin_per_pass` each skinned row is repeated for `color`, `prepass` when the look's ambient occlusion runs, each
  drawn cascade `cascade.<k>` and each face of each local map drawn this frame `local.<light>.<face>`), `local.rs`
  (a spot map has one face; every map is drawn on a call's first frame), `cascades.rs`, `lib.rs` (the ao frame),
  `crates/deep-canvas-scene3d/src/sets.rs` (`light_policy.shadowed.spots` up to 8, a sun's `cascades` 1 to 4),
  `crates/deep-gpu-layer/src/view3d_reply.rs` (`frames[i].counts.skinning`),
  `crates/deep-canvas-effects/src/graph.rs` (an input's `from` list) and
  `crates/deep-canvas-scene3d/src/scene/scattered.rs` (a mesh asset's solids and their material).

## Criteria to tests

| Criterion | ID | Test | Planted twin |
|---|---|---|---|
| AC2 | `#286.3afa0968` | `ac2-once-per-time.test.ts`: "a 10,000-vertex walker drawn in 8 passes in one frame runs its bind-space vertex steps on 10,000 vertices over the frame's dispatches, and vertex_steps_per_pass counts 80,000 and fails, naming each pass" | `vertex_steps_per_pass` |

How the test reads the criterion:

- **The scene.** 526-redraft-b's `passCountDoc` (the walker generated at 10,000 vertices playing its own `walk`, a
  sun with 3 cascades, shadowed spots `spot_a` and `spot_b`) plus a third shadowed spot `spot_c`, with
  `light_policy.shadowed.spots: 3`, drawn with `passLook(false)` (its `ao` turns on the camera's prepass). One
  `view3d` frame, frame 6 at 24 fps, `counts: true`, captured with targets `final` and `ids`.
- **8 passes, a fact of the base.** The scene without the operator is drawn under `--planted preskin_per_pass` (#526's
  twin, which repeats each skinned row for every pass that draws the item). Its `counts.skinning` rows for the walker
  must name exactly `color`, `prepass`, `cascade.0`, `cascade.1`, `cascade.2`, `local.spot_a.0`, `local.spot_b.0`,
  `local.spot_c.0` and sum to 80,000, 10,000 in each. Those names are what the rest of the test reads as the frame's
  passes. The object ID target is written in the color pass, so it is no pass of its own.
- **The program.** The same scene with the walker's `material: skin`, a `material@1` whose `op` names `bind_push`:
  a `gpu.material@1` with `vertex_space: bind`, `offset_max: 0.005`, an input `bn: {from: {bind: 'normal'}, type:
  'vec3'}` and the step `mul@1 {a: bn, b: 0.005}` as `vertex_offset`. The frame's `counts.vertex_steps` rows for the
  walker must sum to 10,000, and each must name pass `preskin`, the pre-skin's dispatches.
- **The twin.** `vertex_steps_per_pass` draws the same frame; the count check must fail, its failure saying the steps
  ran on 80000 vertices and naming each of the 8 passes with `(10000)` vertices, as its rows give them.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<a target folder> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/286-redraft-ac2 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/286-redraft-ac2/tsconfig.json
```

The file builds `deep-gpu` through `scripts/lease` and draws on macOS's Metal device; elsewhere it reads INCONCLUSIVE.

## Surfaces invented here

None beyond the issue, the design and the brief. What the test takes as given:

1. **Rows read.** `counts.vertex_steps` rows are matched to the walker by `item` alone; `op` is shown in no check, so
   the test doesn't fix how an operator is named on a row.
2. **The item's material.** The walker takes the operator through the item's `material`, as the brief names it. At
   the base a mesh asset's solids take the item material's fields but carry only the file's own lobe operator
   (`scattered.rs`), so the operator only runs once #286 hooks it.
3. **The twin's names.** `vertex_steps_per_pass`'s rows name passes as `counts.skinning` names them under
   `preskin_per_pass`, with the walker's 10,000 vertices on each (the brief's words for the twin).
