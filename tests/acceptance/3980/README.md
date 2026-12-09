# Acceptance tests for #3980: integer-tiled navigation storage and inter-tile portal stitching (nav.tiled@1)

Written first, blind, from issue #3980, the design sections it links and the base commit 8be041a6ef (main), by a job
that never saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- Issue #3980: Scope, Fields, Design line, the 4 criteria (IDs by `scripts/proof-change.mjs`'s rule), Proof, Oracle;
  its siblings #3981 and #3982 and parent #3947 for the names they share; #925's criteria for its reference cost.
- `node scripts/design-section.mjs --issue 3980`: Scenes, physics and the canvas core (Bounded games: navigation is a
  job plus logic); Cut, or deferred.
- The oracle page `doneright/oracles/issues/3980.md`: an upstream navigation library's tiled-cache source and its
  navmesh tests are listed for criteria 1 and 2 as algorithm references, with no test data our code reads; criteria 3
  and 4 have no upstream test. None is ported here: each needs that library's engine to run.
- At the base, for names and shapes only: `packages/jobs/asset-tools/{index.ts,nav/*.mjs}`,
  `crates/deep-canvas-physics/src/nav.rs`, `packages/checks/playtest/reach.ts`, `scripts/physics-wasm32.mjs`, the
  suites `183`, `271`, `272` (README, helpers, level, graph, triples, lane.json), `273`'s README and `2012`'s wasm32
  leg.

What the base does, which these tests don't credit: the navigate tool bakes one monolithic nav.graph with no tile grid;
it ignores `tiled` and writes no tile, no manifest and no portal. What it already does, which the tests rely on: the
navigate tool and its grid-form nav.graph@2 with walk, jump and drop links (#183, #271), run by Node.

## Run it

```sh
npm ci
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/3980 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/3980/tsconfig.json
```

The navigate tool runs by Node, about 3 s a bake of the 64 m level; the searches run in-process. No cargo build, hub,
port or model. The folder runs alone (`lane.json`) for its fixed proof folder `$TMPDIR/deep-3980-proof`.

**The other triples** (criterion 1) are read from `deep job export` folders: Linux x86_64 from
`DEEP_3980_X64_LINUX_EXPORT` (its `jobs.json` `triple` is `x64-linux`) and wasm32 from `DEEP_3980_WASM32_EXPORT`
(`triple` `wasm32`). Each run writes the job those machines must run to `$TMPDIR/deep-3980-proof/`
(`bridge.params.json`, `bridge.from.json`: run it with `deep_job {op: run, kind: navigate, params, inputs: [{name:
from, path}]}`, then `deep job export`). The export's `jobs.json` must list a navigate output of that triple whose
`tiles` and every `tile.<tx>.<ty>` are this machine's sha256, with the files under `files/<sha>`. Without either folder
the test is `INCONCLUSIVE`, never PASS; a byte that differs fails it.

## The surface under test

The issue names `nav.tiled@1` `{tile_size: m = 16, agent_radius: m, agent_height: m, climb: m, slope: deg = 45}`,
integer tiles `(tx, ty)` holding compressed walkable heightfield layers and mesh data keyed by content hash, portals
stitched across tile boundaries, #271's off-mesh links, and #925's reference path cost. **Where it leaves a name or
shape open, this job chose the one below; the implementer builds to it**, or a dispute goes to a blind redraft.

1. **The bake** is the one `navigate` tool `packages/jobs/asset-tools/index.ts` registers, run as #183's and #272's
   suites run it (stdin `{params, inputs: {from}}`, stdout `{outputs}` or `{refused}`). nav.tiled@1 is the param
   **`tiled: {tile_size}`** (default 16); its agent fields are the job's own `capsule.radius`, `capsule.height`,
   `climb` and `slope`. Every other param keeps its meaning. This suite bakes `form: "grid"` at `cell: 0.5`, where a
   cell is the mesh's polygon, so a route over the tiles and a route over the monolithic graph walk the same cells.
2. **Tiles.** Tile `(tx, ty)` holds the cells whose centre has `x` in `[16 tx, 16 tx + 16)` and `z` in `[16 ty, 16 ty +
   16)`, world metres, `y` up; the 64 m level has tiles `(0..3, 0..3)`. Each is written as the output
   **`tile.<tx>.<ty>`**, little-endian: magic `NAVT` at 0, version u32 = 1 at 4, `tx` i32 at 8, `ty` i32 at 12,
   `graph_len` u32 at 16, then at 20 a nav.graph in the grid form, `graph_len` bytes in the layout and version the
   monolithic graph has (nav.graph@2 here), holding exactly the tile's nodes (world cell coordinates) and the links
   with both ends in the tile, by tile-local node index; its header's `source` (bytes 32 to 64 of that graph) is the
   sha256 of the bytes after it, which run to the end of the output: the tile's compressed walkable heightfield
   layers, in a compression the implementer picks and this suite doesn't read. **A tile's hash** is the sha256 of
   its output's bytes.
3. **The manifest** is the output **`tiles`**, JSON: `{"tile_size": 16, "tiles": [{"tx", "ty", "sha256"}, ...],
   "portals": [{"from": [tx, ty, node], "to": [tx, ty, node], "kind", "cost", "rise"}, ...]}`. A portal is one
   directed link of the monolithic graph whose ends lie in different tiles, walk or off-mesh (`kind` one of #271's
   `walk`, `jump`, `drop`, `wall`, `gap`), its ends by tile and tile-local node index, its `cost` and `rise` the
   link's.
4. **The reference graph** is the same params without `tiled`, the base's one graph `graph`. The tiles and portals
   must hold exactly its nodes (by cell and floor) and its links (by ends and kind, cost within 1e-6), nothing more.
5. **The reference cost.** #925's `nav.lib@1` isn't on the base; its `path` is A* over the links' costs, so its cost
   is the cheapest route's. This suite's own Dijkstra search gives the cheapest cost over the reference graph, and
   over the tiles' links plus the portals; the two must agree within 1e-6 m. A point lies on the node of its cell
   whose floor is nearest within the graph's climb (#271's `nodeAt`).
