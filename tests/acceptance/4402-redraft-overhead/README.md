# Blind redraft of #4402's AC1 after the owner's Dec 15 call: the loader's own peak above the meshes it returns

Written from issue #4402 as it stands on Dec 15 (its body, AC1 as amended, its one comment), the two design sections it
links (canvas primitives: The cost model, "Cold, warm and while authoring" and `heavy.scene`; technical design: Scenes,
physics and the canvas core), printed by `node scripts/design-section.mjs --issue 4402`, base commit `b4a7767487`
(main) and the first blind draft `tests/acceptance/4402/`, by a job that never saw an implementation; none existed.
The implementing agent doesn't edit these files (AGENTS.md, Proof).

The owner amended AC1, so its ID moved from `#4402.ba33b592` to `#4402.81bf0b35` (the first 8 hex of the SHA-256 of
the trimmed, space-collapsed text, as `scripts/proof-change.mjs` `criterionId` reads it). This folder carries all of
AC1 under the new ID. AC2 `#4402.f426aab9` and AC3 `#4402.c5b701b9` are unchanged and stay in `../4402/`.

## What was read

AGENTS.md; the issue and its comment; the design sections; `../4402/` whole (README, `ac1-heavy-load.test.mjs`,
`helpers.mjs`, `measure.mjs`, `glb.rs`, `probe/main.rs`, `lane.json`, `BASE-FAILURE.txt`); at the base:
`crates/deep-canvas-scene3d/src/geom.rs` (`Mesh` and its buffers, `vertex`, `tri`, `part`), `attrs.rs` (`Typed`,
`Attribute`), `gltf.rs` (`mesh`, which fills `positions`, `normals`, `indices`, `faces`, a part `primitive.<n>`, `uv0`
and, when the file has them, `tangents`, `lods` and colour `attributes`); `scripts/benchmark.mjs` (`judgeLimit`,
`offReference`, `fingerprint`, `idleMark`, `idleSince`); `scripts/proof-change.mjs` (`criterionId`);
`scripts/lanes-lists.mjs` (lane files) and `scripts/alone-lint.mjs`.

## What each test checks

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| AC1 `#4402.81bf0b35` | `ac1-heavy-load.test.mjs`, "reading each 50,451-vertex GLB makes at most 64 more fresh heap allocations than reading its 12-vertex twin: none per vertex" | `gltf::mesh`, through `probe/main.rs count` | As the first draft: heavy.scene's eight GLBs (`../4402/glb.rs` `grid(k, HEAVY)`, 250 × 200 quads, 50,451 vertices, 100,000 triangles each) and each one's 12-triangle twin; a counting global allocator counts fresh allocations on every thread while `gltf::mesh` reads each: the heavy read makes at most 64 more than its twin. |
| AC1 | same file, "reading each GLB makes no allocation the size of the file or of its binary chunk: no full-buffer clone" | same | As the first draft: during each heavy read, no allocation or growth to the file's length or the binary chunk's (2,814,432 bytes), up to 64 bytes over. |
| AC1 | same file, "a cold load of the eight GLBs in a fresh process takes at most a fifth of the merge base's p50 time, and its peak resident memory above the eight meshes it returns at most a quarter of the merge base's, in each of five runs on the reference Mac" | `probe/main.rs load`, built on this checkout and on the merge base, each in its own target dir | Time as the first draft: under a `timed` grant, a warm-up and five runs of three fresh-process loads a side, alternating; each run's change p50 over base p50, `judgeLimit` against 1/5. Memory: each load's peak resident growth (`ru_maxrss` after the loads less before) less the element bytes of the eight `geom::Mesh` it returns and holds; each run's change p50 over base p50 of that, `judgeLimit` against 1/4. Every load reads 8 files, 403,608 vertices and 800,000 triangles. |

## What replaces what

| First draft | This redraft | What changed |
|---|---|---|
| `../4402/ac1-heavy-load.test.mjs`, its three tests under `#4402.ba33b592` | `ac1-heavy-load.test.mjs`, three tests under `#4402.81bf0b35` | The two allocation tests: the ID only, their checks unchanged. The cold-load test: time unchanged; memory is the loader's own, peak growth less the meshes' element bytes, in place of the whole peak growth. |
| `../4402/probe/main.rs` | `probe/main.rs` | `load` also prints `mesh_bytes`; `check`, AC3's, left out. `count` and `write` as written there. |
| `../4402/measure.mjs` | `measure.mjs` | The resident ratio is of each load's `loader_peak_bytes - mesh_bytes`. |
| `../4402/helpers.mjs` `builtProbe`, `measured` | `helpers.mjs` | This folder's probe, built under `target/acceptance-4402-redraft-overhead/` (or `CARGO_TARGET_DIR`), the merge base's tree and each side's probe with their own target dir. |
| `../4402/lane.json` | `lane.json` | This folder alone, for its one timed file. |

