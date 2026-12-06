# Blind redraft of #4380's fourth criterion (`#4380.11d282b6`): the reverb's speed and its packed checkpoint

Written by a blind job that saw only issue #4380's body, the design it links (`docs/technical-design.md#the-media-module`;
`node scripts/design-section.mjs --issue 4380` answers that #4380 is not among the issues it reads) and the base commit
`6db2698b7`. No comment, PR, other issue or later commit was read.

## The criterion, word for word

> `#499`'s 10-minute reverb benchmark runs >= 1.5x faster p50 via SIMD, and reverb checkpoint serialize/deserialize is >= 5x smaller and >= 20x faster with bit-exact `f32` roundtrip (zero JSON number arrays); a planted restore that zeros delay lines still fails `#499`

## What was read at the base

- `AGENTS.md`; the issue's Scope ("Vectorize FDN reverb (`reverb.rs` ...)", "Replace JSON float-array serialization in
  `Reverb::State` / media checkpoints with packed little-endian binary `f32` buffers") and its Proof line.
- `crates/deep-canvas-media/src/reverb.rs`: the scalar reverb, `Spec`, `Reverb::{new, process}`, `pub state`,
  `State::{to_json, from_json, without_tail}`. `tool/base_reverb.rs` is that file with its comments removed; every
  ratio is measured against it.
- `crates/deep-canvas-media/src/mix.rs` (`BLOCK` = 128) and `module.rs` (the kit's carried state holds the reverb state
  as JSON).
- `tests/acceptance/499/mix/` (README, `seek.test.ts`, `helpers.ts`): #499's ten-minute reverb is AC6's (`verb`:
  decay 3 s, size 0.8, damping 0.3, mix 0.5, at 48 kHz stereo over a looping 7 s noise bed of amplitude 0.25; the tool
  makes its bed with its own seeded generator), and its planted restore of a checkpoint without its tail is AC2's `reverb_restores_without_tail`.
- Suite shapes: `tests/acceptance/544/` (a tool outside the workspace), `262-redraft-1830/budgets.test.ts` (load per
  reading), `3569/helpers.ts` (builds through `scripts/throttle.mjs build`).

## The API these tests need beyond the base

- `deep_canvas_media::reverb::State::to_bytes(&self) -> Vec<u8>`: the packed little-endian `f32` checkpoint.
- `deep_canvas_media::reverb::State::from_bytes(&[u8]) -> Option<State>`: the state `to_bytes` wrote.

The tests also use what the base has: `Spec {decay, size, damping, mix}`, `Reverb::new(spec, rate)`,
`Reverb::process(&mut [f32])`, `pub state` and `State::without_tail()`. Without `to_bytes`/`from_bytes` the
`checkpoint` binary doesn't build and both checkpoint tests are BLOCKED.

## How it runs

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH node node_modules/vitest/vitest.mjs run --root tests/acceptance/4380-redraft-11d282b6 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4380-redraft-11d282b6/tsconfig.json
```

`helpers.ts` writes a manifest to `target/acceptance/4380-redraft-11d282b6/Cargo.toml` (outside the workspace: an empty
`[workspace]` table, path dependencies on `deep-canvas-media` and `deep-canvas`, the repo's `Cargo.lock` copied once)
whose two binaries are `tool/speed.rs` and `tool/checkpoint.rs`, and builds the one a test needs with
`node scripts/throttle.mjs build -- cargo build --release --bin <name>`, target dir beside the manifest. A binary that
doesn't build throws `BLOCKED`, naming cargo's errors. Each timed test takes one reading (no retries), interleaves its
arms, and puts the one-minute load at its start and end in its message. `lane.json` runs the folder alone.

## What each test asserts

- `speed.test.ts`: one process renders #499's ten minutes of reverb in 128-frame blocks, first the crate's reverb and the
  base copy in lockstep (the crate's output must be the base's within float reordering: rms difference at most 1e-3 of
  the base's rms, which is not silent), then five interleaved runs each of the base copy, the crate's reverb and the base
  copy again. The crate's p50 must be at least 1.5x faster than the base copy's. Planted twin: the base copy timed
  against itself must read under 1.5x, so an unchanged scalar reverb fails.
- `checkpoint.test.ts`, first test: after 5 s of noise fills the delay lines, the crate's `to_bytes` is not JSON and is at
  least 5x smaller than the base copy's compact `to_json` bytes for the same reverb; `from_bytes` reads it back, the
  restored state writes the same bytes, and a reverb given it continues for 2 s bit for bit as the reverb it came from.
  Planted twins: the base's JSON is recognised as JSON; a restore of `without_tail()` (delay lines zeroed) differs from
  the first sample after the restore.
- `checkpoint.test.ts`, second test: over 51 interleaved reps, `to_bytes` and `from_bytes` are each at least 20x faster
  p50 than the base copy's `to_json` + `serde_json::to_vec` and `serde_json::from_slice` + `from_json`.
- `restore.test.ts`: runs #499's own AC2 (`tests/acceptance/499/mix/seek.test.ts`, `-t '^AC2 '`) in a child Vitest and
  requires it to pass: seeking into the reverb equals playing bit for bit, and its planted
  `reverb_restores_without_tail` (delay lines zeroed) differs from the first sample after the seek, naming `verb`. It
  passes at the base too: the criterion asks that this still holds.

"Via SIMD" is not read off the binary: the speed test judges the speed and the output, not the instructions used.
