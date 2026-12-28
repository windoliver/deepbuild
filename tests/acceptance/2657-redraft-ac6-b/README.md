# Blind redraft b of #2657's criterion 6, its Metal part

Criterion 6 (`#2657.92acfd65`): "Two frames of a swaying tree whose parameters hold submit no command buffer for sway.
Two frames at times where the tree visibly moves differ by pixel and equal the merge base's by hash. A planted renderer
that never runs the pass after the first frame fails, naming the frame".

This folder holds its Metal part only: the two frames where the tree visibly moves, their hashes against the merge
base's, and the planted renderer. The noop part (frames whose sway parameters hold submit no command buffer) is not
drafted here. Written blind from the issue, the design and the base commit `dfaa950f2a` (on main); no implementation
was seen, and `tests/acceptance/2657/` and the other `2657-redraft-*` folders were not read.

## What was read

- Issue #2657 with its comments: its sixth finding (the sway pass's own command buffer every frame, `sway.rs`), its
  scope line ("A frame whose swaying parts' parameters hold records no sway pass and submits nothing of its own") and
  "No pixel, pass list or public count changes".
- The design: `docs/canvas-primitives.md`, Modifier (`sway {amount, weight, wind: {direction, speed, gust: {scale,
  strength}}, hz, seed}`, the GPU sway's semantics and cost) and The cost model. `node scripts/design-section.mjs
  --issue 2657` printed no section: it reads open issues only, and #2657 is closed.
- The base: `crates/deep-scene3d-render/src/sway.rs` (`Sways::move_all`, its `first_frame_only` switch) and
  `sway.wgsl` (lean = (1 − strength) × sin(2π hz t + phase) + strength × gust); `planted.rs`
  (`Planted::sway_first_frame_only`); `lib.rs`'s three `move_all` call sites and its public entries; `module.rs`'s
  `draw_offscreen`; `crates/deep-canvas-scene3d/src/stack.rs` (how `mod.sway@1` reads its params and derives its
  phase from its seed) and `scene.rs` (`Swaying`, `evaluate`); `crates/deep-scene3d-render/tests/contact_self_shadow_5256.rs`
  and `tests/acceptance/3024/` for form.

## How each test reads the criterion

The scene: a 3 m lathed tree (`lathe@1`, 8 segments, the shape of the crate's own sway test) wearing a green material,
lit by an unshadowed sun, under a still camera 7 m in front of it, 160 × 120 px. Its `mod.sway@1` has amount 0.5 m,
hz 0.4, the wind toward +x (across the view) and gust strength 0, so it leans by the slow sway alone. Its seed 7 gives a
phase of 1.2957 rad, so its lean is +0.962 at t = 0 and −0.962 at t = 1.25 s: the tree's top swings about 0.96 m
across the view between the two. Nothing else in the scene moves.

One renderer draws frame 1 at t = 0 and frame 2 at t = 1.25 s with `draw_offscreen` on the machine's GPU (BGRA8).
Each frame is hashed with FNV-1a 64.

- `ac6_on_metal_two_frames_where_a_swaying_tree_visibly_moves_differ_by_pixel_and_equal_the_merge_base_by_hash`:
  each frame's hash equals the merge base's (`base-hashes.json`), frame 2 differs from frame 1 in at least 200 pixels,
  and the device raised nothing. Any miss is listed, naming the frame.
- `ac6_on_metal_a_renderer_that_never_runs_the_sway_pass_after_the_first_frame_fails_naming_frame_2`: the same two
  frames drawn by the base's planted renderer `Planted { sway_first_frame_only: true, .. }`, which once the sway pass
  has run never records or submits it again. It must fail the first test's checks with a problem naming frame 2
  (`frame 2 (t = 1.25 s) …`).

On a GPU other than the one the base's hashes were drawn on, or with no GPU, both tests fail with a message that starts
`INCONCLUSIVE:`, never pass.

## The merge base's hashes

`base-hashes.json` was drawn at `dfaa950f2a` on a Mac17,10 (Apple M5 Max, Metal 4), wgpu adapter `Apple M5 Max`:
frame 1 `9a1a7f8f7b7da7ca`, frame 2 `7012ac57724f6176`, differing in 2,706 of 19,200 pixels. Two runs drew the
same hashes. At the base both tests pass: the frames equal the base's and differ by pixel, and the planted renderer
draws frame 2 as frame 1 (`9a1a7f8f7b7da7ca`, 0 pixels changed), failing on frame 2's hash and on its unchanged
pixels. BASE-RUN.txt has both tests' output at the base.

## Run them

The test file is a Rust integration test of `deep-scene3d-render`, target `acceptance_2657_redraft_ac6_b_sway_frames`.
The implementer adds this entry to `crates/deep-scene3d-render/Cargo.toml`:

```toml
[[test]]
name = "acceptance_2657_redraft_ac6_b_sway_frames"
path = "../../tests/acceptance/2657-redraft-ac6-b/sway_frames.rs"
```

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease \
  cargo test --locked -p deep-scene3d-render --test acceptance_2657_redraft_ac6_b_sway_frames --no-run
node scripts/throttle.mjs test --wait 120 -- <the built binary> --nocapture
```

No test reads a timing and nothing needs `--test-threads=1`, so there is no `lane.json`.
