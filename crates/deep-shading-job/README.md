# deep-shading-job

## What it is for

geometry.shading's six defect counts on a mesh job's input and output, built to WebAssembly for the jobs' output checks (#454; canvas primitives: Asset job): each output goes through the mesh probe, the canvas's glTF import (`deep_canvas_scene3d::gltf::import`), and only an output it admits is read by geometry.shading's reader (`gltf::primitives`), placed in world space and counted by `deep_canvas_loop::count::count` with geometry.shading's defaults. It answers the input's counts, summed over the input files, the most of each defect any measured part of the output holds, and each part whose count passes the input's, with up to eight IDs as geometry.shading gives them (`<primitive>:<triangle>`, `<primitive>:<vertex>`, `<vertex>/<vertex>`). An output the probe refuses answers the refusal and is never counted. It is built by `node scripts/shading-wasm.mjs` into `check/shading.wasm` of the `engine`, `asset-tools` and `unwrap` job plug-ins, beside the loader `shading.mjs` that turns the answer into a check's failures and readings.

## Where new code goes

- `src/lib.rs`: the call's JSON, the placing of each node and the WebAssembly calls. What a defect means goes in `deep-canvas-loop` (`count.rs`) and what a file may hold in `deep-canvas-scene3d` (`gltf.rs`), never here.
- `scripts/shading-wasm/shading.mjs`: the loader, copied into each plug-in by the build.

## What it may import

`deep-canvas`, `deep-canvas-loop`, `deep-canvas-scene3d` and `serde_json`.

## Deviations

- `src/lib.rs`: a part with more than one node numbers its primitives across its nodes in order, so an ID is geometry.shading's own only where the part is one node.
- `src/lib.rs`: the plant `measure-before-probe`, which #454's acceptance tests set through the hub's `DEEP_454_PLANT`, counts the outputs before the probe and counts a file the probe refuses as empty.
