# Blind redraft c for #2139: a seek in a mix with no processors, under the 2-block ruling

Written blind from issue #2139's body, its design sections (`node scripts/design-section.mjs --issue 2139`:
Carried state; Compile, validate and cache) and base commit `c6973c2d0`, by a job that never saw an
implementation. It covers one criterion. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to another blind redraft (design: Dogfooding).

## The criterion

> **A seek in a mix with no processors renders only the block it lands on.** Given a mix of one strip and a master bus with no processor, when a player seeks to 10 minutes, then it renders one block, and the samples equal playing from 0 by hash. Today it renders 225,001 blocks.

## The ruling

Part of the issue, a ruling on this criterion made under the owner's delegation: a seek that gives the same samples
as a play from 0 and renders 2 blocks is accepted, because the master's end limiter looks 240 samples ahead and a
block is 128 samples, so 1 block cannot be exact. Exact samples win over the block count.

## What was read, and what was not

Read: AGENTS.md; the issue's body; the two design sections; at the base, `crates/deep-canvas-media/src/mix.rs`,
`mix/player.rs`, `dynamics.rs` (the limiter's spec, latency and state), `emitter.rs` (`Distance`, `Cone`),
`held.rs` (`Samples`), `analysis/loudness.rs` (`Power`), `lib.rs`, the crate's `Cargo.toml`, the workspace
`Cargo.toml`'s dev profiles, and `tests/acceptance/4868` for the shape of a Rust suite and its `lane.json`.

Not read: the issue's comments, any PR, other branches or worktrees, other sessions, history after the base, and
any `tests/acceptance/2139*` folder.

## The tests (`seek.rs`)

Both build the same mix through the crate's public API: one strip on the master, a 48 kHz second of two tones
looped for 11 minutes, and a master bus with no processor. The strip carries an emitter (no air) whose `place`
counts its reads: the player reads an emitter's place at the start and the end of each block it renders while the
strip sounds, so half the reads is the blocks rendered. That emitter is the only public hook on rendering at the
base; it leaves the mix with one strip and no processor.

- `a_seek_to_ten_minutes_in_a_mix_with_no_processors_renders_at_most_the_two_blocks_the_end_limiters_lookahead_spans`:
  `Player::new` renders on construction (it seeks the graph to its lead), so the count is zeroed after it and read
  right after `seek(10 × 60 × 48,000)`, before any `read`. It asserts 1 or 2 blocks (the issue's 1, the ruling's 2).
  At the base the seek restores the master's checkpoint at 0 and renders every block from 0 to the target, about
  225,002 blocks, so it fails for the criterion's reason; a program that renders from block 0 fails it too.
- `a_seek_to_ten_minutes_in_a_mix_with_no_processors_hears_the_samples_a_play_from_zero_hears_by_hash`: one player
  seeks to 0 and reads ten minutes, another seeks to 10 minutes; the SHA-256 of the next second each reads (f32
  little-endian, interleaved) must be equal. A program that starts the graph fresh at the target block, with an empty
  end limiter, hears its first 240 samples as silence and fails it.

## Run them

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  cargo test --locked --no-fail-fast -p deep-canvas-media --test acceptance_2139_redraft_c_seek
```

Give the tree its own `CARGO_TARGET_DIR`. The `[[test]]` entry is in `crates/deep-canvas-media/Cargo.toml`
(`acceptance_2139_redraft_c_seek`, `../../tests/acceptance/2139-redraft-c/seek.rs`); it needs no new dependency
(`sha2` is already the crate's). Nothing draws on a GPU and nothing is timed. Not built or run by this job: the
session that started it runs the base read.
