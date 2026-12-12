# deep-effects-render

## What it is for

The effects module's render side on the GPU layer (#380): each shipped operator's WGSL, which deep-canvas-effects writes from its checked steps, is validated by naga with every check and no optional capability, compiled once per key, and run as a full-screen pass in its place in a 3D view's frame (glow's mip chain, the ground grid, the shadow filter, sparks and the selection outline), each pass timed with wgpu-profiler. deep-gpu-layer's `deep-gpu` binary calls it.

## Where new code goes

- `src/compile.rs`: reading, checking, validating and caching an operator's WGSL. `src/runner.rs`: one checked operator's pipeline and bind groups on wgpu.
- `src/frame.rs`: the effects chain inside scene3d's post passes, and the `Planted` wrong programs.
- `src/drawn.rs`: a drawn look's passes (`drawn.wgsl`): a frame's `Page`, the 2D passes and a drawing look's 3D post pass (`Post3`, `frame3`), moved here from deep-groups-render for #3517 so the app's 3D view draws them; deep-groups-render re-exports them.
- `src/glow.rs`: the glow's mip-chain plan, shared by the frame, the GPU run and the CPU reference. `src/reference.rs`: a shipped pass against its CPU reference in f64.
- No tests of its own here: tests/acceptance/380 proves it through `deep-gpu` (crates/deep-gpu-layer). `Cargo.toml` hosts deep-canvas-effects' blind suites as test targets (tests/acceptance/1312, 1397 and 3799), since the canvas lint reads only files inside that crate.
- Each WGSL file here has its analytic fixture, CPU reference and planted twin in deep-gpu-layer's `src/passes/` (#1428); a new WGSL file or string needs its row in `crates/deep-gpu-layer/fixtures/passes.json`.
- An operator's graph, checks and WGSL emitter belong in deep-canvas-effects, which touches no GPU.

## What it may import

A render crate on the GPU layer: deep-canvas, deep-canvas-effects, deep-canvas-scene3d, deep-effects-source, deep-gpu and deep-scene3d-render through their crate roots, deep-canvas-motion for the motion program a document's composed operators are evaluated with (`src/docops.rs`), deep-canvas-drawn and deep-canvas-marks for a drawn look's fields and mediums (`src/drawn.rs`), plus naga, wgpu, wgpu-profiler, serde_json and deep-pixels (named `image`). No GPUI and no app crate.

## Deviations

- `src/particles.wgsl`: the one hand-written shader here, the instanced draw of the particles a shipped compute operator wrote this frame; every operator's own WGSL comes from the emitter. Its header notes nothing in it is ported.
- `src/frame.rs`: `Planted` holds wrong programs (no Karis average, off-by-two, a slow glow), each reachable only through the binary's `--planted`.
