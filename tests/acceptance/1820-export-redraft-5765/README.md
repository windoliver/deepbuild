# Blind redraft of #1820's export tests, for #5765

Written blind, at base `82c5afe74`, from issues #1820, #3525, #4723 and #4791, `docs/canvas-primitives.md` (Pack, Pack:
assets fetched on first use, Pack: retired and missing), `docs/technical-design.md` (Dogfooding), `AGENTS.md`,
`GLOSSARY.md` and the base tree. Not read: `tests/acceptance/1820/export-redraft/export.test.ts` and `world.ts`,
everything under `tests/acceptance/1820-redraft-3525/export-redraft/`, `tests/acceptance/1820-redraft-3525/REDRAFT.md`,
everything under `tests/acceptance/4791/`, `tests/acceptance/1820-redraft2-4723/world.ts`, every
`packages/hub/test/pack-*.test.ts`, issues #5751, #5765 and #5390, any pull request, other branch, worktree or session.
The helpers are imported read-only: `tests/acceptance/1731/helpers.ts`, `tests/acceptance/1820/pack.ts`,
`tests/acceptance/1820/scope/world.ts`, `tests/acceptance/1820/export-redraft/png.ts` and
`tests/acceptance/1820-redraft-5390/helpers.ts` (`fetchAfterOneYes`, which reaches the fetch through
`tests/acceptance/1820-redraft-3525/helpers.ts`).

`world.ts` is shared with `../4791-redraft-5765/`.

## Criteria

| Criterion | ID | Test |
| --- | --- | --- |
| #1820 scope: a document names `pack@version`, so a re-export uses the same bytes | scope, no ID | each pinned version exports its own bytes: the document naming v1 draws red, the one naming v2 draws blue |
| the same | scope, no ID | after v2 exists and the upstream changed and the network is gone, v1 re-exports the same bytes twice: no request, no ask |
| the same, with #4723's refusal of a version the store doesn't hold | scope, no ID | a document naming a pack version that is not installed is refused with no PNG, naming the pack, and no other version stands in |
| With no network, a document that uses an unfetched asset is BLOCKED with one unblock ask, never PASS | `#1820.09114f60` | two exports are each BLOCKED with no PNG; together they raised exactly one unblock ask and no authority ask, and nothing was fetched |

## What the tests do

The world is a real hub in a temp home (`deep hub run`), `deep mcp`, and a local HTTPS pack server on 127.0.0.1 under a
test CA the hub trusts. Packs are installed with `deep install <folder>`:

- `acme/paints@1.0.0` lists `t/tile.png`, a solid red 32×32 PNG; `acme/paints@2.0.0` lists the same path as a solid
  blue PNG. Each is fetched once before the tests, through `deep_job {op: "fetch", pack, asset}` (#3525), after your yes
  to its one authority ask (`deep inbox answer`).
- `acme/inks@1.0.0` lists `i/unfetched.png`, which is never fetched.

A document is one `image@1` item filling a 64×64 board, `params.asset` the sha256 of a listed asset, `packs` naming one
`owner/name@version`. Each export is `deep export --document <file> --still 0 --out <file.png>`; the PNG's mean color
says which bytes were drawn.

- **Each version its own bytes.** The document naming `@1.0.0` and the red hash exports red, exit 0; the one naming
  `@2.0.0` and the blue hash exports blue, exit 0.
- **Re-export offline.** `@1.0.0`'s document is exported with the network up. Then `@1.0.0`'s url starts answering a
  green PNG (the upstream changed) and the server closes (the network is gone). Two more exports each exit 0 and write
  the same bytes as the export before; the server's log has no request after the mark, and the record no new ask.
- **A version not installed.** A document naming `acme/paints@3.0.0`, never installed, with `@2.0.0`'s hash: the export
  exits nonzero, writes no PNG, and its words name `acme/paints@3.0.0`. A stand-in version would have drawn and exited 0;
  falling back to `@1.0.0` would name that version instead.
- **AC4.** With the server closed, a document naming `acme/inks@1.0.0` and its unfetched asset is exported twice. Each
  exits nonzero, says BLOCKED and writes no PNG. Of the asks raised from just before the first export, exactly one is
  an unblock ask and none is an authority ask; the hub's evidence store holds nothing under the asset's sha256.

### The doctor's asks

At a fresh hub's start the hub's doctor raises its own unblock asks, and their number varies from one reading to the
next. Its `app.notifications` item fails only while other asks are open, so it can raise one more after a step raises
an ask. Each names its item in `proves` as `doctor <item>`. Every count here is taken from a mark set just before the
step it judges, and leaves out asks whose `proves` starts with `doctor `, so a doctor's ask raised before or during a
step counts for neither side. `BASE-RUN.txt` shows the doctor's asks in such a world beside the test run.

## Twins

One patch to `packages/hub/src` at the base holds every twin, each guarded by its name in `PLANT_5765`, which the hub the
tests start inherits; unset, the patched hub is the base's. It was built once with
`scripts/lease npm run build -w @deepbuild/hub`, run with the twins named, then reverted with
`git checkout -- packages/hub/src` and rebuilt. `TWINS-RUN.txt` holds the patch, each run and each failing line.

| Twin | The wrong program | Test it fails | Assertion |
| --- | --- | --- | --- |
| `newest-by-path` | an export draws each pinned asset from the newest installed version that lists the same path | each pinned version exports its own bytes | the v1 document drew blue, not red |
| `revalidate-upstream` | a fetched asset is used again only after its upstream answers | v1 re-exports the same bytes twice | the first re-export with the network gone exits 3, BLOCKED |
| `stand-in-version` | a version the store lacks is drawn with the newest installed version of its pack | a version not installed is refused | the `@3.0.0` document exits 0 and draws blue |
| `ask-offline` | the fetch skips its reachability check, so offline it raises an authority ask | AC4 | 0 unblock asks, not 1 (the one ask is an authority ask) |
| `ask-per-export` | each offline fetch raises its own unblock ask | AC4 | 2 unblock asks, not 1 |

## How to run

```sh
scripts/lease npm ci --no-audit --no-fund
scripts/lease npm run build --workspaces
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism --reporter=verbose --testTimeout=600000 --hookTimeout=600000 tests/acceptance/1820-export-redraft-5765/
node node_modules/typescript/bin/tsc -p tests/acceptance/1820-export-redraft-5765/tsconfig.json
```

A twin runs the same command with `PLANT_5765=<twin>` set, after the patch in `TWINS-RUN.txt` is applied and the hub
rebuilt.

It needs `target/debug/deep-show`, `deep-hook` and `deep-evidence` built at the tree's commit (`deep install` and
`deep export` run the canvas core) and `openssl`. It starts a hub, so it runs alone (`lane.json`).
