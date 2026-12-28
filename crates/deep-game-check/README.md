# deep-game-check

## What it is for

The asset.game check's two measurements, built to WebAssembly by `node scripts/game-wasm.mjs` into `packages/jobs/game/check/game.wasm` (#936; canvas primitives: Asset job): geometry.shading's readings on each LOD 0 mesh node (`deep_canvas_loop::report`, its UV fill and texel density, hidden faces and islands), through `deep_game_shading`, and physics.agree on a prop's static shape, through the calls `deep-physics-rapier` exports itself (`deep_physics_call`). The check's own judgments are JavaScript in `packages/jobs/game/check`.

## Where new code goes

- `src/lib.rs`: the shading call's JSON and the WebAssembly calls. What a reading means goes in `deep-canvas-loop`, and what physics.agree casts in `deep-physics-rapier`, never here.

## What it may import

`deep-canvas-loop`, `deep-physics-rapier` and `serde_json`.

## Deviations

None.
