# #2656 criterion 3, its ten frames: blind redraft b

## Criterion

`#2656.e2217a13`: "On Metal, ten frames of each of those passes hash the same on the merge base and on the change …". Only that part is here. The pass let go and made again, and the planted stale bind after a resize, are covered elsewhere.

The base commit is `7ad09163a64d90e3558b127e459dc37e302cd9a1`, this worktree's head.

## What was read

Issue #2656's body, the brief's base facts (#5689 among them), `docs/canvas-primitives.md#effect`, AGENTS.md. At the base, for surfaces: `crates/deep-effects-render/src` (`frame.rs`, `handoff.rs`, `strokes.rs`, `closed.rs`, `docops.rs` and its `methods.rs` and `stepping.rs`, `mips.rs`, `compile.rs`, `reference.rs`), `crates/deep-canvas-effects/src` (`graph`, `check`, `particles`), `frame/tests.rs`, `held_memory.rs`, and the operator fixtures of `tests/acceptance/{252,483,1993}`.

## Files

- `fixture.rs`: the ten moments, each pass's words at a moment, the document's operators, what their steps add, and the chain that draws them.
- `base_pixels.rs`: the generator, run once at the base. It writes `base_pixels.json`: the GPU's name and an FNV-1a hash of each frame's rgba16float bytes.
- `pixels.rs`: the tests.

## Tests

| Test | What it shows |
|---|---|
| `ten_frames_of_each_pass_hash_as_they_do_on_the_merge_base` | Each pass alone, then every pass in one chain: ten frames, each hash the base's |
| `each_pass_puts_what_its_settings_and_steps_declare_into_every_one_of_its_ten_frames` | Each dab lies at its own centre, each particles item adds light, and each operator adds at every pixel what its steps say, computed on the CPU |
| `a_planted_chain_that_draws_a_pass_from_last_frames_words_or_skips_the_clears_fails_naming_the_pass` | The twins |

The first two pass at the base by design: the base is its own reference.

## The passes

- `effects.strokes`: three to six dabs; their count, places, angles and colors change between frames.
- `effects.particles`: `embers`, whose count passes one dispatch's 65,536 from frame 5 on, so it takes a second dispatch and a larger instance buffer; and `puffs`, drawn at half resolution and filtered up.
- `particles closed form`: `shower`, one uniform block a frame, with a bounce; and `trails`, a ribbon of four segments, so five blocks a frame.
- `op.tally`: a compute operator that writes storage (`write@1`, `atomic_add@1`) and declares a texture output it never stores into. The public `marker` hook fills that texture, and an iterate's targets, before their clears, so the frame shows whether each clear ran.
- `op.flood`: a pass whose `iterate@1` runs its body three times, each run with its own index.
- `op.march`: a stepped compute operator with a carried sum and a texture cleared and stored into (`store@1`) every step. One frame runs three steps, one starts with three, two run none.
- `op.soft`: a pass drawn at half resolution and returned to full size.

## Readings the issue doesn't settle

- "Those passes" are the five the scope lists: strokes, sparks, the closed-form kernel, a document's operators (each way one binds: compute, iterate, pass, reduced pass, stepped) and a compute output's clear.
- Ten frames: the camera turns, the time, the levels and the dabs change, and frames 3 and 7 hold everything from the frame before.
- "Hash the same" is on one GPU. On another GPU than the base's the test fails as INCONCLUSIVE; off macOS it is ignored as INCONCLUSIVE (platform).
- No plain compute operator here uses `store@1`, so #5689's fix changes no frame.

## Twins

- For each of the seven passes, a chain that draws that pass from the last frame's words. It must fail in that pass's own frames and in the chain of every pass, and nowhere else.
- A chain that skips the clears of what a frame hands out (the public `no_clear` hook): a texture output's and an iterate's targets'. It must fail in `op.tally`'s and `op.flood`'s frames and in the chain of every pass, and nowhere else, and the steps' check must name both in all ten frames.

## How to run

```
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-effects-render --test acceptance_2656_redraft_pixels_b_pixels -- --nocapture
```

The generator runs only at the base: `cargo run --locked -p deep-effects-render --example acceptance_2656_redraft_pixels_b_base_pixels`. The base's runs are in `BASE-RUN.txt`.
