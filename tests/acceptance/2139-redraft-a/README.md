# #2139 blind redraft a: a seek in a mix with no processors

Criterion, verbatim:

> **A seek in a mix with no processors renders only the block it lands on.** Given a mix of one strip and a master bus with no processor, when a player seeks to 10 minutes, then it renders one block, and the samples equal playing from 0 by hash. Today it renders 225,001 blocks.

Written blind at base `c6973c2d0`. Read: AGENTS.md, the issue body, `node scripts/design-section.mjs --issue 2139`, and the base's `crates/deep-canvas-media/src/mix.rs`, `mix/player.rs`, `emitter.rs` and `dynamics.rs` (limiter latency). Not read: issue comments, other branches, PRs or worktrees, history after the base, or any other `tests/acceptance/2139*`.

`seek.rs` builds a mix at 48 kHz of one looped 997 Hz strip on a master bus with no processor. The strip carries an emitter at a fixed place, whose `place` the player reads twice per block it renders the strip in, so the reads after `Player::new` (which itself renders to the master's lead) and around `Player::seek(28_800_000)` halved are the blocks the seek renders. The strip is disabled for its first 10 minutes, so the end limiter's lookahead (240 samples, more than a block) holds silence either way and one block can sound like a play from 0.

- `a_seek_to_ten_minutes_in_a_mix_without_processors_renders_only_the_block_it_lands_on`: the seek renders 1 block. At the base it renders 225,002 (blocks 0 through 225,001, the graph running 240 samples ahead), the issue's 225,001 plus the lead's block.
- `a_seek_to_ten_minutes_sounds_the_same_as_playing_from_zero`: the second heard after the seek has the SHA-256 of the second heard after 10 minutes played from 0, and is not silent.

Runs as the `acceptance_2139_redraft_a_seek` target of deep-canvas-media:

```
cargo test -p deep-canvas-media --test acceptance_2139_redraft_a_seek
```
