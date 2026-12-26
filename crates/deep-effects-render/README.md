# deep-effects-render

## What it is for

This crate runs effects on the GPU (#380). deep-canvas-effects turns checked operator steps into WGSL. [The compiler](src/compile.rs) validates that WGSL with every naga check and no optional capabilities. The renderer compiles each key once and times passes with wgpu-profiler. The 3D chain includes glow's mip chain, the ground grid, the shadow filter, sparks and the selection outline.

The [app](../deep-app/src/scene_view.rs), [web player](../deep-player/src/gpu.rs), [deep-show](../deep-show/src/scene3d.rs) and [GPU proof binary](../deep-gpu-layer) use these passes. The [2D compositor](../deep-groups-render/src/groups.rs) also uses the operator runner.

## Where new code goes

- `src/compile.rs`: reading, checking, validating and caching an operator's WGSL. `src/runner.rs`: one checked operator's pipeline and bind groups on wgpu.
- `src/frame.rs`: the effects chain inside scene3d's post passes, and the `Planted` wrong programs.
- `src/drawn.rs`: a drawn look's passes (`drawn.wgsl`): a frame's `Page`, the 2D passes and a drawing look's 3D post pass (`Post3`, `frame3`), moved here from deep-groups-render for #3517 so the app's 3D view draws them; deep-groups-render re-exports them. `src/drawn/media.rs`: fills painted in their mediums, all those of one level in one pass.
- `src/scene.rs`: a scene made ready to draw: `staged` for a frame, `moment` for one moment of its shutter. `src/samples.rs`: a frame's open shutter (`Shutter`) and the mean of its samples (`Sum`). `src/blur.rs`: what moves between two moments, and what a blur leaves out. The hub's exports and `view3d` both draw through them ([ADR 0160](../../docs/adr/0160-an-export-draws-every-sample-the-blur-and-each-shots-look.md)).
- `src/chrome.rs`: the operators the app's window effects run. It hands deep-app each graph's checked WGSL and inputs, and deep-shell compiles and draws them.
- `src/glow.rs`: the glow's mip-chain plan, shared by the frame, the GPU run and the CPU reference. `src/reference.rs`: a shipped pass against its CPU reference in f64.
- [Frame tests](src/frame/tests.rs) check device allocations and compare pixels from reused and fresh bindings. The [acceptance suite](../../tests/acceptance/380) exercises the effects through the `deep-gpu` binary. `Cargo.toml` hosts deep-canvas-effects' blind suites as test targets (including tests/acceptance/1312, 1397 and 3799), since the canvas lint reads only files inside that crate.
- Each WGSL file here has its analytic fixture, CPU reference and planted twin in deep-gpu-layer's `src/passes/` (#1428); a new WGSL file or string needs its row in `crates/deep-gpu-layer/fixtures/passes.json`.
- An operator's graph, checks and WGSL emitter belong in deep-canvas-effects, which touches no GPU.

## What it may import

A render crate on the GPU layer: deep-canvas, deep-canvas-effects, deep-canvas-scene3d, deep-effects-source, deep-gpu and deep-scene3d-render through their crate roots, deep-canvas-motion for the motion program a document's composed operators are evaluated with (`src/docops.rs`), deep-canvas-drawn and deep-canvas-marks for a drawn look's fields and mediums (`src/drawn.rs`), plus naga, wgpu, wgpu-profiler, serde_json and deep-pixels (named `image`). No GPUI and no app crate.

## Deviations

- `src/particles.wgsl`: the one hand-written shader here, the instanced draw of the particles a shipped compute operator wrote this frame; every operator's own WGSL comes from the emitter. Its header notes nothing in it is ported.
- `src/frame.rs`: `Planted` holds wrong programs (no Karis average, off-by-two, a slow glow), each reachable only through the binary's `--planted`.
