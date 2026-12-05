# Blind redraft of #1820's reuse tests (scope bullet 4), for #4723

Written blind, at base `4746e2084`, from issue #1820, issue #3525, `docs/canvas-primitives.md` (Pack, Pack: dependencies,
Pack: retired and missing, Pack: assets fetched on first use), `docs/technical-design.md` and the base tree's helpers in
`tests/acceptance/1731/`, `tests/acceptance/1820/` and `tests/acceptance/1820-redraft-3525/`, imported read-only. The
redrafted file, `tests/acceptance/1820-redraft-3525/scope/reuse.test.ts`, was not read; nor were pull requests or diffs.

## What it redrafts

#1820's scope bullet 4, "A document names `pack@version`, so a re-export uses the same bytes", under the harshest
condition for AC1's cached reuse (`#1820.34edde87`) and AC4 (`#1820.09114f60`): the upstream changed and the network gone.
`reuse.test.ts` holds the two tests, with the original titles:

1. **two versions list one path with different bytes: each fetch lands by its own sha256, and a document is bound to the
   version it names.** Pack `acme/tiles` 1.0.0 lists `t/tile.png` as a red 8×8 PNG and 2.0.0 lists the same path as a
   blue one, each at its own url. Each version's first `deep_job {op: "fetch", pack, asset}` is `fetched` after one
   authority ask and your yes, under its own listed sha256 and its own `pack@version`, with one request to its own url;
   the evidence store holds both hashes. `deep show --check` of a document naming 1.0.0 and v1's hash is presented with
   `assets` `[tile, v1's sha256, acme/tiles@1.0.0]`; one naming 1.0.0 with v2's hash refuses the item and lists no asset;
   one naming 9.9.9, never installed, with v1's hash refuses the item and lists no asset. `deep export` of a picture
   document naming 1.0.0 draws v1's red.
2. **a re-export with the network gone, and the upstream bytes changed, uses the same bytes: no request, no ask, no
   BLOCKED.** The server now answers v2's bytes at v1's url. `deep show` of the v1 document (still online), then, with the
   server closed, `deep export` of the v1 picture document and a `deep_job` fetch of v1 again: no request reaches the
   server, no ask is raised, nothing reads BLOCKED, the show lists v1's sha256 under `acme/tiles@1.0.0`, the export's PNG
   equals the first export byte for byte, and the fetch is `fetched` under v1's sha256.

## Kept and chosen

Kept: the scene (two versions, one path, different bytes), the bindings (v1's bytes for v1, v2's hash not v1's asset, no
stand-in for a version never installed) and the reuse twice with no request, no ask and no BLOCKED.

Chosen from the design and the base's shipped surfaces: the fetch through `deep_job {op: "fetch", pack, asset}` (#3525);
the binding read from `deep show --check`'s `assets` rows (item, sha256, pack), since an `asset.game@1` item's
`from: {asset}` is the surface the hub resolves within the `pack@version` the document names; "same bytes" as the
fetch's listed sha256, the store's entry, and the exported still's bytes. Versions are separated by url,
`/<pack>@<version>/<path>`, as the scope world's server does.

## Twins

`PLANT_4723` selects a small fixture-level wrong program in the test itself (the base has no hub plant for pack assets):

- `fetch-ignores-version`: every fetch names the pack's first version, as a hub that resolves a pack by name alone would.
  Test 1 fails: v2's fetch lands under v1's sha256 and `acme/tiles@1.0.0`.
- `store-keeps-nothing`: before the reuse, v1's kept file is removed from the evidence store, as a hub that keeps no bytes
  between uses would. Test 2 fails: the reuse raises an unblock ask, "pack:acme/tiles@1.0.0 can't be reached".

## Finding outside these tests

Read in the probe at the base, not asserted here: `deep export` of an `image@1` picture document binds no asset to its
`pack@version`. A document naming 1.0.0 with v2's hash exported a still (exit 0, 142 bytes), and one naming 9.9.9, never
installed, exported one too (exit 0). `deep show`'s `asset.game@1` path refuses both.

## How to run

```sh
npm ci --no-audit --no-fund
node scripts/throttle.mjs build --wait 60 -- npm run build --workspaces
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1820-redraft-4723/ --testTimeout=600000 --no-file-parallelism
PLANT_4723=fetch-ignores-version NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1820-redraft-4723/ --testTimeout=600000 --no-file-parallelism
PLANT_4723=store-keeps-nothing NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1820-redraft-4723/ --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1820-redraft-4723/tsconfig.json
```

It needs `target/debug/deep-show` built at the tree's commit. `BASE-RUN.txt` holds the base run (2 passed);
`TWINS-RUN.txt` each twin's run (fails).
