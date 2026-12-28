# Acceptance tests for #183: the navigate job, nav.graph@1 and nav.reach

Written first, blind, from issue #183, the design sections it links and the base commit 5aee25592, by a job that never
saw an implementation; none existed, and no other worktree, branch, pull request or stash was read. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #183: Scope, Fields, the 13 criteria (IDs by `scripts/proof-change.mjs`'s rule), Proof, Oracle.
- `node scripts/design-section.mjs --issue 183`: Navigation; Scenes, physics and the canvas core; Asset job: navigate;
  Check input: `nav.reach` (with its As built for #3263); Logic `logic@1`; Asset job (with As built #3035, #3570,
  #1910, #1915); Builder plate: terrain.
- The oracle page `doneright/oracles/issues/183.md` (DeepBuildAI/deepbuild, branch `doneright`) and its vendored
  upstream filter, slope-marking and rasterization tests it lists, pinned at `9f4ce64458`.
- At the base, for names and shapes only: `crates/deep-canvas-physics/src/nav.rs`,
  the deep-physics runner's `runner/nav.rs`, `crates/deep-canvas-sandbox/src/layouts.rs` (`NAV1_DOC`),
  `crates/deep-canvas-scene3d/src/terrain.rs`, `crates/deep-canvas-physics/src/doc/character.rs`,
  `crates/deep-canvas/src/columns.rs`, `crates/deep-logic/src/lib.rs` (`bake`), `packages/hub/src/jobs.ts`
  (`run`, `exportTo`), `packages/jobs/asset-tools/{deepbuild.json,index.ts,mesh/serve.mjs}`,
  `packages/jobs/unwrap/tool/unwrap.mjs` (how a tool reads its plant), `scripts/lane-x86.mjs`, and the suites
  `2009`, `3263`, `3263-redraft-ac4`, `4401`, `532`, `533`, `1910`, `3569`, `2014`, `182`.

## Run it

```sh
npm ci && npm run build --workspaces
export PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 DEEP_LEASE_WAIT=90 \
  scripts/lease npx vitest run --root tests/acceptance/183 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/183/tsconfig.json
```

The files build what they drive through the helpers they import: `deep-physics` (#2009's helper), `deep-logic` and
this suite's WebAssembly assembler (#532's helper), and for `ac05-stale.test.ts` a hub with `deep-hook` (#3569's
helper; `packages/cli/dist` must be built). The navigate tool runs by Node. The folder runs alone (`lane.json`):
`ac11-budget.test.ts` is timed, and `ac05-stale.test.ts` starts a real hub. Every process is the helpers' own,
stopped by PID; nothing leaves 127.0.0.1; no model is called.

Linux x86_64 bytes (criteria 6 and 9) are read from a `deep job export` folder made on a Linux x86_64 hub, named by
`DEEP_183_X64_LINUX_EXPORT`. Each run writes the jobs that hub must run to `$TMPDIR/deep-183-proof/`
(`<name>.params.json`, `<name>.from.json`: run each with `deep_job {op: run, kind: navigate, params, inputs: [{name:
from, path}]}` there, then `deep job export`). Without that folder those two tests are `INCONCLUSIVE`, never PASS.

## The surface under test

The issue and the design name the kind `navigate`, its params and the graph `nav.graph@1` (header, nodes, links as
`NAV1_DOC` lays them out), `nav.reach` with `graph`, `world | plate`, `starts`, `goals`, `paths`, `overlay`, `at`,
`walker`, its `pairs` and `crossings`, `deep_job`, and the logic item's `assets`. **Where they leave a name or shape
open, this job chose the one below; the implementer builds to it**, or a dispute goes to a blind redraft.

1. **The tool.** `packages/jobs/asset-tools/index.ts` registers the kind `navigate` and exactly one tool for it,
   `deep.registerJobTool('navigate', {tool, run: {dir, entry}, qualification: {same_bytes: true, triples:
   ['arm64-darwin', 'x64-linux']}, …})`. The tests import `index.ts`, read that registration and run
   `node <asset-tools>/<dir>/<entry>` themselves with the tool protocol of `mesh/serve.mjs`: stdin
   `{"params": {...}, "inputs": {"from": base64}}`, stdout `{"outputs": {...}}` (or `{"refused"}`), with
   `DEEP_TARGET_TRIPLE` set. The one input is `from`: a `physics.world@1` document's JSON (a world) or a `plate@1`
   item's JSON with `params.terrain` (a terrain plate). Params: `{form?: "grid" | "mesh" (mesh), capsule: {radius,
   height}, climb, slope?, cell?, bounds?, water?: {level}, classes?: [{name, slope, climb, depth: [min, max],
   slope_cost}]}`. Output `graph`, a `nav.graph@1`; with `classes`, one output `graph.<class name>` a class.
2. **The grid's cells.** Cell `(cell_x, cell_y)` is the square `[cell_x·cell, (cell_x+1)·cell) ×
   [cell_y·cell, (cell_y+1)·cell)` in world x and z (y is up), from the world's or plate's own origin; a node is a
   walkable cell, its point the cell's centre at its floor. Links are directed `a → b`; a walk link is written both
   ways, as nav.reach's search reads them at the base.
3. **`deep_job`.** `{op: "run", kind: "navigate", tool, params: <JSON text>, inputs: [{name: "from", path}]}`
   answers `status: done`, `outputs.graph.sha256` and a receipt with `key` and `cache`. Its key is computed from the
   static shapes alone (a moved dynamic body keeps it).
4. **nav.reach** is `deep-physics`'s call `reach`, one JSON line, extending #3263's:
   `{"call": "reach", "world": World | "plate": plate@1 item, "graph"?: base64, "starts": [point], "goals": [point],
   "paths"?: ["<logic>.<array>"], "overlay"?: "<logic>.<array>", "at"?: [step], "walker"?: body ID,
   "bake"?: {"steps", "ranges"}}`. `bake` is the two fields of `deep-logic`'s `bake` reply, passed as they come;
   nav.reach reads the arrays from them through the core's column view. Reply:
   `{"ok": true, "kind": "nav.reach", "verdict", "failures": [...], "result": {"pairs": [{start, goal, step,
   reachable, nearest}], "crossings": [{array, step, segment, point, hit}]}, "ms": number}`; a pair's failure holds
   `start`, `goal`, `nearest` (a node index) and `step` with an overlay; `ms` is the check's own time. A missing
   graph, or paths with no bake: `verdict: "BLOCKED"`. A stale graph (`code` naming `stale`), an overlay of the wrong
   length, or a graph the walker can't use: `ok: false` (or `verdict: "FAIL"`) with both values in the reply.
5. **The walker** is a `character` body of the world (#182): capsule radius 0.25 m, half height 0.6 m, `offset`
   0.01 m, `slope_limit` 45, `step.height` 0.3 or 0.35 m.
6. **The logic items** are `deep-logic` pieces (#532's helper) whose programs this suite assembles: they name the
   graph in `assets` and write their paths as `vec3` arrays, their overlay as an `i32` array of the graph's node
   count. The paths come from this suite's own grid search over the graph, run when the fixture is made, and the
   program writes them; the search doesn't run inside the program (see Deviations).

## Plants

The navigate tool reads `DEEP_183_PLANT`, as `unwrap.mjs` reads `DEEP_1911_PLANT`:

| Plant | Criterion | The wrong program | Failed when |
|---|---|---|---|
| `skip_erosion` | 2, 4 | erodes nothing: every walkable voxel top is a node whatever its distance to a wall or drop | the gap holds walkable cells for radius 0.3 m (`the 0.5 m gap`); AC4's path through it fails the sweep, naming the segment and a gap wall |
| `skip_climb` | 2 | links neighbouring walkable cells and counts them connected for the erosion whatever the rise between their floors | a link rises past the climb at `the 0.4 m ledge` |
| `skip_slope` | 2 | marks every voxel top walkable whatever its slope | `the 50° ramp` holds walkable cells |
| `raster_list_order_strict` | 10 | rasterizes shapes in list order and keeps a voxel only where a shape spans it strictly inside, so a voxel on a boundary shared by two shapes takes the first-listed one's floor or none | the level listed in reverse ID order, or with its floor split, bakes another graph, naming a cell |
| `land_mask_all_classes` | 13 | bakes every class with the land class's slope, climb and depth mask | the hover graph doesn't cross the lake, naming `hover`, and the hover's stored path fails nav.reach at the segment where it leaves that graph |

The planted searches of criteria 3 and 8 (a corner cut, a search that ignores the overlay) are this suite's own logic
programs, not the implementer's.

## Criteria and tests

| AC | ID | File | What it checks |
|---|---|---|---|
| 1 | `#183.78ab093b` | `ac01-level.test.ts` (2) | the level passes nav.reach from the start to its three goals; with the gate walled off, one failure naming the start, the third goal and a node nearest it among those a search from the start reaches |
| 2 | `#183.e4e9939c` | `ac02-fixtures.test.ts` (4), `oracle-upstream-filters.test.ts` (1) | no node in the gap for r 0.3, nav.reach through it for r 0.2; 0.3 m risers linked, no link past the climb at the 0.4 m ledge; nodes on the 30° ramp, none on the 50°; each of `skip_erosion`, `skip_climb`, `skip_slope` fails naming its fixture; the ported upstream cases |
| 3 | `#183.158906d3` | `ac03-search.test.ts` (2) | the item's paths pass; the corner-cut path fails with one crossing naming the array, the step it was written, the cut segment and the first point off the graph |
| 4 | `#183.97f3ad34` | `ac04-sweep.test.ts` (1) | under `skip_erosion` the gap joins its sides, the path's every point is on that graph, and nav.reach fails on the sweep naming segment 0 and a gap wall |
| 5 | `#183.2cdf92d0` | `ac05-stale.test.ts` (1) | through deep_job: rerun a hit with the same key and bytes; moved crate keeps key and graph and still passes; moved wall changes key and source; nav.reach refuses the old graph naming both hashes |
| 6 | `#183.d80fe168` | `ac06-triples.test.ts` (1) | the tool's claim names both triples; both forms baked here, twice the same bytes; the Linux x86_64 export holds the same bytes, else INCONCLUSIVE |
| 7 | `#183.6385cd43` | `ac07-blocked.test.ts` (1) | no graph: BLOCKED; paths with no bake: BLOCKED, with it PASS; a start inside a wall fails naming it |
| 8 | `#183.0f21ebc3` | `ac08-overlay.test.ts` (3) | gate blocked from step 600: one failure at step 600 naming the third goal and a nearest node, every pair reachable at 599; the overlay-blind path fails at step 600 naming the gate segment; an overlay one short refused naming both lengths |
| 9 | `#183.005ad3a8` | `ac09-terrain.test.ts` (2) | links up the east face rising 0.5 m, none to the north face, nav.reach up the east face; one changed sample changes the source and the old graph is refused naming both; the Linux x86_64 bytes, else INCONCLUSIVE |
| 10 | `#183.0b7baaf2` | `ac10-order.test.ts` (2), `oracle-upstream-filters.test.ts` | reverse ID order and the split floor give the authored graph's hash, seams within the voxel height; `raster_list_order_strict` changes it, naming a cell |
| 11 | `#183.5cbcc2ce` | `ac11-budget.test.ts` (2) | the 2,000-shape bake: mesh form under 1 MiB, CPU time no more than wall time, under 10 s; nav.reach over 10 × 10 pairs and 10 paths under 200 ms by its own `ms` |
| 12 | `#183.8896d8c0` | `ac12-walker.test.ts` (1) | the walker with a 0.3 m step refused naming 0.35 and 0.3; with 0.35 m passes |
| 13 | `#183.467142ed` | `ac13-classes.test.ts` (2) | land through the pass only, all-terrain over the ridge, hover across the lake, ship only at 2 m or deeper, nav.reach per class; `land_mask_all_classes` fails naming `hover` and the segment |

