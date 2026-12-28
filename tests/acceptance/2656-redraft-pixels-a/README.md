# #2656 criterion 3, the pixels of ten frames: blind redraft a

Written from the issue and the base commit `7ad09163a6`, by a job that saw no implementation, no earlier draft and no
dispute. It covers one part of the criterion: ten frames of each pass hash as they do on the merge base, the document
operators' among them. The pass let go and made again, and the chain that binds last frame's target after a resize,
are covered elsewhere.

## Criterion to test

| ID | File | Test |
| --- | --- | --- |
| `#2656.e2217a13` | `pixels.rs` | `ac3_e2217a13_ten_frames_of_each_pass_draw_what_its_steps_declare_and_hash_as_on_the_merge_base` |
| its twins | `pixels.rs` | `ac3_e2217a13_planted_chains_that_keep_a_pass_at_its_first_frames_values_or_skip_it_fail_naming_the_pass` |

`base_pixels.rs` is the example that recorded `base-pixels.json` at the base. Run it only there. `chains.rs` holds the
fixtures, `drive.rs` draws them and judges them.

## Run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- cargo run --locked -p deep-effects-render --example acceptance_2656_redraft_pixels_a_base_pixels
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-effects-render --test acceptance_2656_redraft_pixels_a_pixels -- --nocapture
```

Runs and their output: `BASE-RUN.txt`.

## What was read

The issue, #5689's text as the brief gives it, AGENTS.md, and at the base, for surfaces: `deep-effects-render`'s
`frame.rs`, `handoff.rs`, `docops.rs` and its two parts, `strokes.rs`, `closed.rs`, `mips.rs`, `scene.rs`,
`particles.rs`, `reference.rs`, `compile.rs`; `deep-canvas-effects`' graph reader, canonical form and particles;
`tests/acceptance/3799/` for the base-pixels convention and `483`, `1993` for how operators are written.

## The chains

Each is a document staged as a host stages it (`scene::staged`, `Effects::stage`) and drawn through `Post::jobs` at
128 × 96 on Metal, in a chain of its own held for ten frames. The frame's linear color is one flat color, written again
before each frame.

- strokes: 3 to 6 dabs, their number, places, sizes and colors moving
- sparks: two items of the shipped graph, dots and half-resolution puffs
- closed-form kernel: two items, a thrown dot and a ribbon, which dispatches once a segment end
- document compute operators: two items of one graph, so one pipeline serves both, told apart by their seeds
- document stepped operator: a texture cleared and stored into each step, and a carried sum, two steps a frame
- document iterated operator: four runs over two targets, each with its own index
- document half-size operator: a pass at half size and the pass that returns it to the frame's size
- every pass together

## Readings the issue does not settle

- "Those passes" are the ones the issue lists. The fill of a compute texture output is drawn by the stepped operator:
  its steps reach WGSL at the base, where a plain operator's `store@1` does not (#5689). The plain operators write
  through `write@1` only, so #5689 changes none of these frames.
- What a pass reads changes on every frame but one, which repeats the frame before it. A slot that is not written draws
  other pixels, and the repeated frame must draw the same. The stepped operator has no step due on that frame.
- What each pass declares is checked beside the hash, so the recorded frames can't be empty ones. A document operator's
  chain draws, at every pixel, the sum its steps spell out, worked out in the test in 64ths, which a half float holds
  exactly. Strokes lie at each dab's centre and nowhere outside the dabs. The oldest falling spark and the thrown dot
  are drawn where their motion puts them at t.
- The hashes hold on the GPU that drew them. `base-pixels.json` names it, and another GPU reads `INCONCLUSIVE` and
  fails.

## Twins

Each is a `Post` in `drive.rs` that wraps the shipped chain.

- `KeepsItsFirstValues`: the chain draws every frame from its first frame's values.
- `Skips`: the chain leaves out one named job, once for each job of each chain.

For every chain each twin must fail the hashes with the pass named, and fail what the pass declares (the last chain
declares nothing of its own).
