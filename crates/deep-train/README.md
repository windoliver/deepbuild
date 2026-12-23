# deep-train

## What it is for

The train job's WebAssembly (#4285, #5923): `deep-logic`'s train calls, handed `deep-play`'s worlds, so each copy of a piece whose logic fires into or reads a `physics.world@1` steps that world on the pinned backend beside its logic, as the replica's play does. `node scripts/train-wasm.mjs` builds it for wasm32 into `packages/jobs/train/tool`, and the module exports `deep_train_alloc`, `deep_train_call` and `deep_train_free`. The build also writes `built.json`, the digest of every file of ours it linked, which `node scripts/train-tool.mjs` compares with the checkout (#6276).

## Where new code goes

- The calls' entry and the worlds they're handed: `src/lib.rs`; the wasm32 exports: `src/wasm.rs`.
- The calls themselves stay in `deep-logic` (`train.rs`), the worlds beside a play in `deep-play` (`beside.rs`).

## What it may import

`deep-logic`, `deep-play` with its `logic` feature only, and `serde_json`, each through its crate root. `deep-logic` can't link `deep-play`, which links it, so this crate joins them.

## Deviations

None.
