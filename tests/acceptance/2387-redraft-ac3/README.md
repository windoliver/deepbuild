# Acceptance tests for #2387, criterion 3 (`#2387.39df8a17`), blind redraft

Written blind from these sources only, by a job that saw no implementation:

- issue #2387 as it stands live: Scope, Fields, the six criteria (an ID is `#2387.` + the first 8 hex of SHA-256 of the
  checkbox text, trimmed and whitespace-collapsed; this one's was computed and is `39df8a17`), Proof
- AGENTS.md; `node scripts/design-section.mjs --issue 2387` (Asset job: pixel kinds; Pack: pixel@1 drawing on a grid;
  Mark set: atlas tiles; Check input: pixel kinds); `docs/technical-design.md`'s Dogfooding and Proven on the base
- the base commit `4c315d9761`, for surfaces only: `packages/jobs/asset-tools/{index.ts,deepbuild.json}`,
  `pixel/{run-atlas.mjs,common.mjs,png.mjs}`, `packages/hub/src/jobs.ts` (the cache lookup, `exportTo`, a `many`
  input), and the suites `195/jobs` (fixtures, helpers, ac2), `3569` (hub helpers) and `1832` (the line-form twin)

Nothing under another `tests/acceptance/2387*` folder or `195-redraft-*`, no other branch, worktree, stash, pull request
or later commit was read.

## The criterion

"Those packs" are criteria 1 and 2's four packs, built here in order: `a00` … `a39` (16 px sprites, padding 1, size
512); the same with `a05b`, `keep` the first index; that without `a10`, `keep` the second; that with `a00b`, `keep` the
third. As the Scope says `keep` is an asset ID, a pack names it in `params.keep` by its SHA-256 and gives its bytes as
the input `keep`, the way a palette asset is given at the base.

| Condition | File | Test | Twin |
|---|---|---|---|
| each index's `atlas` is its image's hash, its `kept` the hash of the index it kept | `index-hashes.test.ts` | the four packs' `atlas` and `kept` | `index-atlas-not-its-image` |
| a rerun is a cache hit | `cache-hit.test.ts` | each pack twice through a real hub's `deep_job`: miss then hit, same key, no tool started, the tool's bytes | `rerun-not-cached` |
| same atlas and index bytes on macOS arm64 and Linux arm64 | `same-bytes.test.ts` | the tool's qualification claims both triples; the four packs' hashes here are `arm64-linux` outputs in a Linux arm64 export | `bytes-differ-on-darwin` |
| ten sprites, padding 1, size 64 refused naming 10 and 9 | `room.test.ts` | the refusal names 10 and 9 | `layout-one-row-more` |

The twins, as lines (`twins/<name>/lines.json`, each `find` once at the base):

- `index-atlas-not-its-image`: the pixel tools' shared `serve` in `common.mjs` answers `atlas.pack`'s atlas with one
  byte more than the image the tool wrote, so the index's `atlas` is no longer its image's hash.
- `rerun-not-cached`: the hub's job cache never holds an `atlas.pack` key, so each rerun runs the tool again.
- `bytes-differ-on-darwin`: the PNG encoder adds a byte on macOS only.
- `layout-one-row-more`: the layout counts one row more than the size holds, so ten tiles fit and nothing is refused.

## Run it

```sh
npm ci && npm run build --workspaces
node node_modules/vitest/vitest.mjs run --root tests/acceptance/2387-redraft-ac3 --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2387-redraft-ac3/tsconfig.json
```

`index-hashes`, `room` and `same-bytes` run the tool in-process by Node from its own folder, as #195's helpers do.
`cache-hit` starts a real hub through #3569's `openHub` (`packages/cli/dist` must be built); it runs alone (`lane.json`).

## The other machine

`same-bytes.test.ts` writes the four packs to `$TMPDIR/deep-2387-proof/pack-<n>/` (`params.json`, `tiles/<name>.png`,
and from the second on `keep.json`, the index it keeps). On a Linux arm64 hub run each in order with `deep_job {op: run,
kind: atlas.pack, params, inputs: [{name: tiles, path}, …, {name: keep, path}]}`, then `deep job export` to a folder, and
name that folder with `DEEP_2387_ARM64_LINUX_EXPORT` when running the test on macOS arm64. Its `jobs.json` must hold an
`atlas.pack` output of triple `arm64-linux` with each pack's atlas and index hashes. Without it, or off macOS arm64, the
test fails `INCONCLUSIVE:` after its qualification leg, never a pass.
