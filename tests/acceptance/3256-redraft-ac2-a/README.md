# #3256, criterion 2: naga and a size check let the swapped `Frame` through

A blind redraft, written at base `9f0724dc2c`. The work #3256 asked for is on that commit, so the test passes there, and the planted programs below show that it can fail. Nothing in another `3256` folder was read.

> A twin of `scene3d.wgsl` with `sky_top` and `sky_low` swapped in `Frame` fails, naming the pair, both fields and their offsets. naga validates the twin and its `Frame` is the size `FrameUniform` is, which is all a pipeline and a binding check, and the test shows both

`#3256.7baa6339`. Only its second sentence is drafted here. That the lane fails the twin has a test of its own.

## What was read

- Issue #3256, `AGENTS.md`, ADR 0001, and the design's Built to be hard to get wrong, Dogfooding, and Compile, validate and cache.
- In `crates/deep-scene3d-render`: `src/scene_source.rs`, `scene3d.wgsl`, `lib.rs` (`FrameUniform`, `shader`), what `shader` lays over the scene (`targets.rs`, `captures.rs`, `planted.rs`, `clear.rs`), `shader_layout.rs`, `print.rs` (how naga is called) and `Cargo.toml`.
- `crates/deep-gpu/src/layout.rs`, `crates/deep-canvas-scene3d/src/cut.rs`, `vendor/naga/src/valid`, and for form `tests/acceptance/3016-redraft-metal-b` and the head of `tests/acceptance/4392/fusion.rs`.

## How it is read

`swapped_frame.rs` holds one test, `a_frame_with_sky_top_and_sky_low_swapped_passes_naga_at_the_size_of_frame_uniform`:

    cargo test --locked -p deep-scene3d-render --test acceptance_3256_redraft_ac2_a -- --nocapture

- **The scene.** The renderer's own `scene_source`, compiled into the test from its file, joins the scene's shader, so a file added to the scene is in the twin too. Both of its forms are read, with rays and without. What `shader` lays over it changes nothing unless a wrong program is planted. On a device with barycentric input the renderer also rewrites the inputs of some fragment entry points, which is left out: it needs a device.
- **The twin.** That text with the lines of `sky_top` and `sky_low` in `Frame` exchanged.
- **naga.** It parses the twin and validates it with every validation flag. Every capability is allowed: a capability is an optional feature a device offers, and which of them the scene uses isn't this criterion's.
- **`Frame`.** Its size and its fields' offsets are naga's.
- **`FrameUniform`.** It is private to the crate, so its fields are read from `lib.rs`. Each is made of `f32` or `u32`, four bytes wide, so `#[repr(C)]` leaves no gap: an offset is the sum of the sizes before it, and the size is the sum of them all.

The swap is in what naga read when `sky_top` sits where the host has `sky_low`, and `sky_low` where it has `sky_top`. The test holds that and the equal sizes, and prints both.

## Expected values

By hand from the base's `FrameUniform`, in bytes: `clip` 0, `right` 64, `up` 80, `viewport` 96, `light` 112, `px` 128, `sky_top` 144, `sky_low` 160, `inverse_clip` 176, `eye` 240, `cut` 256 (four planes), `cut_info` 320, `cap` 336, and the end at 352. So the twin's `Frame` is 352 bytes, with `sky_low` at 144 and `sky_top` at 160. The test holds none of these numbers. It works them out from the struct, so a field added on both sides leaves it passing.

## Planted wrong programs

Each edits one product file and is put back (`TWINS-RUN.txt`):

- `Frame` gets one more `vec4<f32>`: "`Frame` is 368 bytes and `FrameUniform` is 352".
- The scene's `frame` loses its group and binding: "naga refuses the twin with rays", "Binding decoration is missing or not applicable".
- The product's own `Frame` has the two fields swapped, so the test's swap puts them right: "the swap isn't in the twin with rays".
- `FrameUniform` gets one more `[f32; 4]`: "`Frame` is 352 bytes and `FrameUniform` is 368".
