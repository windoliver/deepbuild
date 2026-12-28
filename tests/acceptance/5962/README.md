# Acceptance tests for #5962: a texture seam that crosses a flat side survives `asset.game` at every level

Written blind from the issue, the design and the base commit `2529ed0beb` only. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5962: the crate (#936's 1.04 m crate of 48,000 triangles, its plank texture cut across each side), its table (`isotropic` at 900 faces writes 1,080 triangles; 2.3% of the surface drawn from the wrong piece), the two ways out, Scope, its two criteria and its Proof line. `node scripts/design-section.mjs --issue 5962` prints that the issue links no section; the Asset jobs design is `docs/canvas-primitives.md`: its "As built (#936)" paragraph and the `asset.game@1` recipe paragraph.
- `AGENTS.md`, and `docs/technical-design.md` Proof and Dogfooding.
- At the base, for surfaces only: `packages/jobs/game/tool/asset.mjs` and `classes.json` (the plan remeshes a mesh over LOD 0's budget with `keep: [uv0]` when it carries uv0; `small_prop` is 2,000/800/200 triangles, 1,024 px, texel 256 to 512 px/m; LOD 0 is under node 0, each further level under a top-level node named `_LOD<i>`, each level's mesh under a node that carries the generated mesh's frame), `packages/jobs/asset-tools/mesh/remesh.mjs` (`Working`, `transferUv`) and `run-remesh.mjs`, and the suites `tests/acceptance/936`, `936-redraft-b` (the issue's crate: a 1 m pillow box, 0.02 m bulge, 60 × 70 × 60 cells, recipe height 1.04 m) and `5942`.

## Criteria and files

| AC | ID | File | Test |
|---|---|---|---|
| AC1 | `#5962.6d792ab1` | `ac1-seam-every-level.test.ts` | the crate, each side one uv0 island cut in two across the side (12 pieces, each its own colour in a 512 px base colour texture), given as `mesh` to `asset.game` (`prop`, `small_prop`, height 1.04): the set is `done`; at each of the `lods` levels of the delivered asset, under 0.1% of 40,000 area-weighted samples of the level's surface draw a piece other than the given crate's at the nearest point of its surface |
| AC2 | `#5962.0381e932` | `ac2-six-hundred-pieces.test.ts` | the same crate cut into 600 pieces (each side 10 × 10, their borders stepping along the mesh's edges, each piece its own uv0 island and colour in a 1,024 px texture), the same recipe: the set is `done`, its LOD 0 budget is 2,000, and the triangles under node 0 of the delivered asset are at most 2,000 and equal to the receipt's `lod0_triangles` |

| File | Holds |
|---|---|
| `fixtures.ts` | the crate (positions, uv0, triangles, the piece of each triangle), its colours, its PNG and its GLB |
| `measure.ts` | the reading of a delivered GLB as a renderer reads it and the share of surface drawn from the wrong piece |
| `helpers.ts` | the criteria, the recipe, a run of `asset.game` on a crate, the proof; the world, runs, stored outputs and readings are imported from `../936/helpers.ts` |
| `twins.json`, `twins/` | the wrong `remesh` AC2's test fails on |

## How the share is measured

Only the delivered asset is read, as a renderer reads it, so the test holds whichever way the fix goes (remesh holding the seams, or `asset.game` baking the texture into uv1):

- A level is node 0 (LOD 0) or the top-level node named `_LOD<i>`; its triangles are those of every mesh under it, placed by the node transforms below that top node (the top node's rotation and lift aren't applied, so the level sits in the generated mesh's frame, where the given crate is).
- Each triangle's colour is its material's base colour: `baseColorFactor` times the texture its `baseColorTexture` names, read through the `texCoord` set it names (0 when unnamed) with bilinear filtering and the sampler's wrap, times `COLOR_0` when present. A level whose material holds no texture draws its factor. Images are decoded from the file (PNG; another format fails the test by name).
- 40,000 points are laid over the level by area (one stratum each, a fixed low-discrepancy point within the triangle). Each point's nearest point on the given crate's surface names the pieces there.
- A point draws from the right piece when its colour lies within 24 (of 255) of a piece colour there, or of the blend of two of them. The pieces "there" are those of the given surface within 1/256 m of the nearest point: one texel at the class's lowest texel density, so filtering a texel across the seam, or a bake's texel straddling it, isn't counted as a wrong piece, and a jagged seam reaching centimetres past it is.
- The 12 colours are an icosahedron's vertices about mid-grey (radius 120); no colour lies within 74 of the blend of two others, and the gutter is black.

`share` is the judged reading; `strict_share` (no 1/256 m reach) is written beside it in the proof.

## Twins

Both criteria fail at the base (`BASE-FAILURE.txt`): AC1 reads about 1.7% at every level, AC2's set is BLOCKED on `simplify.levels`. AC1 needs no twin. AC2's base failure is LOD 1 and LOD 2, not LOD 0 (its remesh cuts across every seam and makes about 1,100 triangles), so AC2 also keeps a twin for the wrong fix the issue names. `seams-held` (AC2) is the issue's first way out, laid as a `lines.json` after `  const m = new Working(points, faces, params.sharp ?? 30);` in `packages/jobs/asset-tools/mesh/remesh.mjs`: when `keep` names uv0, every edge whose two faces carry different uv0 at its ends is a feature edge, held as a sharp edge is. The stepping borders of 600 pieces then keep LOD 0 far over 2,000 triangles (7,514 in a probe of the base's remesh with the lines laid; 1,098 without) and `asset.game` can't be done within the budget. The anchor line and the names `Working`, `faces`, `source`, `edgeKey`, `KEY`, `m.feature` and `m.segments` are the base's; if the change renames them, the twin is stale and goes to a blind redraft.

## Run them

```sh
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build --locked -p deep-hook
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5962 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5962/tsconfig.json
```

- **One at a time** (`lane.json`): each test starts a real hub that installs four plug-ins and runs `asset.game`'s chained jobs through the supervisor in the platform sandbox.
- **Safety:** hub folders are `/tmp/dh936-*` from the imported helpers and removed after each file; the hub, `deep install` and `deep mcp` run with `HOME` in that folder and without the caller's `DEEP_*`, `XDG_*`, `GIT_*`, `CLAUDE*`, `CODEX*` or `NODE_OPTIONS`; every process is stopped by its PID.
- **The proof** is written to `$TMPDIR/deep-5962-proof/`: for each test the reply, the given crate (`ac<n>-given-crate.glb`) and the delivered asset (`ac<n>-asset.glb`), to be drawn side by side by the hub's renderer; for AC1 the share at each level (`ac1-wrong-piece-share.json`), for AC2 LOD 0's triangles.

## Choices where the issue left room

- **The crate** is `936-redraft-b`'s: a 1 m pillow box bulging 0.02 m, 60 × 70 × 60 cells, 48,000 triangles, recipe height 1.04 m; its box edges are sharp, so remesh holds them, and only the seam across each side is jagged at the base. The texture's pieces are uv0 islands: each side's own, cut in two along the middle of its cells. On this crate the base's remesh at 900 faces writes 1,080 triangles, as the issue's table says.
- **"Every level"** is LOD 0 and each `_LOD<i>` up to the receipt's `lods`. The base keeps the readings flat on the receipt (`receipt.lods`, `receipt.lod0_triangles`), not under `receipt.readings` as `../936/helpers.ts` reads them, so `reading` here reads the receipt.
- **The texture** is embedded in the GLB as a PNG and named by the material's `baseColorTexture`, factor white.
- **600 pieces** are each side cut 10 × 10 with borders stepping by up to two cells along the mesh's edges, as a generated mesh's chart borders follow its triangles; with straight borders a seam-holding remesh makes 2 triangles a piece, 1,200 in all, and the criterion would read nothing.
