# #195.c9dd6e81, redrafted blind against #2387's amended index (draft b)

Criterion: "atlas.pack packs 40 fixture sprites of 16 px into a 512 px atlas with a 1 px extruded padding and a name index, byte for byte the same on macOS arm64 and Linux x86_64, and a rerun is a cache hit; an atlas tile set draws the tile the index names door_open; and a planted packer that leaves the padding empty fails its own padding check, naming the first tile". Its ID, `#195.` plus the first 8 hex of the SHA-256 of the trimmed, whitespace-collapsed text, was computed here as `c9dd6e81`.

Read as #2387's Scope amends it: every index atlas.pack writes records `atlas`, the SHA-256 of its image, and without `keep` the atlas bytes are #195's.

## What was read

- Issues #195 and #2387 (live), AGENTS.md, `node scripts/design-section.mjs --issue 2387` (Asset job: pixel kinds with #195's As built, Pack: pixel@1, Mark set: atlas tiles, Check input: pixel kinds).
- At the base cf269a7496: `packages/jobs/asset-tools/index.ts`, `pixel/run-atlas.mjs`, `pixel/common.mjs`, `check/pixel.mjs` (`paddingHolds`), `packages/hub/src/jobs.ts` (the receipt's `cache`), `docs/evidence/195/same-bytes.json`, and the helpers of `tests/acceptance/1653`, `467`, `2385`, `1910`, `154` and `1832/README.md` for surfaces and the twin format.
- Nothing under `tests/acceptance/195/` or another `195-redraft-*` folder, no other branch, worktree, stash, PR or later commit.

## Fixtures

40 sprites of 16 × 16 made in `helpers.ts`: `door_open` and `sprite_00` … `sprite_38`, each with an inside color of its own and edge pixels that vary along the edge, so an extruded ring is checked pixel by pixel.

## Tests and twins

| File | Test | Surface | Twin |
|---|---|---|---|
| pack.test.ts | packs 40 sprites … 512 px RGBA8 atlas in name order, each edge extruded …, a name index recording the atlas image's hash | `run-atlas.mjs` run by Node as the hub runs it (JSON on stdin) | `atlas_padding_not_extruded`, `atlas_cells_shifted` |
| pack.test.ts | two runs in separate processes under different locales and time zones give the same atlas and index bytes, the atlas being #195's bytes | same | `atlas_bytes_vary` |
| padding.test.ts | the packer's atlas passes atlas.pack.padding, and its index records the image's hash | the plug-in's registered check `atlas.pack.padding` through its entry `index.ts` | `atlas_padding_not_extruded` |
| padding.test.ts | a planted packer that leaves the padding empty fails atlas.pack.padding naming the first tile, door_open | `DEEP_195_PLANT=atlas_padding_empty`, the program's own plant | the plant itself |
| draw.test.ts | an atlas tile set whose row takes the number the index gives door_open draws door_open's pixels and no other tile's | `deep-canvas-render check` and `raster` (cargo) | `atlas_cells_shifted` |
| cache.test.ts | a rerun of the same atlas.pack through deep_job is a cache hit with the same atlas and index | a hub (`deep hub run`), `deep install packages/jobs/asset-tools`, `deep mcp`'s `deep_job` | `job_never_reuses` |

Twins (line form, `twins/<name>/lines.json`, each `find` once at the base):

- `atlas_padding_not_extruded`: `run-atlas.mjs` writes no padding ring.
- `atlas_bytes_vary`: `run-atlas.mjs` fills the atlas with random bytes before placing tiles, so two runs differ.
- `atlas_cells_shifted`: `common.mjs`'s layout puts number k in cell k + 1, so the index's number for door_open draws its neighbour.
- `job_never_reuses`: `packages/hub/src/jobs.ts` never takes the cached result.

Byte sameness across targets: one machine can't run Linux x86_64, so the test compares two runs in separate processes and pins the atlas to `5a6d85fd…a1ab`, the hash the base's packer (#195's, qualified for the same bytes on arm64-darwin and x64-linux in `docs/evidence/195/same-bytes.json`) gives for these fixtures. The two-machine comparison stays the lane's.

The index's numbers are read from `index.tiles` when the index holds that object, else from its whole-number entries, since #2387 names the index's added fields but not whether the names stay at its top level.
