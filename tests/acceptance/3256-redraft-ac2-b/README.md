# Blind redraft of #3256's second criterion, its second sentence

Written blind at base `9f0724dc2c`, which holds the work the issue asked for. Nothing in another `3256` folder was read.

Criterion `#3256.7baa6339`:

> A twin of `scene3d.wgsl` with `sky_top` and `sky_low` swapped in `Frame` fails, naming the pair, both fields and their offsets. naga validates the twin and its `Frame` is the size `FrameUniform` is, which is all a pipeline and a binding check, and the test shows both

Only the second sentence is drafted here. The first, that the lane fails the twin, has a test of its own.

```sh
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-scene3d-render --test acceptance_3256_redraft_ac2_b
```

## What was read

The issue, `AGENTS.md`, `docs/technical-design.md` (Dogfooding, Built to be hard to get wrong) and `docs/canvas-primitives.md` (Compile, validate and cache). On the base: `deep-scene3d-render`'s `lib.rs`, `scene_source.rs`, `scene3d.wgsl`, `shader_layout.rs`, the files that build the module and `print.rs`'s naga test, `deep-gpu`'s `layout.rs`, and naga's source in `vendor/naga`. For their form only: 5788's README and the head of 2658's `resting.rs`.

## How the test reads the two sides

It opens no GPU device and reads only files under `crates/deep-scene3d-render/src`.

- **The module:** the files `scene_source.rs` lists, in its order, then each of its two endings, with rays and without: the text the renderer hands to wgpu. Its planted programs are off. Where a device has barycentrics it also rewrites the head of two fragment functions, which the test leaves out, since neither touches `Frame`.
- **The twin:** the `sky_top` and `sky_low` lines exchanged inside `struct Frame`, in that text. No file is changed.
- **`Frame`:** naga's own offsets and size for the struct of that name, once its parser has read the twin. Its validator runs every check, with every capability on, since which ones a device has is not the criterion's.
- **`FrameUniform`:** its fields as `lib.rs` writes them. Each is an array of 4-byte scalars, which `#[repr(C)]` lays end to end with no padding, so an offset is the sum of the sizes before it. The test refuses any other type. `cut`'s length is `deep_canvas_scene3d::cut::MAX_PLANES`, 4.

## Expected values, by hand from the base's `FrameUniform`

| Value | From |
|---|---|
| 352 bytes, both sizes | `clip` 64, seven `[f32; 4]` 112, `inverse_clip` 64, `eye` 16, `cut` 4 × 16, `cut_info` 16, `cap` 16 |
| 144, where the twin's `sky_low` is | `FrameUniform`'s `sky_top`: `clip` 64, then `right`, `up`, `viewport`, `light`, `px`, 16 each |
| 160, where the twin's `sky_top` is | `FrameUniform`'s `sky_low`: 144 + 16 |

The test pins none of the three. It takes them from `lib.rs`, so a field added to both structs doesn't fail it.

## Planted wrong programs (`TWINS-RUN.txt`)

| Edit | Test that fails, and why |
|---|---|
| `Frame` has one more `vec4<f32>` at its end | `naga_validates_…`: 368 bytes against 352 |
| `env` is bound where `lights` is, which naga's parser takes | `naga_validates_…`: its validator refuses the twin |
| `FrameUniform` has one more `[f32; 4]` at its end | `naga_validates_…`: 352 bytes against 368 |
| `Frame` holds `sky_low` before `sky_top`, so the twin puts them back | `naga_reads_…`: `sky_top` at 144, not 160 |
