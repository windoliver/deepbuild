# @deepbuild/evidence

## What it is for

The evidence store (#15): files kept by hash, intake checks on media, redaction, origin, sends and retention, plus the secret scrub (gitleaks rules, field-name rules and scrub by value). The record, the archive, the hub, the reading package, `checks-command`, `checks-journey`, the extension host, the runner, the routing replay and the CLI's debug bundle use it.

## Where new code goes

- `src/index.ts`: the store (`openEvidenceStore`) and the public entry. A job's `writer.file` intake (#1820) hashes a private disk copy, optionally against its listed sha256, before atomically keeping it; `verify` checks cached binary bytes and `admitBaseline` checks a candidate by streaming its hash. A full read of a joined or indexed unsealed compressed file fills one result as the chunks arrive. Retention queues removals in batches and rechecks expiry inside the queue for that hash. These are store operations, not extensions: only the store owns its hash paths and journal.
- `src/scrubbing.ts`: the pure-text public entry (`@deepbuild/evidence/scrubbing`), also re-exported by the main entry. The archive worker uses it without loading storage, zstd and the digest helper. `src/scrub.ts`: the scrub pass and complete-line prefix cuts, with the matches from that same scan, run in the `deep-evidence` helper (`crates/deep-evidence`, #4597) through `src/scrub-worker.ts`; `src/helper.ts`: finding that helper; `src/patterns.ts`: reading the gitleaks rules; `src/intake.ts`: media type and whole-file checks.
- A parts-backed transcript retains its ordinary concatenated-byte SHA-256. `chunks` verifies it without materializing the whole copy; retention follows its ordered parts, and `sync` its manifest and each part's file (#1410). `src/digest.ts` holds and checks the verified digest state, and `src/continuation.ts` resumes it in the `deep-evidence` helper process (`crates/deep-evidence`, #4482) off the hub's event loop, so reopening need not decompress every preceding part. A joined copy under 8 MiB keeps a native running hash in memory instead and is read once more after a restart: hashing every small copy in JavaScript cost the archive's budgets about a fifth more instructions. This storage logic is core-owned; an extension cannot provide evidence integrity or retention from a private archive folder.
- A file kept `sealed` (#3229) is stored, by the hash of its sealed bytes, through the sealer the store was opened with: `read`, `chunks` and `send` refuse it, and only `unseal` gives its bytes back.
- Tests: `test/`; the acceptance suites are `tests/acceptance/15/` and `tests/acceptance/761/`.

## What it may import

Core foundation, under the record: `node:` built-ins only, no workspace package. It never imports the record, an extension, the hub, the CLI or the app.

## Deviations

- `gitleaks`: gitleaks' default rules vendored unchanged at tag v8.30.1 with their MIT license; `gitleaks.toml` is upstream's generated file, so never edit it, and `build-patterns.mjs` converts its Go RE2 patterns into `dist/patterns.json` during the package build. `src/patterns.ts` reads those unchanged conversions; no conversion is deferred to the first prompt. The scrub's keyword index is built once without scanning every rule for each keyword.
