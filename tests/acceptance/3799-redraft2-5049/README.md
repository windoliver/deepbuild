# #3799 criterion 3, blind redraft 2 (for #5049)

## Criterion

> For every fx@1 operator, the CPU reference at its defaults and at 16 seeded param sets inside the declared ranges (each `bounds` with width and height in [1/64, 1]), over a seeded 16 × 16 premultiplied image (alpha in [0, 1], each color at most its alpha), gives the base commit's pixels bit for bit wherever the base's pixel is finite.

The base commit is `d80cb44772e1921670629031d2a2628f66139e7d`.

## What was read

Issue #3799's title and body only. Its linked design sections through `node scripts/design-section.mjs <doc>#<anchor>` (the `--issue 3799` form prints BLOCKED, since the issue is closed). At the base, for surfaces only: `crates/deep-canvas-effects/src/fx.rs`, `interp.rs`, `interp/inputs.rs`, `interp/image.rs`, `check.rs` (`read_and_check`), `crates/deep-canvas/src/steps.rs` (`spline_points`), `packs/fx-1.0.0/pack.json`, `crates/deep-effects-render/Cargo.toml`, `docs/parallel-proof.md` on a suite's own `lane.json`, AGENTS.md and GLOSSARY.md.

## Files

- `fixture.rs`: the seeded 16 × 16 premultiplied image, the CPU reference run (`fx::baked`, `read_and_check`, `interp::inputs`, `interp::pass` with the image as `src`, `t` 0), the finite mask and the bit hash.
- `base_pixels.rs`: the generator, run once at the base. It draws each operator's 16 param sets and writes `base_pixels.json`.
- `base_pixels.json`: per operator, 17 sets (its defaults first, then the 16 seeded ones), each with its params, its frame seed, the base's finite mask (one bit a pixel, a pixel finite when all four channels are) and an FNV-1a hash of the index and f64 bits of every finite pixel.
- `pixels.rs`: the test. It reruns every recorded set on the head and compares the hash over the base's finite pixels.

## Draws

- Image: alpha 0 for 1 pixel in 8, 1 for 1 in 8, otherwise uniform in [0, 1); each color uniform in [0, alpha]; all values f32-exact.
- Each param uniform in its declared range, f32-exact for f32 lanes and whole for u32 lanes. `bounds` is `[x, y, width, height]` with width and height in [1/64, 1] and x, y in [-1, 1].
- A spline's points (`fx.curves@1`): 2 to 16 points, x strictly rising.
- `fx.slice_shift@1`'s `count`, `height` and `shift` are least-to-most pairs, drawn in that order.
- Each seeded set has its own frame seed; the defaults set uses frame seed 7.

## How to run

```
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- cargo run --locked -q -p deep-effects-render --example acceptance_3799_redraft2_base_pixels
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-effects-render --test acceptance_3799_redraft2_pixels -- --nocapture
```

Run the generator only at the base; the test reads the file it wrote. The test prints `PROOF #3799.302154ad` lines: one per operator and a total.

Runs and their output: `BASE-FAILURE.txt`.
