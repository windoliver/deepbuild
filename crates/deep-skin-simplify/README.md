# deep-skin-simplify

## What it is for

Levels of a skinned mesh that bend like it (#289; canvas primitives: Asset job: skin-aware simplify). `Skinned::read` takes one skinned node of a glTF file; `sequence` collapses its edges one at a time, cheapest first, and logs each as `[vertex, onto]`; `replay` turns the input's indices and a run of that log into a level's; `Levels` picks each level from the one sequence and `Measure` finds how far a level lies from the full mesh at bind and with each joint in turn bent about each of its axes. The probe's `simplify` call uses it natively. `node scripts/skin-wasm.mjs` builds it to WebAssembly for the engine jobs' simplify tool and its `simplify.skin` check.

## Where new code goes

- `src/skin.rs`: what is read from a file, positions scaled so the bounding box's largest side is 1.
- `src/collapse.rs`: which edge collapses next and which may not.
- `src/quadric.rs`: how far a point lies from the planes and the kept attributes gathered so far.
- `src/posed.rs`: the poses and the measured errors.
- `src/job.rs`: the levels a job asks for and the WebAssembly call's JSON.

## What it may import

`deep-canvas`, `deep-canvas-scene3d` and `serde_json`.

## Deviations

- `src/collapse.rs`: a vertex shared by position but split by its attributes (a texture seam, a hard edge) collapses only along the split, one log entry for each of its copies.
