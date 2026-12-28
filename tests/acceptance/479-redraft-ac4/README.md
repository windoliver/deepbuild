# Blind redraft of #479's AC4: an OpenVDB density sphere converts to a dense grid

Written blind from issue #479 (its Scope and criterion 4), the design section it links
(`node scripts/design-section.mjs --issue 479`, Volumes), Volume `volume@1` in `docs/canvas-primitives.md`, the
first draft's facts as the redraft's brief gave them, public OpenVDB source files, and base commit `2ccf66799`
(Merge pull request #4998), by a job that never saw an implementation of #479, the first draft's files, any other
worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof). It
replaces the first draft's AC4 test; the first draft's other files stand.

## Why a redraft

The first draft's fixture writer wrote the grid's `UniformScaleTranslateMap` as two Vec3d (the translation, then the
voxel scale) and went on to the tree. OpenVDB writes that map as `ScaleTranslateMap` does (`openvdb/math/Maps.h`,
`ScaleTranslateMap::read` and `write`): six Vec3d of three little-endian f64 each, `mTranslation`, `mScaleValues`,
`mVoxelSize`, `mScaleValuesInverse`, `mInvScaleSqr` and `mInvTwiceScale`. So the first draft's file wasn't a valid
OpenVDB file, and a reader that follows the format misread it. This fixture writes the whole map, and the rest of the
file as the library lays it out.

## Run it

```sh
npm ci --ignore-scripts
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/479-redraft-ac4 --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/479-redraft-ac4/tsconfig.json
```

Node only: no build, no GPU. The folder has no `lane.json`, so it runs in the ordinary lane. A lane file may only
take the shape `{ "alone": true, "why": … }` (`docs/parallel-proof.md`, `scripts/proof-guard.mjs`), and
`lanes.mjs` runs any folder that holds one alone, so a lane file can't say "not alone".

## Criterion to test

| ID | File | What it asserts |
|---|---|---|
| AC4 `#479.12633b46` | `ac4-vdb-sphere.test.ts` | The convert turns the sphere file's grid `density` into a dense f32 grid whose count of voxels above 0.5 lies within 1% of 4⁄3·π·16³ = 17,157.3 and whose voxels above 0.5 have a mean world position within half a voxel (0.125 m) of the grid transform's world position (12, 3, −7). With `DEEP_479_PLANT=vdb_ignores_transform` a failure starts `grid density: the centre of the voxels above 0.5 is` |

The ID is the first 8 hex of the SHA-256 of the criterion's text, trimmed with white space collapsed
(`scripts/proof-change.mjs`), recomputed here: `12633b46`.

## Assumed surfaces

These are the first draft's, which the implementation follows:

- **Tool:** `packages/jobs/import/vdb/vdb.mjs`, run as `node <that path>` with its folder as the working folder and
  an environment of only `PATH` and `HOME` (and the plant variable). Stdin is one JSON line,
  `{"params": {"from": "vdb", "grid": "<name>"}, "inputs": {"file": "<base64 of the .vdb>"}}`. Stdout is one line,
  `{"outputs": {"grid": "<base64>", "report": "<base64>"}}` or `{"refused": "<code>: <text>"}`.
- **`grid`:** f32 little-endian, x fastest, then y, then z, a dense grid over the grid's active voxels' bounds.
- **`report`:** JSON `{grid, dims: [x, y, z], dtype: "f32", size: [x, y, z] (m), center: [x, y, z] (m)}`, the box a data
  volume of that grid is drawn in, in world units through the grid's transform. Voxel (i, j, k) lies at
  center + ((i + 0.5) ÷ dims − 0.5) × size on each axis.
- **Plant:** `DEEP_479_PLANT=vdb_ignores_transform` in the tool's environment: the convert writes the box in index
  space, ignoring the grid's transform.

## The fixture

`vdbSphere()` in `helpers.ts` writes the file in memory, 1,419,574 bytes, in OpenVDB's layout as its public source
gives it (`io/Archive.cc` `writeHeader`, `write` and `writeGrid`; `io/GridDescriptor.cc`; `MetaMap.cc`, `Metadata.h`;
`math/Transform.cc`, `math/Maps.h`; `tree/Tree.h`, `tree/RootNode.h`, `tree/InternalNode.h`, `tree/LeafNode.h`;
`io/Compression.h`; `util/NodeMasks.h`; `util/Name.h`), all little-endian:

