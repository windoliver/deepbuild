# Acceptance tests for #199: chunks streamed by view

Written blind, before any implementation, at base `c48d119468004d08eaaf6735a57409d79c4c85b2`.

## What was read

- The issue (#199), its 14 acceptance criteria and their order.
- `docs/technical-design.md`, "Chunks streamed by view"; `docs/canvas-primitives.md`, "Level of detail: chunks streamed by view", "Level of detail: levels by error", "Builder plate: terrain", "Asset job: imports", "Shape", "Marks in 3D", the budget class table and the camera's `fov` ("f is set so `fov` spans the frame's wider side").
- The base's test surfaces, for their shape only: `deep-gpu run` (`probe`, `view3d`), `deep-physics` (`check`), the hub's `deep_job`, and the earlier suites 2017, 2757, 1914, 289, 927, 2009, 1192 and 425.
- Not read: any other worktree, branch, pull request or session note.

The issue's oracle page (`doneright/oracles/issues/199.md` in DeepBuildAI/deepbuild) could not be read: GitHub answered 404 for the file and for the repository. So this suite has no `tests/acceptance/199-oracle/` lane; the oracle lane stays owed (BLOCKED with its one unblock ask, as the issue says) until someone who can read that page drafts it.

## How to run

```
npm run build --workspaces
npx vitest run tests/acceptance/199/<file>
```

Each file runs alone in its own vitest call (`lane.json`). Every file builds `deep-gpu` through `scripts/lease`; `ac6-terrain.test.ts` also builds `deep-physics`. The files that run jobs start a real hub from `packages/cli/dist/main.js` in a temp home and install `packages/jobs/engine` and `packages/jobs/import`.

Nothing was run here but `tsc` on this folder's `tsconfig.json`, the comment and wait ratchets and `twins-lint --listed`: no build, no vitest, no GPU. `BASE-FAILURE.txt` is read from the base's code, not observed.

| File | Criterion | Tag | Cost |
|---|---|---|---|
| `ac1-selection.test.ts` | 1 selection is the formula | `#199.57d22ae7` | fast |
| `ac2-flyover.test.ts` | 2 residency changes only settling; 3 canonical renders wait | `#199.b9188dbb`, `#199.1ed3aca0` | slow: builds the 64 km terrain, five 300-frame runs |
| `ac4-probe.test.ts` | 4 the probe; 5 the 65,537-row chunk; 7 chunks.error at the root; 12 the chain | `#199.e332f565`, `#199.02900429`, `#199.17da2a78`, `#199.d4badf3e` | fast |
| `ac5-points.test.ts` | 5 the 50M-point scan | `#199.02900429` | slow: writes and builds the scan |
| `ac6-terrain.test.ts` | 6 terrain; 11 no object-ID holes | `#199.150f8b20`, `#199.f75c3350` | slow: builds the terrain, 300 ID frames |
| `ac8-point-files.test.ts` | 8 LAS in US survey feet, PCD packed rgb | `#199.9273c52e` | fast |
| `ac9-tiles3d.test.ts` | 9 the 3D Tiles import | `#199.6164547a` | fast |
| `ac10-budgets.test.ts` | 10 budgets | `#199.ae76ad69` | timed and slow; for the reference Mac's preflight only |
| `ac12-stub-simplifier.test.ts` | 12 the stub simplifier | `#199.d4badf3e` | medium |
| `ac13-flight.test.ts` | 13 the scripted flight | `#199.d173b41d` | medium |
| `ac14-taste.test.ts` | 14 shown to you | `#199.b959f08e` | slowest: builds the terrain and the scan |

The slow files are in `lane.json`'s `slow` list. `ac14-taste.test.ts` may need more than the slow cap on a busy machine, since it builds both large fixtures.

## Fixtures

All are made at run time in temp folders the tests delete; none is on disk.

- Three-level tree (`trees.ts`): a 1,024 m square, the root (8 m, id 0), four quarters (4 m, ids 1 to 4) and sixteen leaves (2 m, ids 5 to 20), payload quads at y = 4.5, 1.5 and 0 m, so each level measures less than it declares. Five poses looking at the origin: `[0, 2000, 20000]`, `[0, 2000, 10000]`, `[0, 1000, 6800]`, `[5400, 1000, 4000]`, `[0, 500, 3000]`. The flight is ten steps a leg out and the same way back, 81 frames at 10 fps, each pose held by a key half a frame before its frame.
- 64 km heightmap (`fixtures.ts`): 16,385 × 16,385 samples at 4 m, a 16-bit PNG streamed from `h = 600 sin(x/3000) cos(z/2500) + 40 sin(x/180) cos(z/150) + 3 sin(x/23) cos(z/19)` over `range: [-700, 700]`, sample `[c, r]` at `x = −32768 + 4c`, `z = −32768 + 4r`. The flyover is 300 frames at 30 fps, 2 km up, from z = −20 km to +20 km and back, in the showpiece class; the ten sampled times are frames 15, 45, … 285.
- 50M-point scan: a binary PLY of 50,000,000 points 5 cm apart on a rolling surface about 354 m square.
- LAS 1.4, point format 6, with an OGC WKT record for NAD83 / Texas South Central (ftUS): 101 points 0.01 ft apart from easting 1,968,500 ft at northing 13,779,500 ft. PCD: binary, four points, point 2's `rgb` holding 0x00FF8000.
- Tilesets, served on 127.0.0.1: a root b3dm (64 m, with a base color map) over four level-1 b3dm tiles (16 m) inside a 500 m region about 40° N, 105° W, one level-1 tile 5 km east of it, and a 4 m tile under each level-1 tile; a twin of it whose tile `l1_1.b3dm` refines by ADD; and a root stating 1 m whose surface is 8 m from its one child's.

## Assumed surfaces

The issue and the design name the fields, the issue codes and the jobs. The rest below is this job's choice, in the shape of the base's surfaces. An implementer who needs another shape takes it to this job's blind redraft, not to an edit here.

1. A `chunks@1` tree is a JSON file by hash, `{layout: "chunks@1", payload, origin, root}`, chunks as the design gives them. A scene's coordinates are the tree's own; `origin` is where the tree's zero lies in the source.
2. Hand-written payloads are binary glTF: a mesh chunk a triangle primitive with `POSITION`, `NORMAL`, `TEXCOORD_0` and indices; a point chunk a `POINTS` primitive with `POSITION`, `COLOR_0` (u8, normalized) and `_SIZE`. Built point and mesh payloads are read back the same way.
3. `deep-gpu run`: `{call: "probe", files: {<sha>: <path>}, store}` answers `probes: [entry]`; a refused tree's entry (or one object in its `errors` or `issues`) carries `code`, `chunk` and, for `chunks.error`, `declared` and `measured`.
4. `view3d` takes `store`, and with `chunks: true` each frame carries `chunks: [{item, selected: [id], drawn: [id], points, decoded, decoded_unselected}]`; a frame reports `settling: true` while its selection isn't all resident, and `upload_bytes`, `select_ms` and `gpu_ms` with `timings: true`; the reply carries `upload_bytes_per_frame`. `settle: [frames]` in a live run redraws each listed frame until it is settled and gives `settle_draws`. A document's `residency: {bytes}` and `budget: {class}` are top-level. `ground_points` rows carry `chunk`. A tree the probe refuses, or an export missing a payload, answers no frames and `code`; the missing payload answers `{code: "chunk_missing", chunk, status: "BLOCKED"}`.
5. Items: `mesh.asset@1 {chunks}`, `plate@1 {terrain: {heights}}`, `mark.point@1 {chunks, size}`.
6. Jobs through the hub's `deep_job`: kind `chunks.build`, one tool, registered by `packages/jobs/engine` or `packages/jobs/import`, params `{source: "heightmap", range, spacing}`, `{source: "points"}` or `{source: "mesh"}`, one input named after the source, output `tree`. Kind `import`, a tool whose name starts `tiles3d`, params `{from: "tiles3d", tileset, region, error, max_bytes}`, output `tree`. A job held on an authority ask is allowed once and run again. Without PDAL the LAS tests skip, naming the platform.
7. Physics: `deep-physics` `{call: "check", scene, world}` refuses a `mesh {from: {item}}` shape on a chunked plate with an error that names the plate and says chunks.

## Planted wrong programs

`twins.json` lists them by criterion. `deep-gpu run --planted <name>`: `chunks_keep_previous_selection`, `chunks_settled_draws_ancestor`, `chunks_export_draws_parent`, `chunks_probe_trusts_declared`, `chunks_loader_never_cancels`. Job tools read `DEEP_199_PLANT` (set by the wrapper in `plant/`, as #289's): `feet_as_metres`, `absolute_f32`, `pcd_rgb_as_float`, `tiles3d_copies_geometric_error`, and the stub `simplifier_reports_half`, which is not a wrong program: the build must pass on it.

## How ambiguities were read

- "Projected at its nearest point": the error times the focal length in px (960 ÷ tan 30° at 1080p, `fov` across the wider side) over the straight-line distance from the eye to the nearest point of the chunk's bounds.
- "Keeps the chunks the previous frame selected": the test asks only that some frame of the flight back selects other chunks than the formula's, each failure naming a chunk.
- "Reports settling for longer": more frames reporting settling, counting the redraws at the ten sampled times, not wall time.
- The chain: the root (2.2 m) over a child (2.1 m) over a leaf (2.0 m), each parent 2 m from its child; `measured` may be the 2 m measured or more.
- Criterion 8's planted builds may fail by the job's own check or by this suite's reading of the built tree; either must name the unit or a point.
- Criterion 9's planted import may fail at the job or build a tree the probe refuses.
- Criterion 10: fixed limits judged by `judgeLimit` on five runs after a warm-up; the merge base's own readings are not taken here. The class's upload bytes per frame has no number in the design, so the test holds each frame to the limit the reply states.
- Criterion 6 allows 5 cm past the tile's error for the two 16-bit quantizations.
- Criterion 12's stub: the tree built on it must carry the honest build's errors and pass the probe.

## The taste call

`ac14-taste.test.ts` writes `terrain-flyover.png`, `scan.png`, `three-level.png` and `flyover.apng` into `target/acceptance/199/` and prints their SHA-256s. It then reads `tests/acceptance/199/TASTE.json`: `{issue: 199, criterion: "#199.b959f08e", verdict: "looks_right" | "looks_wrong", who, when, screenshots: {<name>: <sha256>}, note?}`. None, or one made on other pictures, is INCONCLUSIVE; `looks_wrong` fails. This job writes no TASTE.json.

## For the implementer

- `lane.json` marks the suite alone, `ac10-budgets.test.ts` timed and five files slow; no line elsewhere is needed unless `scripts/lanes.mjs` lists suites by hand.
- The planted programs above are reachable only as named.
