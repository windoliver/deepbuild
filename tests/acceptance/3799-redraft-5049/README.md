# #3799 AC3, blind redraft (3799-redraft-5049)

## Criterion to test

> For every fx@1 operator, the CPU reference at its defaults and at 16 seeded param sets inside the declared ranges (each `bounds` with width and height in [1/64, 1]), over a seeded 16 × 16 premultiplied image (alpha in [0, 1], each color at most its alpha), gives the base commit's pixels bit for bit wherever the base's pixel is finite.

The base commit is `d80cb44772e1921670629031d2a2628f66139e7d`.

## What was read

Issue #3799's title and body; the design section "Pack: fx@1 named operators" (`docs/canvas-primitives.md`); AGENTS.md, GLOSSARY.md and `docs/parallel-proof.md` on a suite's own `lane.json`; at the base, for surfaces only: `crates/deep-canvas-effects/src/fx.rs` (`library`, `baked`), `interp.rs` and `interp/` (`pass`, `inputs`, `Env`, `Image`), `check.rs` (`read_and_check`), `crates/deep-canvas/src/steps.rs` (`spline_points`), `packs/fx-1.0.0/pack.json` and `crates/deep-effects-render/Cargo.toml`.

## Files

- `operator_run.rs`: the seeded 16 × 16 premultiplied image, one operator run on the CPU reference (`fx::baked`, `read_and_check`, `interp::inputs`, `interp::pass`), the finite mask and the hash of the finite pixels' f64 bits.
- `base_pixels.rs`: the generator (example `acceptance_3799_redraft_base_pixels`). For each operator it records 17 sets: its defaults, then 16 drawn from its declared ranges, seeded by the operator's name. Each set holds every param's value, the frame seed, a 256-bit finite mask (hex, one bit a pixel, all four channels finite) and an FNV-1a 64 hash of the finite pixels' f64 bits in pixel order.
- `base_pixels.json`: the fixture, written once by the generator at the base.
- `pixels.rs`: the test (`acceptance_3799_redraft_pixels`). It reruns each recorded set and compares the hash over the base's finite pixels; any set that differs, is refused or fails names its operator.

## How the sets are drawn

- `bounds`: width and height uniform in [1/64, 1], x in [0, 1 − width], y in [0, 1 − height].
- A spline's points (`fx.curves@1`): 2 to 16 points, x strictly rising, as the check requires, x and y in the declared range.
- Every other param: each lane uniform in the declared range; u32 params as integers in it.
- The image: alpha uniform in [0, 1], each color its alpha times a uniform in [0, 1].

## How to run

```
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- cargo run --locked -q -p deep-effects-render --example acceptance_3799_redraft_base_pixels
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-effects-render --test acceptance_3799_redraft_pixels -- --nocapture
```

The generator is run once, at the base; the test reads its fixture. `BASE-FAILURE.txt` holds each run's command and output.
