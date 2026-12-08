# Acceptance tests for #479: Volumes — data volumes with a window, a ramp, slices and maximum intensity

Written first, blind, from issue #479 (its opening, Scope, five acceptance criteria, Proof and Depends on), the design it
links (`node scripts/design-section.mjs --issue 479`: Volumes, and Volume `volume@1` in `docs/canvas-primitives.md`,
whose data fields and Semantics it leads to) and base commit `2787cb642` (`2787cb642b3f55a39f4645175727422ecc9b3b4a`), by
a job that never saw an implementation of #479, any other worktree, branch, stash or pull request. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- At the base: `tests/acceptance/478/` (conventions, `deep-gpu run`, `view3d`, the taste call), `crates/deep-canvas-scene3d/src/volume.rs`
  (the base already parses a data volume's fields and draws none), `crates/deep-scene3d-render/src/volumes.rs`,
  `crates/deep-gpu-layer/src/view3d_args.rs` (`assets`, the `linear` target), `crates/deep-canvas-scene3d/src/look.rs`
  (exposure), `packages/jobs/import/README.md`, `index.ts` and `tilemap/tilemap.mjs` (a tool's entry and its one-line
  answer), and `tests/acceptance/2388/README.md` for how a suite reaches a tool's planted reader.

## Run them

```sh
npm ci --ignore-scripts
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/479 --no-file-parallelism --testTimeout=1800000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/479/tsconfig.json
```

The first GPU file of a run builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to
a folder named by the run's process, which the later files reuse; a later run clears the folders of runs that ended. The
GPU files draw on macOS's Metal device; off macOS they fail with a message starting `INCONCLUSIVE:`. The import files
need only Node. The lane is in `lane.json`.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s (computed with its `readIssue`): the first 8 hex digits of SHA-256 of the
criterion's text, trimmed, white space collapsed. Each test's name starts `AC<n> #479.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC1 `#479.fbfeaf33` | `ac1-data-volume.test.ts` | The 64³ u8 grid of 51, 0.64 m a side, window [0, 102], ramp opacity 0 → 0.1: (white − black) ÷ (bare white − bare black) on the `linear` target at the centre pixel is 0.95^64 within 1% per channel at 96 and at 192 steps; the slice z = 0 through a 65 × 16 × 16 f32 grid rising 0 → 1 along x shows, at the centre pixel (x = 0.5), the OKLab midpoint of `cold` and `warm` within 1 code value on the final, tone map none; frame 12 at 4 fps has one pixel hash played and sought while `items/scan/params/window/1` sweeps 102 → 255 over 4 s (and differs from frame 0); a 16³ f32 grid in [0, 1] with window [100, 2000] is refused `volume.window` naming `scan`, the window and the range [0, 1]. Plants: uncorrected opacity (96 and 192 differ), sRGB ramp (misses the midpoint), unmeasured window (not refused) |
| AC2 `#479.dd848f9f` | `ac2-maximum-intensity.test.ts` | Two 8³ cubes (x, y 28–35; z 12–19 and 44–51) of 200 and 100 in a 64³ u8 grid, window [0, 255], ramp `cold` → `warm` at opacity 1, `mode: max`, black backdrop: pixel (100, 100) of 201 × 201 from (0, 0, −2) is the ramp's OKLab color at 200 ÷ 255 within 1 code value at 96 and 192 steps, either cube in front; with 100 in front and the camera at (0, 0, −0.5), fov 60, pixel (114, 100) is the color at 100 ÷ 255. Plants: the mean fails at (100, 100); the first value above a threshold fails at (100, 100) swapped |
| AC3 `#479.62425007` | `ac3-nrrd.test.ts` | A gzip big-endian u16 NRRD, 64³ at 0.5 × 0.5 × 1 mm: dims [64, 64, 64], dtype u16, size [0.032, 0.032, 0.064] m, and grid voxel (10, 20, 30) equal to the file's 38280; the planted reader fails naming `voxel (10, 20, 30)`. An NRRD of sizes 64 257 64 is refused naming `axis 1` and `257` |
| AC4 `#479.12633b46` | `ac4-openvdb.test.ts` | An OpenVDB file (version 224, one `Tree_float_5_4_3` grid `density`, `UniformScaleTranslateMap` of voxel 0.25 m translated to (12, 3, −7)) holding a sphere of radius 16 voxels centred at index (0, 0, 0): the dense grid's voxels above 0.5 number 4⁄3·π·16³ within 1%, and their mean world position lies within 0.125 m of (12, 3, −7); the planted convert fails naming the grid `density` |
| AC5 `#479.0c03f681` | `ac5-taste.test.ts` | Writes the two screenshots (The taste call) and reads `TASTE.json`: absent or on other SHA-256s INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes |

## Assumed surfaces

The issue and the design name the fields and behaviors; these calls, outputs and reports are this job's choices, the
most natural extensions of the base's `deep-gpu run` / `view3d` and its import tools. The implementer provides exactly these.

1. **Fields as the design spells them**: `volume@1` with `params.kind: "data"`, `grid` (SHA-256 of the raw voxels, x fastest, then y, then z, little-endian), `dims`, `dtype`, `size` (m), `window`, `ramp: [{at, role, opacity}]`, `steps`, `slice_planes: [{normal, offset}]`, `mode: "composite" | "max"`, placed by `at.pos` (the box's centre). The voxel (i, j, k) lies at item-space ((i + 0.5) ÷ dims − 0.5) × size on each axis, so a smaller k is nearer a camera at −z looking +z.
2. **The grid's bytes** come to `view3d` through the base's `assets: {<sha256>: <file path>}` field.
3. **The `linear` target** (`targets: ["linear"]`, f32 RGBA, the base's) holds the frame with the data volume composited over what's behind it.
4. **The final** (`targets: ["final"]`) under a look with `tone_map: "none"` and exposure −log2(1.2) (linear scale 1) shows a ramp role's color, a slice's and a maximum-intensity value's, as the role's sRGB code values.
5. **Refusal of an empty window** is the `view3d` reply `{code: "volume.window", item, window: [lo, hi], range: [least, greatest], …}`, the design's issue `volume.window {item, window, range}`, with the measured range in the grid's own units.
6. **Channels** reach the window as `items/<id>/params/window/<0|1>`.
7. **Import tools** in `packages/jobs/import`, each registered for the kind `import` and run here by its entry with `node`, one JSON line on stdin `{"params": {...}, "inputs": {"file": "<base64>"}}` and one line out, `{"outputs": {<name>: "<base64>"}}` or `{"refused": "<code>: <text>"}`, as the base's tile map tool answers:
   - `packages/jobs/import/nrrd/nrrd.mjs`, params `{from: "nrrd"}`: outputs `grid` (the voxels as a data volume's grid: little-endian, x fastest, in the file's dtype) and `report` (JSON `{dims: [x, y, z], dtype: "u8" | "u16" | "f32", size: [x, y, z] m}`, `size` the voxel spacing from `space directions`, read in mm, times the dims). An axis over 256 is refused with text naming `axis <its 0-based index in sizes>` and its size.
   - `packages/jobs/import/vdb/vdb.mjs`, params `{from: "vdb", grid: <name>}`, the pinned convert inside it: outputs `grid` (f32, little-endian, x fastest, over the grid's active voxels' bounds) and `report` (JSON `{grid: <name>, dims, dtype: "f32", size: [x, y, z] m, center: [x, y, z] m}`, the box a data volume of that grid is drawn in, in world units through the grid's transform).
8. **Planted programs**. The GPU layer's through `deep-gpu run --planted <name>` (`Planted` in `crates/deep-gpu-layer/src/main.rs`); the tools' through **`DEEP_479_PLANT=<name>`** in the tool's environment, which only these tests set. At the base each GPU name is refused (`bad_input`) and neither tool exists.

| Name | Reached by | The wrong program | Criterion | Its failure names |
|---|---|---|---|---|
| `data_march_uncorrected_opacity` | `--planted` | each step applies the ramp's opacity as it is, not 1 − (1 − opacity)^(step ÷ voxel) | AC1 | "at 96 and 192 steps" |
| `data_ramp_in_srgb` | `--planted` | the ramp interpolates its roles' colors in sRGB | AC1 | the OKLab midpoint missed |
| `data_window_unmeasured` | `--planted` | the check refuses only a window whose lo isn't below hi, never measuring the grid | AC1 | the window not refused |
| `data_max_mean_along_ray` | `--planted` | `mode: max` draws the mean windowed value along the ray | AC2 | pixel (100, 100) |
| `data_max_first_above_threshold` | `--planted` | `mode: max` draws the first windowed value above a threshold along the ray | AC2 | pixel (100, 100), swapped |
| `nrrd_ignores_byte_order` | `DEEP_479_PLANT` | the NRRD reader reads every sample little-endian whatever `endian` says | AC3 | voxel (10, 20, 30) |
| `vdb_ignores_transform` | `DEEP_479_PLANT` | the convert writes the box in index space, ignoring the grid's transform | AC4 | the grid `density` |

AC5 names no wrong program.

## Readings where the issue leaves a choice

- **"Passes 0.95^64 of the background … as the difference between its frames over a white and a black backdrop"**: the backdrop is the sky, `top` = `low` = 1 (white) or 0 (black), no ambient; the share is (volume over white − volume over black) ÷ (bare white − bare black) per channel at the centre pixel of a 65 × 65 view from (0, 0, −2), fov 30. "Within 1%" is relative. A planted march's "different results at 96 and 192 steps" is a share differing by more than 1% between them.
- **"A blue and a yellow"**: the look's roles `cold` (`#1f4fd6`) and `warm` (`#f2c40c`), whose OKLab midpoint [134, 149, 161] lies 48 code values from their sRGB one.
- **"A slice through the center of a grid that rises linearly from 0 to 1 along x"**: f32 dims [65, 16, 16], voxel i holding i ÷ 64, window [0, 1], the slice `{normal: [0, 0, 1], offset: 0}` seen face on, the ramp's opacity 0 at both ends so only the slice draws; x = 0.5 is the centre pixel.
- **"While a channel sweeps the window"**: the constant grid over white, the window's hi from 102 to 255 over 4 s; "the frame at t" is frame 12 at 4 fps, played from 0 and sought.
- **"An f32 grid whose values lie in [0, 1]"**: 16³, (x + y + z) ÷ 45, holding 0 and 1, so the measured range is [0, 1].
- **"A ray that meets only it, beside the 200 cube's silhouette"**: pixel (114, 100) from (0, 0, −0.5), fov 60, 201 × 201: it crosses the 100 cube 2.5–3 cm off its axis, inside its trilinear plateau, and passes the 200 cube 5 cm off, outside its footprint.
- **"Naming the pixel"**: the failure line names `(x, y)`, as a planted program's failure in #478 names its pixel.
- **The NRRD value**: voxel (x, y, z) holds (7x + 131y + 1031z + 0x1234) mod 65536, 38280 (0x9588) at (10, 20, 30), 34965 byte-swapped.
- **"An OpenVDB density sphere of radius 16 voxels"**: voxel value clamp((16 − r) ÷ 2 + 0.5, 0, 1), r the index distance from (0, 0, 0), active where above 0, so above 0.5 exactly where r < 16 (17,071 voxels, 0.5% under 4⁄3·π·16³). The file is written by `vdbSphere` in `helpers.ts`, uncompressed (per-grid compression 0), as OpenVDB's own writer lays out a float tree; no OpenVDB reader was on this machine to read it back, so its bytes are checked only by this job's own walk of them. **"Centred at the grid transform's world position"**: the transform's translation, where index (0, 0, 0) lies; the centre is the mean world position of the voxels above 0.5, within half a voxel (0.125 m) by distance.
- **"Refused, naming the axis and its size"**: the axis by its 0-based place on the `sizes` line, `axis 1`, and `257`.
- **The screenshots' place**: written to `docs/evidence/479/` at run time.

## The taste call

`ac5-taste.test.ts` writes, each a byte copy of the renderer's final target at 640 × 360 from (1.1, 0.8, −1.4) looking at the
centre, tone map none: `constant-grid.png` (AC1's constant grid over a dark gray backdrop) and `two-cube-max.png` (AC2's
two cubes, 200 in front, `mode: max`, 96 steps). The owner's answer is recorded in `tests/acceptance/479/TASTE.json`:

```json
{"issue": 479, "criterion": "#479.0c03f681", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"constant-grid.png": sha256, "two-cube-max.png": sha256}, "note"?: string}
```

## Fixtures

None on disk: every grid, NRRD, OpenVDB file and document is made in `helpers.ts` and the test files at run time.