6. **"Either tile rebuilds"** (criterion 3) is a bake of the level with geometry added inside that tile alone.
7. **The planted stitchers.** The navigate tool reads `DEEP_3980_PLANT` (as it reads `DEEP_183_PLANT`,
   `DEEP_271_PLANT` and `DEEP_272_PLANT`; this suite clears all four before each run):

   | Plant | Criterion | The wrong program |
   |---|---|---|
   | `no_opposite_edge_portals` | 4 (1's twin) | writes no walk portal between two tiles that share an edge |
   | `tile_keyed_by_level` | 2 | writes the whole level's source into every tile, so every tile's bytes follow any change |
   | `cross_tile_links_dropped` | 3 | writes walk portals only, dropping every off-mesh link whose ends lie in different tiles |

## Criteria and tests

| AC | ID | File | What it checks |
|---|---|---|---|
| 1 | `#3980.a13b1881` | `ac01-bridge.test.ts` (2) | 16 tiles, each keyed by its sha256 and its graph by its layers' sha256, holding the reference graph exactly with every cross-tile link a portal; three pairs (deck, ground under the piers, off the block) route over tiles and portals at the reference cost within 1e-6 m, the deck's through tiles (0..3, 2); the manifest and 16 tiles the same bytes twice here and in the Linux x86_64 and wasm32 exports, else INCONCLUSIVE |
| 2 | `#3980.81f6918d` | `ac02-one-tile.test.ts` (2) | a crate inside (2, 1) changes (2, 1)'s hash alone, every portal with no end in (2, 1) unchanged; `tile_keyed_by_level` fails naming tile (0, 0) |
| 3 | `#3980.457f8027` | `ac03-link.test.ts` (2) | after (1, 1) and after (2, 1) rebuild, each with its hash changed, every reference drop link from (1, 1) to (2, 1) is a portal resolving to its ends, the tiles hold the reference graph, and the route off the block costs the reference's; `cross_tile_links_dropped` fails naming the drop link and a costlier route |
| 4 | `#3980.06534938` | `ac04-planted.test.ts` (1) | `no_opposite_edge_portals` fails criterion 1's checks: a walk link across a tile edge in no portal, and no route along the deck |

## The fixture (`level.ts`)

Metres, y up, a capsule of radius 0.38 m and height 1.45 m, climb 0.35 m, `links: {jump: {rise: 1.25}, drop: {fall:
3.4}}` (#271's). **The bridge level:** ground 64 × 64 m with its top at 0; a bridge deck 0.2 m thick with its top at
3 m over x 4–60, z 40–44 (row `ty = 2`), on four piers from the ground up to it at x 10–11, 26–27, 42–43 and 54–55;
a block 1 m high over x 28–32, z 22–26 in tile (1, 1), its east face on the edge with tile (2, 1), so the base's bake
links its top to the ground east of it by 28 drop links (and jumps back) that cross into (2, 1). The rebuilds add a
1 m crate at x 40–41, z 28–29 inside (2, 1), or at x 20–21, z 20–21 inside (1, 1). The pairs: the deck from (5.25,
3, 42.25) to (58.75, 3, 42.25); the ground from (2.25, 0, 2.25) to (61.75, 0, 61.75), around a pier; off the block
from (30.25, 1, 24.25) to (33.25, 0, 24.25). Read at the base for the fixture alone: the deck route costs 53.5 m and
needs walk links across tile edges; the block route costs 3.236 m with the cross-tile drops and 6.759 m without.

## Gates

A missing output, a refusal, a layout that doesn't read: a failed test naming it. The other triples' exports absent:
`INCONCLUSIVE:` thrown after every byte that was read matched, never PASS.

## Deviations, disclosed

- **Grid form.** The issue says polygon mesh data; this suite bakes the grid form, whose polygons are cells, since
  #183's mesh form merges cells into rectangles across tile edges and so can't match a tiled route's cost to 1e-6 m.
  The mesh form isn't tested here.
- **wasm32 and x86_64** are read as job exports made on those triples; nothing here builds the bake for wasm32.
- **#925's cost** is first principles here (the cheapest route over the reference graph), not `nav.lib@1`'s or the
  playtest walker's own search, neither of which a check can call at the base.
- **The layers** are hashed but not decoded: no criterion names what they hold.
