# deep-snapshot-bytes

## What it is for

Rapier's own snapshot tests (#4379), ported unchanged into `deep-physics-rapier`'s `tests/`, call `bincode::serialize` and `bincode::deserialize` and hold a golden in bincode 1's fixed-width little-endian layout. This crate writes and reads that layout through serde, and `deep-physics-rapier` takes it as a dev-dependency named `bincode`, so the unmaintained registry crate leaves the lockfile while those tests keep their bytes.

## Where new code goes

- The writer goes in `src/write.rs` and the reader in `src/read.rs`.
- Checkpoints never use it: they are `deep-physics-rapier`'s `src/frame.rs`.

## What it may import

Test support. `serde` only. Only dev-dependencies take it.

## Deviations

- It reads only what a type names: `deserialize_any` and `deserialize_ignored_any` are errors, as bincode 1's are.
