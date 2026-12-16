# Blind redraft of #4791's tests, for #5765

Written blind, at base `82c5afe74`, from issue #4791 with #1820, #3525 and #4723 for the fetch and the export,
`docs/canvas-primitives.md` (Pack, Pack: assets fetched on first use, Pack: retired and missing),
`docs/technical-design.md` (Dogfooding), `AGENTS.md`, `GLOSSARY.md` and the base tree. Not read: everything under
`tests/acceptance/4791/`, `tests/acceptance/1820/export-redraft/export.test.ts` and `world.ts`, everything under
`tests/acceptance/1820-redraft-3525/export-redraft/`, `tests/acceptance/1820-redraft-3525/REDRAFT.md`,
`tests/acceptance/1820-redraft2-4723/world.ts`, every `packages/hub/test/pack-*.test.ts`, issues #5751, #5765 and
#5390, any pull request, other branch, worktree or session.

The world is `../1820-export-redraft-5765/world.ts`, shared with #1820's redraft; its README says what it holds.

## Criteria

| Criterion | ID | Test |
| --- | --- | --- |
| `deep export` of a document naming `owner/name@v1` whose `image@1` item names an asset that only `owner/name@v2` lists exits nonzero with no PNG, naming the asset and the version it belongs to | `#4791.9507eae5` | a document naming v1 whose image names an asset only v2 lists exits nonzero with no PNG, naming the asset and v2 |
| The same document naming v1's own asset still exports v1's bytes | `#4791.5ac57135` | the same document naming v1's own asset still exports v1's bytes |

## What the tests do

`acme/paints@1.0.0` lists `t/tile.png` as a solid red PNG and `acme/paints@2.0.0` lists the same path as a solid blue
PNG. Both are installed with `deep install` and both assets are fetched before the tests (`deep_job {op: "fetch"}`,
one yes each), so the store holds both hashes and only the document's pin can tell them apart.

- **`#4791.9507eae5`.** A document naming `acme/paints@1.0.0` whose `image@1` item's `params.asset` is the blue hash,
  which only `@2.0.0` lists. `deep export --document <file> --still 0 --out <file.png>` must exit nonzero, write no
  PNG, and its words must name the blue sha256 and `acme/paints@2.0.0`.
- **`#4791.5ac57135`.** The same document with the red hash, `@1.0.0`'s own: the export exits 0 and its PNG is red.

## Twins

The twins share one patch to `packages/hub/src` with `../1820-export-redraft-5765/`, each guarded by its name in
`PLANT_5765`, which the hub the tests start inherits; unset, the patched hub is the base's. It was built once with
`scripts/lease npm run build -w @deepbuild/hub`, run with the twins named, then reverted with
`git checkout -- packages/hub/src` and rebuilt. `TWINS-RUN.txt` holds the patch, each run and each failing line.

| Twin | The wrong program | Test it fails | Assertion |
| --- | --- | --- | --- |
| `other-version-drawn` | the export skips its check that an image asset is one the named version lists | `#4791.9507eae5` | the export exits 0 and draws v2's blue |
| `any-owner-refused` | the export refuses every image asset any pack version lists, its own version's too | `#4791.5ac57135` | the export of v1's own asset exits 3, BLOCKED |
| `newest-by-path` | an export draws each pinned asset from the newest installed version that lists the same path | `#4791.5ac57135` | the v1 document drew blue, not red |

## How to run

```sh
scripts/lease npm ci --no-audit --no-fund
scripts/lease npm run build --workspaces
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --no-file-parallelism --reporter=verbose --testTimeout=600000 --hookTimeout=600000 tests/acceptance/4791-redraft-5765/
node node_modules/typescript/bin/tsc -p tests/acceptance/4791-redraft-5765/tsconfig.json
```

A twin runs the same command with `PLANT_5765=<twin>` set, after the patch in `TWINS-RUN.txt` is applied and the hub
rebuilt.

It needs `target/debug/deep-show`, `deep-hook` and `deep-evidence` built at the tree's commit and `openssl`. It starts a
hub, so it runs alone (`lane.json`).
