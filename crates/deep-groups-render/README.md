# deep-groups-render

## What it is for

The `deep-gpu` binary and `deep-show` use this crate to draw a 2D writer layer (#1561). The [strip renderer](../deep-marks-render/src/gpu.rs) draws runs of marks. [The compositor](src/groups.rs) isolates each group, runs its passes and blends it with its backdrop (#430). A mark's coverage supplies paint, light and cast shadows (#467, #2031, #2032).

The drawn passes read the page for paper, medium and relief (#149). Keeping the frame here lets `film2d` and deep-show's `frames` share that drawing without a dependency on the proof binary.

## Where new code goes

- `src/groups.rs` and `src/groups/compose.rs`: the compositor and its shader (`groups.wgsl`). `src/groups/levels.rs`: which marks and filled items can be drawn in one pass; an item goes above the highest item it touches, one soft mask a level.
- `src/drawn.rs`: deep-effects-render's drawn passes under this crate's name (a frame's `Page`, the passes and a drawing look's 3D post pass moved there for #3517), with `frame3` taking this crate's planted programs. `src/paintfx.rs`, `src/lightfx.rs`: a mark's paint and a lit group's light, each beside its shader.
- `src/frame2.rs`: a 2D frame as `film2d` draws it: its items through the 2D camera, its page, the layer the compositor takes, and `Frames2`, a host's frames drawn off any window.
- `src/read.rs`: a texture read back from the device.
- `src/lib.rs`: the `Planted` wrong programs these modules hold, each reachable only through a binary's `--planted`.
- Tests: `tests/levels.rs` counts the submissions separate items take, and the textures they take under soft masks, and compares items drawn together with each drawn in turn; the acceptance suites drive the crate through `deep-gpu` and `deep-show` (tests/acceptance/430, 149, 467, 2031, 2032, 1561); the drawn passes' shader is validated by deep-effects-render's unit test, and the layout lane (#3256) holds each `#[repr(C)]` struct to the shader struct it names with `deep_gpu::paired!` (`src/shader_layout.rs`: the modules, the structs with one side only, and the lane's two small pairs).
- A film's shots, print finishes, indexed looks and look regions stay in deep-gpu-layer's `film.rs`; a look's fields as read and checked belong in deep-canvas-drawn, which touches no GPU.

## What it may import

The compositor uses deep-canvas, deep-canvas-marks, deep-canvas-drawn, deep-canvas-effects and deep-canvas-scene3d, deep-gpu, deep-effects-render, deep-scene3d-render and deep-marks-render (for the strip renderer), each through its crate root, plus deep-pixels (named `image`), bytemuck, naga, serde_json and wgpu. No app crate, and neither proof binary's crate.

## Deviations

- `src/lightfx.rs`: `--planted light_stale_list` keeps each lit group's last light list in a thread-local, as it did in deep-gpu-layer.
- The drawn passes live in deep-effects-render (`src/drawn.rs`), which holds a drawing look's 3D post pass beside the 2D passes, since both draw through one set of pipelines; the app's 3D view reaches them there.
- `src/shader_layout.rs`: the feature `plant-3256-host-sizes` (never in a shipped build; a release build refuses it) makes the layout lane sum the host's field sizes for the shader's offsets, a wrong program a test must catch.