Imported unchanged: `../4402/helpers.mjs` (`granted`, `mergeBase`, `git`, `probeRun`, `probeReading`, `judged`,
`scratch`, `lastJson`, the shapes) and `../4402/glb.rs`. `../4402/` itself isn't modified; retiring its AC1 file in
`scripts/lanes-lists.mjs` is the coordinator's.

## Readings where the amended text leaves a choice

- **"the loader's own peak RSS, above the meshes it returns".** For each fresh-process load: its peak resident growth,
  read as the first draft does (`getrusage`'s `ru_maxrss` after the eight loads less before them), less the bytes the
  eight returned `geom::Mesh` hold. The p50 a side is of that difference, load by load, not a difference of p50s.
- **"the bytes those meshes hold".** Element bytes, not capacities: length × element size (`size_of_val` of the slice)
  of every per-element buffer `geom::Mesh` has at the base: `positions`, `normals`, `indices`, `faces`, `uv0`, `uv1`,
  `tangents`, `weak`, each part's and closed part's triangle list, each `attributes`, `face_attributes` and `typed`
  attribute's values, each LOD's indices, and `cage`. A Vec's unused capacity is never written, so never resident.
  `size_of_val` reads whatever element type the change gives a field, so an f32 field counts 4 bytes a number.
- **What isn't counted as the meshes'.** The JSON and scalar maps (`outputs`, `true_shape`, `anchors`, `values`) and
  the optional baked tables (`sway`, `terrain`, `horizon`, `chunk`, `cycle`): a GLB load leaves them empty at the base.
  A buffer the change adds to `geom::Mesh` in a new field isn't counted either, since the probe can name only the
  base's fields: it reads as the loader's own, against the change, never for it.
- **The owner's 41.8 MB.** At the base each heavy mesh holds `positions` and `normals` of 50,451 × 24 bytes, `uv0` of
  50,451 × 16, `indices` of 300,000 × 4, and `faces` and the part `primitive.0` of 100,000 × 4 each: 5,228,864 bytes,
  41,830,912 for the eight, the owner's figure (`BASE-FAILURE.txt` has the run's reading).
- **Unchanged from the first draft.** heavy.scene's eight grids and their twins; "inside gltf.rs" as `gltf::mesh`
  whole; fresh allocations as `alloc` and `alloc_zeroed`; a full-buffer clone as an allocation within 64 bytes over the
  file's or the chunk's length; a cold load as a fresh process reading the eight files from the OS cache and keeping
  every mesh; "by >= 5x p50" and "by >= 4x" as each run's change p50 over base p50 of three loads a side, `judgeLimit`
  against 1/5 and 1/4 on five runs after a warm-up, INCONCLUSIVE off a reference Mac or loaded, a run's idle cores
  with the probe's own CPU added back; the merge base's loader from `git archive` of its tree, all but `docs/`.

## Planted twins

None beyond the base. The base is the wrong program for the per-vertex count (about three allocations a vertex), for
the time and for the loader's own memory: a change that is the base reads about 1.0 on both and FAILs. The full-buffer
clone check passes at the base, as the issue's comment and the first draft's record say; it guards that half against a
regression. A planted right program, or a wrong one that shrinks only the meshes, would need an implementation of the
change, which this job doesn't have.

## Not tested

Bytes held by a field the change adds to `geom::Mesh` (above); the meshes' resident bytes read from the OS rather than
counted; a second process or the content store; the loader's other entries (`import`, `primitives`, `frame`,
`uv_sets`, `probe`). AC2 and AC3 are in `../4402/`.

## Run it

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  node --test --test-reporter=spec tests/acceptance/4402-redraft-overhead/ac1-heavy-load.test.mjs
```

The file builds `probe/main.rs` with `../4402/glb.rs` beside it, in release, through `scripts/lease` under a build
grant (`--wait 60`): on this checkout under `target/acceptance-4402-redraft-overhead/probe-change/target`, and on the
merge base's tree, unpacked to `target/acceptance-4402-redraft-overhead/base-<sha>`, under `.../probe-base/target`.
It takes its readings under a `timed` grant through `measure.mjs`. A grant that doesn't come fails the test with
`INCONCLUSIVE: no … grant`, never a pass. `lane.json` runs the folder alone. `BASE-FAILURE.txt` holds the run at the
base.
