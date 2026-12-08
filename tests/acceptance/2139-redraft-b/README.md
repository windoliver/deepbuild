# Issue #2139, blind redraft b: a seek in a mix with no processors

Criterion, verbatim:

> **A seek in a mix with no processors renders only the block it lands on.** Given a mix of one strip and a master bus with no processor, when a player seeks to 10 minutes, then it renders one block, and the samples equal playing from 0 by hash. Today it renders 225,001 blocks.

Read: AGENTS.md, the issue's body, `node scripts/design-section.mjs --issue 2139` (Carried state; Compile, validate and cache), and the base code of `deep-canvas-media`'s `mix` module (`mix.rs`, `mix/player.rs`) at c6973c2d0. Not read: issue comments, other branches, PRs or sessions, history after the base, or any other `tests/acceptance/2139*` folder.

The test, `seek.rs`, builds a mix of one strip (one second of stereo noise, looped for 11 minutes) on a master bus with no processor, through `Mix`, `Strip`, `Bus` and `Player`. The strip has an emitter whose `place` counts its calls; a rendered block in which the strip sounds reads `place` twice, so the calls made during `seek` alone, halved, are the blocks the seek rendered (the blocks `Player::new` renders are counted before it and left out).

- `a_seek_to_ten_minutes_in_a_mix_with_no_processors_renders_one_block`: seeking to 28,800,000 samples renders 1 block. On the base it renders 225,001.
- `a_seek_to_ten_minutes_plays_the_samples_playing_from_zero_plays_by_hash`: the second after the seek has the SHA-256 of the same second played from 0.

Runs as the `acceptance_2139_redraft_b_seek` test target of `crates/deep-canvas-media`:

```
node scripts/throttle.mjs test --wait 60 -- cargo test -p deep-canvas-media --test acceptance_2139_redraft_b_seek
```
