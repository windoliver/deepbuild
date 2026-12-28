# deep-policy

## What it is for

A policy a train job leaves (#4285): `policy@1`, a data asset by hash, and its step in pinned math. A policy reads every name its training interface shows, keys what it sees by FNV-1a over those values' bits, and scores each listed row by the table its learner filled. It picks a row by Gumbel-max over its scores scaled to the state's spread (2 × (score − best) ÷ (best − worst), so the best of two rows wins about 88% of the time): each listed row's noise is −ln(−ln u) through the pinned `libm`, u drawn by hash(the run's seed, the step, the row, and a chain of every noise the steps before computed), so one recorded track gives the same rows on arm64, x86_64 and wasm32, and a step whose math drifts in one bit draws differently from then on. The learner beside it is tabular Q-learning, its updates in plain `f64` arithmetic applied in episode order, so one seed gives one policy on any number of cores.

It also holds the train job's seed domain: `train_seed(seed, episode)` hashes under `deep.train@1`, which no playtest's run seed shares.

The binary answers `act` calls as JSON lines on stdin: a policy, its interface, a run's seed and the run's values at each step give the row it takes at each step. `cargo rustc -p deep-policy --lib --crate-type cdylib --target wasm32-unknown-unknown` builds the same call as a module with no imports: `deep_policy_alloc`, `deep_policy_call` and `deep_policy_free`.

## Where new code goes

- The policy's format, its step and its learner: `src/lib.rs`.
- The wasm32 entry: `src/wasm.rs`; the binary: `src/main.rs`.
- Stepping copies of a piece to train one, and the replica's bot that plays one, stay in `deep-logic` (`train.rs`, `trained.rs`).

## What it may import

Core layer: `libm` (the pinned math), `serde_json` and `sha2` only. It never imports another workspace crate, so it builds for wasm32 and for x86_64 on its own.

## Deviations

- The feature `exports` (on by default) holds the wasm32 entry; `deep-logic` links the crate without it, so no module that links `deep-logic` exports the policy's call.
- The feature `plant-platform-math` is the planted twin: the policy step's `ln` from the platform's own library, which differs from the pinned `libm` in the last bits on some inputs.
