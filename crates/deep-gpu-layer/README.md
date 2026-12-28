# deep-gpu-layer

## What it is for

The binary `deep-gpu`, the proof surface for the GPU layer (#377): `deep-gpu run` plays a JSON scenario of calls against one app's GPU layer, parity scenes drawn off the UI thread into a surface's slots and, on macOS, shown in a headless deep-shell window over a page and under the question card and captured from it. It also runs the handoff's conformance, the blank guard's comparisons, the compile thread and the plug-in fixture, and later issues' calls: the meter (#379), 3D views (#378), effects (#380), status and hosts (#382) and levels (#383). The suites in tests/acceptance/377 to 383 drive it.

## Where new code goes

- `src/main.rs`: the command line, call dispatch and the `Planted` list; each call family in its own module (`frames.rs`, `conformance.rs`, `live.rs`, `view3d.rs`, `effects.rs`, `host.rs`, `levels.rs`, `golden.rs`, `timing.rs` and the rest).
- `src/truth.rs`: the truth lane's calls (#1396): a material's directional albedo by raster's lobes and by the tracer's, and the noise check on two seeds' frames.
- `src/passes.rs`: the fixture table (`fixtures/passes.json`) and the `passes` and `pass_fixture` calls (#1428): every WGSL pass we write, a `*.wgsl` file under this crate or deep-effects-render or a WGSL string under `crates/`, runs on its analytic fixture (`fixtures/passes/<pass>.json`, expected values written by hand) beside its CPU reference, and its planted twin fails it. One module per pass under `src/passes/`; `scripts/pass-fixtures.mjs` fails a pass with no row.
- `src/worker.rs`: the render thread that owns all GPU work. `src/window.rs`: the headless window and its capture.
- Test-only modules (`src/allocations.rs`, `src/testgpu.rs`, `src/burn.wgsl`) build only under `test-meter`; keep new test fixtures behind a feature too.
- Tests: the acceptance suites drive the binary; the unit tests are `src/plugin.rs`'s and the layout lane's (#3256): a `#[repr(C)]` struct a shader reads names its shader struct with `deep_gpu::paired!`, and `src/shader_layout.rs` lists the modules and the structs with one side only.
- Code the app also needs belongs in deep-gpu or a render crate, not here.

## What it may import

The proof binary uses deep-gpu, the canvas and render crates, deep-effects-source, deep-codecs, deep-pixels, deep-logic, deep-physics-rapier, deep-fonts, deep-oracle (the goldens' FLIP, the one function the oracle lanes use) and deep-text. On macOS and Windows it also links deep-app and deep-shell. No crate depends on it.

## Deviations

- `build.rs`: reads the workspace's Cargo.lock for the wgpu and wgpu-profiler versions, for a run's environment fingerprint and the profiler it names (#380).
- `src/reference.rs`: the CPU reference computes a scene's frame byte for byte from the scene alone and shares no code with the GPU path; it is what the conformance run checks the handoff against, so keep it apart from `src/scene.rs`.
- `src/main.rs`: its counting global allocator, the crate's one `unsafe impl`, is compiled only under `test-meter` (#379).
