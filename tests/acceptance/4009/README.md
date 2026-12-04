# #4009 acceptance tests

Written blind from issue #4009, its design sections and the base commit `513165b9d`.

## Read

- Issue #4009 and its oracle page (`doneright/oracles/issues/4009.md`): criterion 1's formulas follow Blender Cycles' procedural textures at `0a185570987c77ae54d4f77fa7888f08609e2b96`; criteria 2–4 have no upstream test.
- `docs/canvas-primitives.md`: The operator, its steps, inputs, outputs and checks; Operator cost and limits; Operator budgets by class; Material: texture maps.
- The #429, #486 and #2511 suites, for the `deep-gpu run` protocol and the `op_table` / `steps_reference` / `check_operator` calls.
- At the base: `crates/deep-gpu-layer/src/{main.rs, calls.rs, steps_ref.rs, effects.rs, effects/check_operator.rs}`, `crates/deep-canvas/src/steps.rs`, `crates/deep-canvas-effects/src/{check.rs, check/inner.rs, graph.rs}`.

## Running

```sh
npx vitest run tests/acceptance/4009
```

Each file builds `deep-gpu` once (`cargo build --locked --bin deep-gpu`, debug) and sends JSON-lines scenarios to `deep-gpu run`. Off macOS every test fails with `INCONCLUSIVE:`, never passing.

## Surface under test

Existing calls, unchanged in shape:

- `op_table` → `entries[]` of `{name, weight, fetches, public, …}`.
- `steps_reference` → `steps[]` of `{op, size: [64, 64], gpu, cpu}` (SHA-256 names of little-endian RGBA f32 files in `out`) and `failed[]` of `{op, reason}`.
- `check_operator {operator, assets?, class?, reference?: {size}}` → `{outcome, issues[{code, severity}], reached: {naga, pipeline, gpu}, estimate_ns, reference?: {size, gpu, cpu}}`.

What the tests need the implementation to add:

| Step | Kinds the tests use | Args | Output read |
|---|---|---|---|
| `voronoi_3d@1` | pass, material | `p: vec3<f32>`, `seed: u32` literal, `feature: f1 \| f2 \| smooth_f1 \| edge_distance` | f32 |
| `fbm_3d@1`, `ridge_3d@1` | pass, material | `p`, `seed`, `octaves: 1..8` literal | f32 |
| `wave_3d@1` | pass, material | `p`, `scale: 1`, `axis: x`, `profile: sine`, `phase: 0.5` | f32 |
| `brick_3d@1` | pass, material | `p`, `seed` | f32 |
| `triplanar_sample@1` | pass, material | `tex` (texture input), `p`, `n: vec3<f32>` | ports `color` (vec3 or vec4) and `weights` (vec3) |
| `color_ramp@1` | pass, material | `x: f32`, `stops: [{at, color: [r,g,b,a]}]` (≤ 16), `space: linear \| oklab` | vec3 or vec4 |
| `surface.curvature@1`, `surface.pointiness@1` | material | none | f32 |

- Every new step is a public `op_table` entry; each procedural step has `weight > 0`; `triplanar_sample@1` has `fetches > 0`.
- `steps_reference` gains a row for each of the nine new steps, at 64 × 64 = 4,096 seeded points.
- Refusal codes `op.octaves_cap` (fbm_3d with octaves 12) and `op.ramp_stops_cap` (color_ramp with 20 stops), raised by the check, with `reached.pipeline: false`.
- Fetch ceiling: the existing `operator_limit` past 16 material fetches in `class: "figure"`, with 32 allowed in `class: "showpiece"`. ALU ceiling: the existing `cost_understated` when the estimate exceeds the declared `cost` by more than 25%.
- Planted name `voronoi_trig_hash` for `deep-gpu run --planted`: `voronoi_3d`'s GPU hash built on trig (`fract(sin(…) × 43758.5453)`-style) in place of the pinned integer bit-mixing.

The seeded points: in a 64 × 64 pass, each pixel hashes its coordinates with `hash@1` and `rand@1` into `p ∈ [-4, 4]³`, a normal `n` (normalized from `[-1, 1]³`) and a ramp input `x ∈ [-0.2, 1.2]`. The triplanar texture is an 8 × 8 striped PNG passed as an asset.

## Criteria → tests

| Criterion | ID | Test |
|---|---|---|
| 1. Every new step on GPU matches its CPU reference within `1e-4` over 4,096 seeded 3D points; `triplanar_sample` weights sum to 1 within `1e-5` | `#4009.29b97315` | `reference.test.ts`: every new step's `steps_reference` row within 1e-4; each procedural step and variant (four voronoi features, both ramp spaces) through `check_operator`'s `reference` within 1e-4 and varying, and triplanar's `weights` lanes summing to 1 within 1e-5 on GPU and CPU |
| 2. `fbm_3d` with 12 octaves or `color_ramp` with 20 stops refused with `op.octaves_cap` or `op.ramp_stops_cap` | `#4009.f7d1594c` | `caps.test.ts`: 8 octaves and 16 stops check; 12 and 20 are refused with their codes before a pipeline |
| 3. Every new step in the cost model; a graph past its class's ALU/fetch ceiling refused before any pipeline | `#4009.250ce72c` | `cost.test.ts`: op_table weights and fetches, and each step raising `estimate_ns` over a control; triplanar copies past 16 fetches refused in a figure, accepted in a showpiece; 64 fbm_3d copies under one copy's declaration refused with `cost_understated` |
| 4. Planted: a trig-hash `voronoi_3d` fails criterion 1's parity | `#4009.61fb5806` | `planted.test.ts`: criterion 1's voronoi parity passes unplanted and fails under `voronoi_trig_hash` |

"Cross-machine parity" in criterion 4 is read as the GPU-vs-f64-reference comparison of criterion 1: the reference is the same on every machine, so a GPU whose trig differs from it fails here on one machine.
