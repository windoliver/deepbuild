# deep-bake

## What it is for

The canvas's own evaluation of a material, built to WebAssembly for the bake job (#1912; canvas primitives: Asset job: bake): `deep_canvas_effects::surface::material_at` over a list of surface points, each a position, normal, uv0, tangent and face normal, answering each point's base colour, alpha, metallic, roughness, tangent-space normal and emission. It is built by `node scripts/bake-wasm.mjs` into `packages/jobs/bake/tool/bake.wasm`, which the bake tool and its output checks load. `deep-gpu`'s `material_at` call answers from the same function natively.

## Where new code goes

- `src/lib.rs`: the call's JSON and the WebAssembly calls. What a material means goes in `deep-canvas-effects` (`surface.rs`) and `deep-canvas-scene3d` (`pattern.rs`), never here.

## What it may import

`deep-canvas-effects` and `serde_json`.

## Deviations

None.
