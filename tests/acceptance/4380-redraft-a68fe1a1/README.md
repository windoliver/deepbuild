# #4380 AC4 blind redraft (`#4380.a68fe1a1`)

A blind redraft of the fourth acceptance criterion of #4380, written from the issue body, the design and the base commit `6db2698b7` only.

## What was read

- The body of #4380 (`gh issue view 4380 --json body`), no comments, PRs or other issues.
- The design: `node scripts/design-section.mjs --issue 4380` answered that #4380 is not among the open issues it reads, so the issue's linked section was read by anchor: `docs/technical-design.md#the-media-module`.
- At the base: `crates/deep-canvas-media/src/reverb.rs`, `crates/deep-canvas-media/src/module.rs` (its carried-state stepper and the planted `restore_without_tail`), `crates/deep-canvas-media/Cargo.toml`, `mix::BLOCK`, `deep_canvas::ops::pow`'s signature, and `tests/acceptance/499/mix/seek.test.ts` and `helpers.ts` (AC2's seek into a reverb and its planted restore without the tail; AC6's 10-minute reverb, its `VERB` processor and the 48 kHz transport).
- For the suite's shape: `AGENTS.md`, `tests/acceptance/307/helpers.ts` and `tests/acceptance/544/wat/Cargo.toml` (a tool outside the workspace), a few `lane.json` files, `scripts/throttle.mjs`'s header, and `tests/acceptance/262-redraft-1830/budgets.test.ts` (recording the load).
- The first draft's harness (`tests/acceptance/4380/`) is absent at the base, so this folder writes its own tool. `tests/acceptance/965-redraft-5d7d9dbf/` is absent too; this README follows the shape asked for.

## The criterion, word for word

> `#499`'s 10-minute reverb benchmark runs >= 4x faster p50 via SIMD, and reverb checkpoint serialize/deserialize is >= 5x smaller and >= 20x faster with bit-exact `f32` roundtrip (zero JSON number arrays); a planted restore that zeros delay lines still fails `#499`

## How it runs

`helpers.ts` writes a manifest outside the workspace to `target/acceptance/4380-redraft-a68fe1a1/` (two binaries from `tool/`, path dependencies on `deep-canvas-media` and `deep-canvas`, the repo's `Cargo.lock` copied once) and builds each binary with `node scripts/throttle.mjs build -- cargo build --release`. A binary that doesn't build throws `BLOCKED`.

- `tool/base_reverb.rs` is the base's `reverb.rs`, its comments removed: the scalar reverb and JSON checkpoint every ratio is measured against.
- `tool/common.rs` plays #499's `VERB` processor (decay 3 s, size 0.8, damping 0.3, mix 0.5) at 48 kHz stereo in 128-frame blocks over a 7 s looping noise bed at 0.25, as #499's AC6 does, timing only the `process` calls.
- `reverb-play` needs only the base's API (`Reverb::new`, `process`, `state`, `State::to_json`, `State::from_json`).
- `reverb-packed` needs the packed checkpoint: `State::to_bytes(&self) -> Vec<u8>` and `State::from_bytes(&[u8]) -> Option<State>`, plus the base's `State::without_tail`. At the base it doesn't build, so its tests are `BLOCKED`.

The checkpoint is taken at 9 minutes, #499's AC6 seek point, while the reverb rings, and the last minute is played on from it.

## What each test asserts

`speed.test.ts` (timed; each timing message carries the one-minute load at its start and end):

- **AC4 #4380.a68fe1a1 #499's 10-minute reverb … plays at least 4x faster p50 than the base's scalar reverb**: five interleaved runs of each after a 30 s warm-up; p50 of the base's time over p50 of the reverb's is at least 4.
- **AC4 #4380.a68fe1a1 the 10-minute reverb gives the same output bit for bit on two runs, every sample finite and within 1e-4 of the base's scalar reverb**: two separate processes hash the same 10 minutes the same; no sample is NaN or infinite; the largest difference from the scalar reverb's output is at most 1e-4 (−80 dBFS). The issue names no tolerance for "close"; 1e-4 is this draft's.
- **AC4 #4380.a68fe1a1 the reverb's packed checkpoint at 9 minutes … is at least 5x smaller than the base's JSON checkpoint**: `serde_json::to_vec(base State::to_json())` bytes over `State::to_bytes()` bytes is at least 5.
- **AC4 #4380.a68fe1a1 saving and restoring the reverb's packed checkpoint are each at least 20x faster p50 than the base's JSON checkpoint**: 21 interleaved repetitions; save is `to_bytes` against the base's `to_json` plus `serde_json::to_vec`; restore is `from_bytes` against `serde_json::from_slice` plus the base's `from_json`; each p50 ratio is at least 20.

`checkpoint.test.ts`:

- **AC4 #4380.a68fe1a1 a reverb restored from its packed checkpoint at 9 minutes plays the last minute bit for bit …**: `from_bytes` restores; the reverb still sounds after the checkpoint; the restored state packs to the same bytes; every one of the last minute's samples has the same `f32` bits as playing straight through.
- **AC4 #4380.a68fe1a1 the reverb's JSON checkpoint at 9 minutes holds no array of numbers and restores …**: no array anywhere in `State::to_json()`'s value holds a number, and `from_json` of it plays on bit for bit, so an empty JSON can't pass.
- **AC4 #4380.a68fe1a1 planted: a restore whose delay lines are zeroed (State::without_tail) fails …**: the packed checkpoint restored and then zeroed by `State::without_tail` differs from playing straight through, and the first sample that differs is the first after the checkpoint (540 s, sample 0), which the message names.