## The fixtures (`level.ts`)

Metres, y up. **The level:** a 12 × 12 m floor (top y 0); 2 m walls 0.2 m thick: the west wall (x 4, z 0–9, the
corridor past its end at z 9–12), the east wall with a 1.5 m gate (z 9.5–11) into the east room; two gap walls at
z 5 leaving the 0.5 m gap x 5.8–6.3 into a north alcove; a stair (0.3, 0.6, 0.9 m) up to a platform; a 0.4 m ledge
block; 30° and 50° ramps (rotated slabs) and a table 1.2 m up in the alcove; a dynamic crate. Start (1.05, 0, 1.05);
goals in the middle room, on the platform, and in the east room (10.05, 0, 2.05). Twins: the gate plugged; the west
wall moved 0.5 m; the crate moved; shapes in reverse ID order; the floor as four 6 × 6 m boxes; a walker added.
**The faces plate:** 16 × 16 m at 1 m, `0.5·max(0, x−2) + max(0, −z−2)` (north is −z), and the same with one sample
(−5, 5) raised 0.25 m. **The class plate:** 128 × 128 m at 1 m: a lake 3 m deep at the centre (radius 20 m), a 40°
ridge 8 m high at x 30 with a 20° pass 3 m high at z 34–46; water level 0; classes land (27°, depth ≤ 0.5 m),
all_terrain (54°, ≤ 0.5 m, climb 1 m), hover (27°, any depth), ship (depth ≥ 2 m). **The budget level:** 50 × 50 m,
a floor and 1,999 pillars 0.2 m square, a third 0.2 m high and the rest 2 m.