- **Header:** magic `0x56444220` as i64, file format version 224 (u32), library version 8.1 (two u32), a `1` byte for
  "has grid offsets", no compression byte (dropped from version 222 on), a 36-character ASCII UUID.
- **File metadata:** a count, then one `creator` string entry (name, type name, u32 size, value).
- **Grids:** count 1, then the descriptor: unique name `density`, type `Tree_float_5_4_3`, an empty instance parent
  (each a u32-length string), and the grid, block and end positions (three i64), patched once the grid is written.
- **Grid:** per-grid compression u32 0 (none); grid metadata in name order (`class` "fog volume", `file_bbox_max`,
  `file_bbox_min`, `file_compression` "none", `file_voxel_count`, `is_saved_as_half_float` false, `name` "density");
  the transform, the string `UniformScaleTranslateMap` then the six Vec3d: translation (12, 3, −7), scale 0.25, voxel
  size 0.25, inverse scale 4, inverse scale squared 16, inverse twice scale 2.
- **Topology:** buffer count i32 1; root background f32 0, 0 tiles, 8 children (the sphere straddles index 0 on each
  axis) in `Coord` order, each its origin (3 i32) then a 32³ internal node: child mask, value mask (4096 bytes each),
  values flag 6 (`NO_MASK_AND_ALL_VALS`, as `writeCompressedValues` writes with no compression) and 32,768 f32 tile
  values, then its 16³ children in offset order (masks of 512 bytes, flag 6, 4,096 f32), then each leaf's 64-byte
  value mask.
- **Buffers,** at the block position: each leaf in the same depth-first order, its value mask again, flag 6 and its
  512 f32 values. Offsets put x slowest and z fastest at every level.
- **The sphere:** centre at index (0, 0, 0), voxel value clamp((16 − r) ÷ 2 + 0.5, 0, 1) with r the index distance,
  active where above 0, background 0 elsewhere. 76 leaves, 20,377 active voxels, active bounds −16 to 16 on each axis.

## Checking the bytes

No OpenVDB library or tool is installed on this Mac, and none was installed. So the writer's bytes were checked by this
job's own walk of them, a separate reader written from the same source files: it read the header, the file metadata,
the descriptor (grid position just after it, end position at the file's end), the grid's compression, metadata and
full map, the topology (it ends exactly at the block position, with root children sorted and every internal tile 0
and inactive) and the buffers (each leaf's mask equal to its topology mask, they end exactly at the end position),
decoding voxel positions with `offsetToLocalCoord`. It found 76 leaves, 20,377 active voxels in −16..16, every value
within 3·10⁻⁸ of the formula, 17,071 voxels above 0.5 (−0.50% from 17,157.3) and their mean world position
(12, 3, −7) exactly. That walk is not part of the suite.

## Readings where the issue leaves a choice

- **"Voxels above 0.5":** voxels of the dense grid whose f32 value is greater than 0.5. With the fixture's ramp that is
  r < 16 in index units; voxels at r = 16 hold exactly 0.5 and don't count.
- **"Centred at the grid transform's world position":** the mean world position of the voxels above 0.5, each placed
  through the report's box, against the transform's translation (12, 3, −7), where index (0, 0, 0) lands.
- **"Within half a voxel":** the Euclidean distance at most 0.125 m.
- **"Puts the centre at the origin":** in index space the sphere's centre is (0, 0, 0), about 14.2 m from
  (12, 3, −7), so the twin fails the centre line.
- **"Naming the grid":** each failure starts `grid density:`; the twin must fail the centre line, so a refusal or a
  malformed answer doesn't count as the twin's failure.

## Readings

- Base `2ccf66799`: the test fails because `packages/jobs/import/vdb/vdb.mjs` doesn't exist (`BASE-FAILURE.txt`).
- Not run: the test against a right convert and its planted twin. This job wrote a scratch convert of its own from the
  format to try that, but the run was cut off before it finished and left no result, so nothing here says the test
  passes a right program. The convert was deleted and isn't part of the suite.

## Fixtures

None on disk: the file is written in memory by `helpers.ts`.
