# Blind redraft of #1820's disk and license tests, for #5390

Written blind, at base `850a2d2bf`, from issue #1820, issue #3525, `docs/canvas-primitives.md` (Pack, Pack: assets
fetched on first use), `docs/technical-design.md` (Source block, Dogfooding), `AGENTS.md` and the base tree. The four
redrafted files, `tests/acceptance/1820/{disk,license}.test.ts` and `tests/acceptance/1820-redraft-3525/{disk,license}.test.ts`,
were not read; nor were other issues, pull requests or branches. The world is the base tree's helpers, imported
read-only: `tests/acceptance/1731/helpers.ts`, `tests/acceptance/1820/helpers.ts`, `pack.ts` and `scope/world.ts`, and
`tests/acceptance/1820-redraft-3525/helpers.ts` (`job`, `until`, `doc`).

## Criteria

| Criterion | ID | File |
| --- | --- | --- |
| With less than 2.2× the asset's size free on disk, the fetch is refused before any byte is read, naming both sizes | `#1820.bd8f8f74` | `disk.test.ts` |
| An asset whose license file reads CC BY-SA, NC or GPL is refused before use, naming its license | `#1820.a489b5cd` | `license.test.ts` |

## What the tests do

The fetch is `deep_job {op: "fetch", pack, asset}` (#3525). A fetch that answers `held` gets your yes to its one
authority ask (`deep inbox answer`), and is called again until it answers otherwise, so a hub that asks before it
refuses passes too: neither criterion says when the ask comes.

- **Disk.** Pack `acme/stems@1.0.0` lists one asset at 0.6× the free bytes under the hub's home: over free/2.2, under
  free, so only a 2.2× rule refuses it. Its url is served by the local pack server. The fetch must be refused, the
  server's log must hold no GET of the asset's url, and the refusal must name the listed size (within 1%, in bytes or
  with a unit) and the free bytes (within 2% of the readings taken just before and after the fetch, and apart from the
  size).
- **License.** Every asset is listed `CC0-1.0`, so only its license file can refuse it, and its path and its pack's name
  hold no license word. The license file is where a listing's `license.terms` names it, in either of its two places:
  - `acme/foley@1.0.0`: files served at their https `terms` url, reading CC BY-SA, NC and GPL.
  - `acme/ambience@1.0.0`: files shipped in the pack folder, named by `terms`, reading the same.

  For each, the fetch is refused naming the license, the evidence store holds no bytes under the listed sha256, and
  `deep show --check` of a document naming the asset by hash in that `pack@version` is refused, naming the license. In
  each pack a fourth asset whose license file reads CC0 is fetched under its listed sha256, so the refusals are the
  license's, not every fetch's.

## Twins

The base hub has no planted wrong program for these criteria. `PLANT_5390` selects a test-side plant that gives the right
hub the world a wrong program would see:

- `disk-one-times`: the asset is listed at the size ÷ 2.2, which the right hub treats as a hub that needs only 1× the
  size free treats the size itself. `disk.test.ts` fails: the asset's url is read before the fetch is refused.
- `license-file-unread`: every license file reads CC0, as a hub that judges by the listed ID alone sees the asset.
  Not run yet: it got no test grant (`TWINS-RUN.txt`). Expected: both tests of `license.test.ts` fail at their first
  asset, whose license file should read CC BY-SA, because it is fetched, not refused.

## How to run

```sh
npm ci --no-audit --no-fund
scripts/lease npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1820-redraft-5390 --testTimeout=600000 --hookTimeout=600000 --no-file-parallelism
PLANT_5390=disk-one-times node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1820-redraft-5390 --testTimeout=600000 --hookTimeout=600000 --no-file-parallelism disk
PLANT_5390=license-file-unread node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1820-redraft-5390 --testTimeout=600000 --hookTimeout=600000 --no-file-parallelism license
node node_modules/typescript/bin/tsc -p tests/acceptance/1820-redraft-5390/tsconfig.json
```

It needs `target/debug/deep-show`, `deep-hook` and `deep-evidence` built at the tree's commit (`deep install` refuses
without a canvas core) and `openssl`. `BASE-RUN.txt` holds the base run; `TWINS-RUN.txt` each twin's run.
