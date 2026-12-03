# deep-evidence

## What it is for

The evidence store's SHA-256 with a serializable continuation (#4482): the eight state words, the byte count and the up to 63 bytes past the last whole block that `packages/evidence/src/digest.ts`'s `DigestState` holds, compressed by `sha2::block_api::compress256`, which uses the CPU's SHA instructions where it has them. `packages/evidence/src/continuation.ts` starts the `deep-evidence` binary once and sends it a state and the bytes to add on stdin; it answers the new state and the digest on one line on stdout. The Rust hub calls `Sha256` in process.

## Where new code goes

- The hash and its continuation go in `src/lib.rs`; the request frames and the answer lines in `src/main.rs`.
- Tests: the unit tests in `src/lib.rs`; `tests/acceptance/4482/` checks the bridge against the `digest.ts` it replaced.
- The secret scrubber (#4597) goes in this crate too, beside the hash.

## What it may import

Core layer: the evidence store's native half. std and `sha2`. It never imports another workspace crate, the hub, the CLI or the app.

## Deviations

None.
