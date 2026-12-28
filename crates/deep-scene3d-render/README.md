# deep-scene3d-render

## What it is for

This crate draws each 3D writer layer as a batch (#378). It updates only changed instance records and replays a render bundle while its draw key holds. It uses reversed Z for depth and a separate object-ID target for picking. One output pass applies exposure and tone mapping, then writes sRGB to the slot. The renderer also draws the key light's shadow map (#380) and the status guard and colors after the finish (#382).

The [app](../deep-app/src/scene_view.rs), [web player](../deep-player/src/gpu.rs), [export host](../deep-show/src/scene3d.rs) and [GPU proof binary](../deep-gpu-layer) draw through it. The [effects renderer](../deep-effects-render/src/frame.rs) implements its post passes. The [group compositor](../deep-groups-render/src/groups.rs) uses its status guard.

## Where new code goes

- `src/lib.rs`: the renderer and its batches. `src/renderer.rs`: the renderer's fields. `src/env_frame.rs`: the environment's state and its preparation each frame. `src/cascades.rs`: the key sun's cascades. `src/outlines.rs`: the outline and label passes' draws and the stroke outlines. `src/module.rs`: the GPU-layer adapter and pass declarations. `src/planted.rs`: the proof binary's wrong-program switches. `src/mesh.rs`: unit meshes. `src/shadow.rs`: the shadow map. `src/status.rs`: the status passes.
- `src/ao.rs` and `src/ao.wgsl`: the depth/normal prepass, cosine-weighted direction march and edge-aware blur. `src/ao_shade.wgsl`: the surface-aware upsample and ambient visibility input; `src/ambient.wgsl`: the sky/environment lighting that reads it.
- WGSL sits beside the Rust that loads it with `include_str!`, one file per pass.
- A `#[repr(C)]` struct a shader reads names its shader struct beside its definition with `deep_gpu::paired!` (#3256), and `src/shader_layout.rs` lists the modules as the renderer assembles them and the structs with one side only, each with its reason. `src/records.rs`: the line, point, text and puff records, each beside its attribute list.
- Unit tests sit in a `#[cfg(test)]` module of the file they test (`src/lib.rs`'s in `src/tests.rs`); tests/acceptance/378, 380, 382, 383 and the later 3D issues prove the passes through `deep-gpu` (crates/deep-gpu-layer).
- What a 3D item is and how it is checked belongs in deep-canvas-scene3d, which touches no GPU; a 2D effect pass goes in deep-effects-render, and a pass that reads the 3D targets goes here.

## What it may import

A render crate on the GPU layer. It uses deep-canvas (color, resource accounting and exposure queries), deep-canvas-scene3d, deep-canvas-effects (a material operator's graph), deep-canvas-marks (the look's print fields), deep-fonts (the bundled font reader), deep-hdr (every environment and a six-face cube, #1635) and deep-gpu through their crate roots, plus wgpu, wgpu-profiler, web-time, bytemuck and meshopt (a proxy band's mesh, made where a scene is drawn, #2738). No GPUI and no app crate.

## Deviations

- `src/busy.wgsl`: the planted slow_gpu_frame twin's pass (#383), never in a shipped frame; it is not dead code.
- `src/planted.rs`: `Planted` holds wrong programs (forward Z, encoding twice, skipping the encode, stale replays), each reachable only through the binary's `--planted`.
- `src/ao_main.wgsl`: #2516's frozen wrong visibility loop from main; the full-radius twin changes only its point length. Shared prepass, blur and shading remain real.
