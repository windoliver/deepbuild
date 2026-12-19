# Blind redraft a of #2657's AC6, its Metal half

A fresh blind draft of the Metal half of #2657's sixth criterion, written from the issue, `AGENTS.md`, the design and
the base `dfaa950f2a` (on main) alone. The job read no other draft of #2657's tests, no fix and no pull request.

## The criterion

AC6 `#2657.92acfd65`: "Two frames of a swaying tree whose parameters hold submit no command buffer for sway. Two frames
at times where the tree visibly moves differ by pixel and equal the merge base's by hash. A planted renderer that never
runs the pass after the first frame fails, naming the frame"

This folder covers its second and third sentences: the pixel half on Metal and its planted twin. The noop half (frames
whose sway parameters hold submit no command buffer) is not here.

## What was read

- Issue #2657 and its comments; of the design, canvas primitives' The cost model, printed by its anchor (the issue is
  closed, so `design-section.mjs --issue 2657` prints BLOCKED), and the modifier stack's `sway` fields, semantics and
  cost lines in `docs/canvas-primitives.md`.
- At the base: `crates/deep-scene3d-render/src/sway.rs` (`Sways::move_all`, its `first_frame_only` switch, and its
  own noop test's tree), `planted.rs` (`Planted::sway_first_frame_only`), `lib.rs`'s three calls of `move_all` in the
  whole and placed prepares, `module.rs`'s `draw_offscreen`, `sway.wgsl` (lean = (1 − strength) × sin(2π hz t + phase)
  + strength × gust), `crates/deep-canvas-scene3d/src/stack.rs`'s `mod.sway@1` parse, `scene.rs`'s `Swaying`,
  `builders.rs`'s `lathe@1` outline, `crates/deep-canvas/src/camera.rs`'s orbit convention.
- For form only: `tests/acceptance/3024/` (`pixels.rs`, `common.rs`, its hash fixture) and
  `tests/acceptance/4429-redraft-ac2-orbit/`.

## The tests

`sway_pixels.rs`, one renderer per test on the platform GPU (`Backend::Gpu`, Metal here), each frame drawn whole with
`draw_offscreen` (BGRA8, 160 × 120 px) from the document evaluated at its t.

The tree: a `lathe@1` of 16 segments, a 1 m trunk under a cone 2 m tall, green, with `mod.sway@1` of amount 0.6 m,
hz 0.5, the wind toward +x, gust strength 0 and seed 7, so its lean is the slow sway alone, sin(2π · 0.5 · t + phase).
A still camera 7 m out on +z (orbit azimuth 0, elevation 10°) sees the wind across the frame, under a sky and an
unshadowed sun. The document has no channels: nothing but the sway changes with t.

The frames are t = 0.5 s and t = 1.5 s, half a sway period apart, so the tree leans by equal and opposite amounts.

- `ac6_on_metal_two_frames_of_a_swaying_tree_at_times_where_it_moves_differ_by_pixel_and_equal_the_merge_base_by_hash`:
  each frame's FNV-1a 64 hash equals the merge base's (`fixtures/tree-hashes.json`), and the two frames differ in at
  least 100 pixels. The tree is checked to sway on the GPU (its solid carries `sway`) at both times.
- `ac6_on_metal_a_renderer_that_never_runs_the_sway_pass_after_the_first_frame_fails_naming_frame_2`: the same frames
  from a renderer under `Planted { sway_first_frame_only: true, .. }`, which runs the sway pass on its first frame only.
  Its frame 2 keeps the first frame's lean, so the check fails, naming `frame 2 (t = 1.5 s)` and its hash against the
  base's; the test passes when that line is among the problems.

On a GPU other than the one that drew the fixture, or with none, both tests fail `INCONCLUSIVE`, never pass.

## The merge base's hashes

Drawn at the base `dfaa950f2a` by this test on a Mac17,10 (Apple M5 Max), adapter `Apple M5 Max` through Metal:
frame 1 `e75b6bf759cc85eb`, frame 2 `66025894f270f124`, differing in 2,430 of 19,200 pixels.

## How it runs

Target `acceptance_2657_redraft_ac6_a_sway_pixels`. The implementer adds it to `crates/deep-scene3d-render/Cargo.toml`:

```toml
[[test]]
name = "acceptance_2657_redraft_ac6_a_sway_pixels"
path = "../../tests/acceptance/2657-redraft-ac6-a/sway_pixels.rs"
```

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH scripts/lease cargo test --locked -p deep-scene3d-render --test acceptance_2657_redraft_ac6_a_sway_pixels --no-run
node scripts/throttle.mjs test --wait 120 -- <the built binary> --test-threads=1
```

## Surfaces these tests read

All at the base: `Renderer::new`, `Planted::sway_first_frame_only`, `Planted: Default`, `draw_offscreen`,
`deep_canvas_scene3d::scene::evaluate`, `Solid::sway`, `Gpu::open(Backend::Gpu)`, `Device::adapter`, `Device::name`,
`Device::take_raised`.

## Base run

`BASE-RUN.txt`.
