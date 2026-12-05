# #1820 scope 4, second blind redraft: a document names `pack@version`, so a re-export uses the same bytes

Written blind at base `4746e2084` from issue #1820, issue #3525 (the fetch is `deep_job {op: "fetch", pack, asset}`),
the design (`docs/canvas-primitives.md`: Pack: assets fetched on first use, Pack: dependencies, Pack: retired and
missing), the four invariants in AGENTS.md, and the base tree's suites `tests/acceptance/1820/`,
`tests/acceptance/1820-redraft-3525/` and `tests/acceptance/1731/`, whose helpers are imported read-only. No pull
request, diff or other session was read.

## What it redrafts

`tests/acceptance/1820-redraft-3525/scope/reuse.test.ts`, both tests, with their titles kept:

| Test | Criterion | What it asserts |
|---|---|---|
| two versions list one path with different bytes: each fetch lands by its own sha256, and a document is bound to the version it names | #1820 scope 4; AC1's fetch (`#1820.34edde87`) | `acme/reuse@1.0.0` and `@1.1.0` list `r/a.bin` with other bytes. Each first fetch is `held`, raises exactly one ask, and after your yes is `fetched` under its own listed sha256; the hub's store has an entry for each hash and its file hashes to it. `deep show --check` of a document naming `@1.0.0` and its hash is presented with no error issue and not BLOCKED, and its `assets` binds the item to `acme/reuse@1.0.0`. The same document with `@1.1.0`'s hash is not accepted and lists no asset for it. A document naming `@9.9.9`, never installed, with `@1.0.0`'s hash is not accepted and lists no asset: no other version stands in |
| a re-export with the network gone, and the upstream bytes changed, uses the same bytes: no request, no ask, no BLOCKED | #1820 scope 4; AC1's cached reuse (`#1820.34edde87`) and AC4 (`#1820.09114f60`) under the network gone | `@1.0.0`'s url now answers other bytes, then the server closes. Two checks of the `@1.0.0` document are each presented, not BLOCKED, and bound to `@1.0.0`'s hash, with equal `assets`; a `deep_job` fetch of the asset reads `fetched` under the same hash; the store's file still hashes to it. The server's log has no request after the change, and no ask was raised |

## What I saw, and what I chose

- Surfaces: `deep install <folder>` for both pack versions (the base's route, as the 1820 suites use it),
  `deep_job {op: "fetch", pack: "owner/name@version", asset: <path>}`, your yes through `deep inbox answer`, the record's
  `ask.created` events, `evidence.read` and the store's file, and `deep show --document <file> --check --json` for a
  document whose `asset.game@1` item names the asset with `from: {asset: <sha256>}` and whose `packs` names the version.
  The reply's `assets` row names the item, the hash and the `pack` it was taken from: the one place the base says which
  version's bytes a document used.
- A re-export is the document's check run again. `deep export` returns only a PNG, which shows the bytes drawn but not
  which version supplied them, while the check's reply names the pack each asset came from; the 1820 redraft's
  `export-redraft/` already covers a drawn re-export.
- Acceptance is read from the reply, not the exit code: a document with no check run answers `outcome: "presented"`,
  `result: "INCONCLUSIVE"` and exits 3, as invariant 2 requires (nothing unrun passes). A document is accepted when it
  is presented, its result is not FAIL, INVALID or BLOCKED, it has no error issue and its reply never says BLOCKED. The
  earlier draft's `usable` requires exit 0, which this base's accepted document never gives (the earlier draft was not
  run here).
- Kept from the earlier draft: the pack, the path, two 2000-byte bodies from seeds, the upstream changed then closed,
  and the cross-version and never-installed documents. Added: each first fetch held on exactly one ask, the store's
  file rehashed, and the binding read from `assets[].pack`.

## Planted twins

`PLANT_4723` selects a small fixture-level wrong program in `world.ts`; without it the test runs the real program.

- `version-blind`: a resolver that rewrites a document's `packs` to whichever installed version lists the hash it
  names. The first test fails: "a document naming acme/reuse@1.0.0 was accepted with acme/reuse@1.1.0's bytes".
- `keeps-nothing`: a hub that keeps no fetched bytes, by removing the store's file after each fetch and before each
  use. The first test fails on the store's file; the second fails: "the first re-export of acme/reuse@1.0.0 with the
  network gone was BLOCKED", the hub answering `asset.blocked` with an unblock ask.

Runs: `BASE-RUN.txt` (both pass) and `TWINS-RUN.txt` (each twin fails).

## How to run

```sh
npm ci --no-audit --no-fund
node scripts/throttle.mjs build --wait 60 -- npm run build --workspaces
# target/debug/deep-show must be built at this commit
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1820-redraft2-4723/ --testTimeout=600000 --no-file-parallelism
PLANT_4723=version-blind NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1820-redraft2-4723/ --testTimeout=600000 --no-file-parallelism
PLANT_4723=keeps-nothing NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1820-redraft2-4723/ --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1820-redraft2-4723/tsconfig.json
```

It starts a hub, `deep mcp` and a local HTTPS pack server on 127.0.0.1, so it runs alone (`lane.json`).
