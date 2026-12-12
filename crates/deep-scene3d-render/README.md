# deep-scene3d-render

## What it is for

scene3d's render module on the GPU layer (#378): each 3D writer layer is a batch whose instance records are written only where one changed and whose draws replay from a render bundle while its draw key holds; depth is reversed Z, an object-ID target carries pick IDs, and one output pass applies exposure and the tone map and encodes sRGB into the slot. It also draws the key light's shadow map (#380) and the status guard and status colors after the finish (#382). deep-effects-render, deep-gpu-layer and deep-show call it.

## Where new code goes

- `src/lib.rs`: the renderer and its batches. `src/module.rs`: the GPU-layer adapter and pass declarations. `src/planted.rs`: the proof binary's wrong-program switches. `src/mesh.rs`: unit meshes. `src/shadow.rs`: the shadow map. `src/status.rs`: the status passes.
- `src/ao.rs` and `src/ao.wgsl`: the depth/normal prepass, cosine-weighted direction march and edge-aware blur. `src/ao_shade.wgsl`: the surface-aware upsample and ambient visibility input; `src/ambient.wgsl`: the sky/environment lighting that reads it.
- WGSL sits beside the Rust that loads it with `include_str!`, one file per pass.
- A `#[repr(C)]` struct a shader reads names its shader struct beside its definition with `deep_gpu::paired!` (#3256), and `src/shader_layout.rs` lists the modules as the renderer assembles them and the structs with one side only, each with its reason. `src/records.rs`: the line, point, text and puff records, each beside its attribute list.
- Unit tests sit in a `#[cfg(test)]` module of the file they test (`src/lib.rs`'s in `src/tests.rs`); tests/acceptance/378, 380, 382, 383 and the later 3D issues prove the passes through `deep-gpu` (crates/deep-gpu-layer).
- What a 3D item is and how it is checked belongs in deep-canvas-scene3d, which touches no GPU; a 2D effect pass goes in deep-effects-render, and a pass that reads the 3D targets goes here.

## What it may import

A render crate on the GPU layer: deep-canvas-scene3d, deep-canvas-effects (a material operator's graph), deep-canvas-marks (the look's print fields), deep-fonts (the bundled font reader), deep-hdr (every environment and a six-face cube, #1635) and deep-gpu through their crate roots, plus wgpu, wgpu-profiler, bytemuck and meshopt (a proxy band's mesh, made where a scene is drawn, #2738). No GPUI and no app crate.

## Deviations

- `src/busy.wgsl`: the planted slow_gpu_frame twin's pass (#383), never in a shipped frame; it is not dead code.
- `src/planted.rs`: `Planted` holds wrong programs (forward Z, encoding twice, skipping the encode, stale replays), each reachable only through the binary's `--planted`.
- `src/ao_main.wgsl`: #2516's frozen wrong visibility loop from main; the full-radius twin changes only its point length. Shared prepass, blur and shading remain real.