## Gates

A missing tool, a reply without a field read, a refusal: a failed test naming it. The Linux x86_64 bytes absent:
`INCONCLUSIVE:` thrown, never PASS. Timings: one reading is printed with the load; off a fit reference Mac
(#3569's `environmentProblem`) the test is skipped reading `INCONCLUSIVE`; on one, five readings are judged by
#3569's `judge`. The merge base has no navigate job, so there's nothing to compare there.

## Deviations, disclosed

- **AC10's split floor and the source.** The criterion asks for the same graph by hash for the split floor; the
  header holds the hash of the static shapes, so the source must be one that four abutting boxes of the same top
  share with the one box (such as a hash of the voxelized static geometry), or this part is disputed.
- **AC3's search** is this suite's grid search over the baked graph, run when the fixture is made; the logic item
  names the graph in its assets and writes the result. nav.reach sees only the item's stored paths either way.
- **AC11's "no work per frame"** for a piece naming a graph isn't measured here: a logic item's assets are copied
  once before its start function (#532's data assets), and this suite adds no frame reading.
- **"On one core"** is read as the bake's CPU time no more than its wall time, from `/usr/bin/time -p`.
- **Ported upstream cases** (`oracle-upstream-filters.test.ts`): low obstacles within the climb walkable, over it
  not, ledge edges unwalkable, a low-hanging obstacle unwalkable beneath, open floor unchanged, walkable under the
  slope limit and not over it, and rasterized tops within half a cell. The upstream case that a slope equal to the
  limit is unwalkable isn't ported: the design says walkable "at most `slope`".
