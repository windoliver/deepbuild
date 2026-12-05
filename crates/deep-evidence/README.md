# deep-evidence

## What it is for

The evidence store's SHA-256 with a serializable continuation (#4482): the eight state words, the byte count and the up to 63 bytes past the last whole block that `packages/evidence/src/digest.ts`'s `DigestState` holds, compressed by `sha2::block_api::compress256`, which uses the CPU's SHA instructions where it has them. `packages/evidence/src/continuation.ts` starts the `deep-evidence` binary once and sends it a state and the bytes to add on stdin; it answers the new state and the digest on one line on stdout. The Rust hub calls `Sha256` in process.

The evidence store's secret scrubber (#4597): `src/scrub.rs` finds held values (raw, URL-encoded in either hex case, base64 at each byte offset in both alphabets), field names (`src/fields.rs`) and the gitleaks rules, and gives the bytes `scrub.ts` gave before it. `packages/evidence/src/scrub.ts` sends the rules once, then each scrub as a `scrub` request, through a worker (`scrub-worker.ts`) it blocks on, so `scrubText`, `scrubValues`, `scrubPrefix` and `patternMatches` stay synchronous.

## Where new code goes

- The hash and its continuation go in `src/lib.rs`; the scrubber in `src/scrub.rs` and `src/fields.rs`; the request frames and the answer lines in `src/main.rs`.
- Tests: the unit tests beside the code in `src/`; `tests/acceptance/4482/` checks the hash bridge against the `digest.ts` it replaced, and `tests/acceptance/4597/` the scrubber against the `scrub.ts` it replaced.

## What it may import

Core layer: the evidence store's native half. std, `sha2`, `aho-corasick`, `memchr` and `regex`. It never imports another workspace crate, the hub, the CLI or the app.

## Deviations

- `src/fields.rs`: ported from makecindy/cindy `redact.ts` at commit 82d44ec under Apache-2.0, through `packages/evidence/src/fields.ts`; its header keeps the license notice and lists what changed from the original, so keep both.
- `src/scrub.rs`: reads gitleaks' default rules, MIT, as `packages/evidence` converts them; its header keeps gitleaks' license notice.
