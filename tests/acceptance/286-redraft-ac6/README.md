# #286 blind redraft of AC6: an invalid vertex normal

Written blind from issue #286, the design sections it links, its oracle page (no upstream test for this criterion), the owner's blind brief and the base commit `31ee05376bc179bf1228b105e3093f2c4a4bd951`. No implementation of #286 and no other `tests/acceptance/286*` folder was read.

## The dispute

The first draft wrote its NaN normal with a composed graph. The operator check's values stage (docs/canvas-primitives.md, Compile, validate and cache; `crates/deep-canvas-effects/src/values.rs`) refuses a composed graph with a step it can't prove finite, as `operator.value`, so a document that holds one fails its check. Here the NaN comes from an operator with `origin: 'shipped'`, a first-party operator, which the stage doesn't refuse; the zero normal stays a composed graph, whose every step is proven: its bind inputs declare a `range`. The admission is shown at the base through `deep-gpu`'s `check_operator`, which gives the operator check's own verdict, on both operators in a form the base knows: `position@1` and `normal@1` for the bind inputs, `emission` for `vertex_normal`. It accepts both, and refuses the NaN one with `operator.value` at its bitcast once its origin is `composed` (`BASE-FAILURE.txt`).

## Corrections

This folder ran twice at the base. The first run, of ee01d391c0, found faults 1 and 2, and the second, of ffd2ca18dd, found fault 3. The criterion, the tolerances, the titles and the twin are unchanged.

1. **The physics document wasn't presented.** `physics_bake` answered `no_revision` with and without operators. It reads the document's session, which only a `deep_show` call makes; a scenario's `docs` entry gives a document its panel and nothing more. So the base had refused nothing: it was never shown the document. `physicsHashes` now presents the document first, as #522's and #1075's suites do, and fails with the reply's own issues when it isn't presented. The payload leaves out `layers` and each item's `layer`, which `deep_show` refuses from an agent as `unknown_field`, and `assets`, which #2457's soft cube doesn't list either. Soft volumes stay the physics surface: a collider built from an item refuses a skinned mesh (`physics.source_moves`), while a volume reads the named node's mesh as the file holds it.
2. **The probe took a drawn frame for an admission.** `view3d` drew the composed NaN graph too. The probe now asks `check_operator`.
3. **The operator items named their kind twice.** An item's kind is on the item (`gpu.material@1`), and the core gives the operator its `kind` from there. These items also held `kind: 'material'` in their params, which `deep_show` refuses as `unknown_field`, so test 2 would have been refused on a right program too. It is gone from the params. Of the names left, the base's field list for the item (`OPERATOR_FIELDS`) holds all but `vertex_space`, which #286 adds. `check_operator` takes the operator bare, with its `kind`, and only the probe calls it.

One more, found while reading for the first two: each operator declared 50 ns a pixel, 4.32 ms for the two over a 240 x 180 frame, past the showpiece class's 4 ms of operator GPU time. No call of this suite applies that budget, but the document broke it. Each now declares 10.

## What was read

- Issue #286 (AC6), its oracle page, Operator output, Operator output: vertex steps before skinning, Asset: skinned playback, Asset: meshes, GPU operator, and Compile, validate and cache.
- At the base, for surfaces only: `values.rs`, `check.rs`, `check/inner.rs`, `graph/read.rs`, `emit.rs`, `module.rs` and `emit/vertex.rs` of `deep-canvas-effects`; `steps.rs` of `deep-canvas`; `view3d_reply.rs` of `deep-gpu-layer`; `op.rs` of `deep-scene3d-render`; `check_operator.rs` of `deep-gpu-layer`; `show.rs` of `deep-canvas`; `hub.rs` and `main.rs` of `deep-show`; `soft.rs` of `deep-canvas-physics`; `geometry_audit.rs`, `extruded.rs`, `geometry/shape.rs` and `physics.rs` of `deep-show`; `source.rs` of `deep-physics-rapier`.
- The suites 431, 487, 508, 522, 524, 526, 927, 1075, 1700, 1938, 1988, 2009, 2457 and 4744. Imported read only: `526/gpu/helpers.ts` and `walker.ts`, `1938/helpers.ts`, `2009/helpers.ts`, `419/helpers.ts`, `1988/glb.ts`.

## The criterion and its tests

| Criterion | ID | Tests in `ac6-normal-invalid.test.ts` |
| --- | --- | --- |
| AC6 invalid normals | `#286.5706b22b` | 1. The zero and the NaN normal each keep the vertex's own, and `operator.normal_invalid` is raised once per operator at each of 4 times. 2. The evaluated vertices, the geometry audit and physics read the arms without the steps. 3. The twin `normal_invalid_written` fails, naming `zero_arm vertex 6`. |

The fixture (`arm.ts`) is a closed square prism of 20 vertices on two joints whose elbow bends from 0 to 90 degrees in 1 s, drawn at 0, 0.25, 0.5 and 0.75 s. Two items draw it, each under its own operator. Each operator pushes every vertex 0.06 m along +x and leans every normal by (0, 1, 0), except at two vertices, where it writes the zero vector (`zero_arm`, vertices 6 and 13) or a NaN in each lane (`nan_arm`, vertices 9 and 14).

- **Drawn.** `preskin` is held to an f64 linear blend of a second file that holds the pushed vertices, the leant normals and, at the two vertices, the mesh's own normals: 1e-5 m for positions, 1e-4 for normals. A program that ignores `vertex_normal` fails at the leant vertices, and one that writes the invalid normal, or drops the vertex's offset with it, fails at the two.
- **Notices.** Each frame holds exactly `{op, item, vertex}` for `writes_zero` at vertex 6 and `writes_nan` at vertex 9, so a program that raises one per vertex, or names the last one, fails.
- **Checks.** `evaluate: ['items/<item>/skinned']` is held to the f64 blend of the unmoved file within 1e-5. `geometry.audit` finds `arm_inside`, which stands in the wall at rest, and nothing on the two arms, 0.04 m clear of the wall at rest and 0.02 m in it once pushed.
- **Physics.** The document is presented by `deep_show`, then its world is baked. Two soft volumes built from the two items bake the same step hashes with the operators as without them; the same world built from a file that holds the pushed vertices bakes others.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/286-redraft-ac6 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/286-redraft-ac6/tsconfig.json
```

The file builds `deep-gpu` and `deep-show` through `scripts/lease` and draws on the Metal device; elsewhere it reads `INCONCLUSIVE`.

## Surfaces invented here

- The NaN normal's operator is a `gpu.material@1` item with `origin: 'shipped'`. It selects the bits 0x7fc00000 at run time, by the vertex's bind position, and bitcasts them, so no shader constant is a NaN.
- The bind inputs declare `range`, as any input may: [-2, 2] m for the position, [-1, 1] for the normal.
- `vertex` in the notice is the vertex's row in the file's accessors, which is also its row in `preskin`.
- An invalid normal leaves that vertex's `vertex_offset` in force.
- `geometry.audit`, `deep_show` and `physics_bake` run through `deep-show run`, on documents whose arms name the skinned node (`node: 'body'`), since the base's audit and soft volumes read a mesh asset by node. The view3d document draws the file's scene (`node: {scene: 0}`), as the 526 suites do.
- The planted name `normal_invalid_written` is the first draft's, as the brief asks.
