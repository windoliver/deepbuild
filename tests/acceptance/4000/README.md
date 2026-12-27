# Acceptance tests for #4000: Sparse 8³ brick volume asset format and intake validation (volume.sparse@1)

Written first, blind, from issue #4000 (its Scope, Fields, design line, four acceptance criteria and Proof), its umbrella
#3993, the next part #4001 (out of scope) and #479 (the convert it updates), the design it links (`node
scripts/design-section.mjs --issue 4000`: Volume `volume@1` in `docs/canvas-primitives.md`, with Asset job: imports) and
base commit `0f03ae920f` (`0f03ae920f68d5e3a0c2de2ceb5d355d9043df9e`), by a job that never saw an implementation of #4000,
any other worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## Assumed surfaces

The issue names the fields, the codes and the behaviors; these calls, outputs and the byte layout are this job's choices,
the most natural extension of the base's `vdb-convert` tool. The implementer provides exactly these.

1. **One tool, its entry `packages/jobs/import/vdb/vdb.mjs`**, run as the base runs it: `node <that path>` with its folder
   as the working folder and an environment of only `PATH` and `HOME` (and the plant variable). One JSON line on stdin,
   `{"params": {...}, "inputs": {"file": "<base64>"}}`, one line out, `{"outputs": {"grid": "<base64>", "report":
   "<base64>"}}` or `{"refused": "<code>: <text>"}`, exit 0 either way.
2. **Convert to sparse:** params `{"from": "vdb", "grid": <name>, "layout": "volume.sparse@1", "max_bytes": <integer>}` with
   the OpenVDB file as `file`. `grid` is the asset's bytes (3). Without `layout` the tool answers #479's dense grid as it
   does today, its 256-voxel axis limit with it; with it, an axis may hold up to 1,024. `max_bytes` left out takes a default
   of the tool's own, which no test reads. The report is JSON `{grid, layout: "volume.sparse@1", dims, dtype: "f16", size,
   center, brick_count, bytes, max_bytes}`, `size` and `center` in m as the dense report's are, for the box of `dims`; no
   test reads it past its being there.
   - The asset's box is the grid's active bounds widened outward to multiples of 8 in index space, so a leaf of the tree is
     one brick. Voxel (0, 0, 0) of the asset is the box's low corner.
   - A brick is occupied when the tree holds an active voxel or an active tile in it, and no other brick is stored. An
     occupied brick's 512 voxels are the tree's values there, an inactive voxel's included. An absent brick reads 0.
   - A voxel is stored as the half float nearest its f32 value (ties to even). A value that is NaN, infinite or past what a
     half float holds (it would round to infinity) is refused with `volume.sparse_invalid`.
3. **The `volume.sparse@1` bytes**, all little-endian, no padding but what is named:

   | Offset | Type | Field |
   |---|---|---|
   | 0 | 8 ASCII bytes | the magic `VOLSPAR1` |
   | 8 | 3 × u16 | `dims`, x, y, z, each 1 to 1,024 |
   | 14 | u16 | `brick_size`, 8 |
   | 16 | u32 | `brick_count` |
   | 20 | u32 | 0 |
   | 24 | u64 | `max_bytes`, the cap the asset was made under |
   | 32 | M bytes | `occupancy_bits` |
   | 32 + M | `brick_count` × 1,024 bytes | `bricks`: 512 half floats (IEEE 754 binary16) a brick |
   | 32 + M + 1,024 × `brick_count` | `brick_count` × 8 bytes | `majorants`: `[min, max]`, two f32 a brick |

   - The coarse grid holds C = ⌈`dims` ÷ 8⌉ cells on each axis. Cell (cx, cy, cz) is number n = cx + Cx × (cy + Cy × cz),
     and its bit is bit (n mod 8), least significant first, of byte ⌊n ÷ 8⌋ of `occupancy_bits`, which is bit (n mod 32) of
     little-endian u32 word ⌊n ÷ 32⌋. M is 4 × ⌈Cx × Cy × Cz ÷ 32⌉, whole u32 words, the bits past the last cell 0.
   - `bricks` and `majorants` hold the occupied cells in ascending n: a brick's index in the pool is the number of set bits
     below its own, so there is no index table. An out-of-range brick index is a set bit past the last cell, or a set
     bit whose index isn't below `brick_count`; the number of set bits equals `brick_count`.
   - Voxel (x, y, z) of a brick, each 0 to 7, is its half float number x + 8 × (y + 8 × z): x fastest, then y, then z, as
     every grid here (the file's own leaves are z fastest).
   - A brick's `[min, max]` are the least and greatest of its 512 stored half floats, each widened exactly to f32.
   - The asset's length is 32 + M + 1,032 × `brick_count` bytes, no more and no fewer.
4. **Intake of an asset that already exists**, the crafted ones here: the same tool with params `{"from":
   "volume.sparse@1"}` and the asset's bytes as `file`. An asset that holds answers `outputs` with `grid` the same bytes and a
   `report`; one that doesn't is refused. The cap is the header's own `max_bytes`.
5. **The refusals**, each `{"refused": "<code>: <text>"}`:
   - `volume.sparse_cap: <text>`, the text naming both sizes in bytes as plain decimal digits with no separators: the
     length the asset has or would have (3's formula) and `max_bytes`. A length equal to `max_bytes` isn't over it.
   - `volume.sparse_invalid: <text>` for anything else wrong with the asset: a non-finite voxel, an out-of-range brick
     index, a majorant that isn't its brick's `[min, max]` exactly, a wrong length, magic, `brick_size` or `dims`.
   - The cap is held first, before the pool is allocated or read: at intake from the header's `dims` and `brick_count`
     alone, so an asset over its cap is refused with `volume.sparse_cap` even when its file ends before its bricks; and in
     the convert from the tree's topology alone (its leaf masks and tiles), so a file cut where its leaf buffers start is
     still refused with `volume.sparse_cap`.
6. **Planted wrong programs** through **`DEEP_4000_PLANT=<name>`** in the tool's environment, which only these tests set. A
   planted convert still answers `outputs`; it doesn't refuse its own asset.

   | Name | The wrong program | Criterion | Its failure names |
   |---|---|---|---|
   | `sparse_global_majorant` | the packer computes one majorant over the whole grid (it may state it in the report) and writes zeros for every brick's `[min, max]` | AC2, AC4 | a brick and its majorant 0 |
   | `sparse_cap_after_pool` | both the convert and the intake read the whole brick pool into memory first and hold the cap after it | AC3 | the refusal that isn't `volume.sparse_cap` |

## What was read

At the base: `tests/acceptance/479/` and `tests/acceptance/479-redraft-ac4/` (the conventions, the convert's call and the
OpenVDB fixture's layout), `packages/jobs/import/vdb/` (the reader, its limits and refusals), `packages/jobs/import/index.ts`
and `README.md` (the tool's params and outputs), and the headers of `geo.grid@1` and `static.shapes@1` for how an asset
of this repo opens.

## Run them

```sh
npm ci --ignore-scripts
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/4000 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4000/tsconfig.json
```

Node only: no build, no GPU. The folder has no `lane.json`, so it runs in the ordinary lane.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed. Each test's name starts `AC<n> #4000.<id>`.

| ID | File | What it asserts |
|---|---|---|
| AC1 `#4000.600ee0c7` | `ac1-convert.test.ts` | The 512³ fixture (below), 9.995% of its voxels occupied, converts to an asset under 20% of the dense grid's bytes whose occupancy bits are exactly the 29,101 bricks that hold an occupied voxel, and whose every stored voxel is within half a half-float step of the field's f32 value there. First, on bytes this suite crafts: its own right asset of the 64³ fixture passes; one half float a step off fails naming the voxel; an asset as large as the dense grid fails naming its bytes |
| AC2 `#4000.d3314881` | `ac2-majorants.test.ts` | Every brick of the converted 64³ fixture (293 of them) stores exactly the least and greatest of its 512 stored voxels. A crafted asset of four bricks is taken in unchanged; the same asset with one majorant at 1.74 where one voxel holds 1.75, and the same asset with a NaN voxel its majorant doesn't show, are each refused with `volume.sparse_invalid` |
| AC3 `#4000.95e5b9cc` | `ac3-cap.test.ts` | The crafted asset whose `max_bytes` is its own length (4,164) is taken in; at one byte less it is refused with `volume.sparse_cap` naming 4164 and 4163. A 1,024³ asset of 2,097,152 bricks whose file ends before its bricks is refused naming 2164523040 and 67108864. The 512³ OpenVDB file cut where its leaf buffers start, under a `max_bytes` of 1 MiB, is refused naming 30065032 and 1048576. `sparse_cap_after_pool` fails both of the last two |
| AC4 `#4000.2e9810cb` | `ac4-global-majorant.test.ts` | `sparse_global_majorant` converts the 64³ fixture with every voxel right and fails criterion 2's check at every brick, `brick 0 stores the majorant 0`. The same asset as this suite crafts it fails that check too, and intake refuses it with `volume.sparse_invalid` |

The planted programs are in `twins.json` and in part 6 of the assumed surfaces. AC1 names no wrong program, so it lists
none, and its checks are held to the wrong bytes above instead. AC2's is the one its twin criterion AC4 plants.

## Readings where the issue leaves a choice

- **"512³ sparse sphere/plume fixture (10% occupied)"**: 512 × 512 × 512 voxels from index (−256, 0, 128), so the grid
  crosses index 0 and each axis starts elsewhere. An occupied voxel is an active one: a sphere of radius 147.4 voxels
  about (250.3, 262.7, 241.1) and one lone active voxel at each of two opposite corners, which hold the bounds to 512³.
  That is 9.995% of the voxels, in 29,101 of 262,144 bricks. Within 130 voxels of the centre the density is 9.7 and
  each whole brick there is an active tile, as a pruned tree keeps it; from there it falls to about 1% of its peak at the
  rim, times a weave of (7x + 131y + 1031z) mod 1024, so a swapped axis or order misses at once. Values run from about
  0.006 to 12.
- **"Under 20% of the equivalent dense grid's bytes"**: the dense grid of the same dims and the same voxel type, half
  floats: 268,435,456 bytes, so under 53,687,091. #479's dense grid is f32 and twice as large, so this is the stricter
  reading. The right asset is 30,065,032 bytes, 11.2%.
- **"Within half-float tolerance"**: a half float has 11 significant bits. For a value v with 2^e ≤ |v| < 2^(e+1), the
  half floats around it are 2^(e−10) apart, and below 2^−14 they are 2^−24 apart (e = −14). The nearest one is never
  farther than half that step, so the bound is 2^(e−11), taken voxel by voxel from the f32 value: 2^−8 at 9.7, 2^−25 at 0.
  An inactive voxel of a stored brick is held the same way, to the 0 the file holds there.
- **"Every brick's stored `majorant` equals `max(brick_voxels)` exactly"**: over the 512 half floats as stored, each
  widened to f32, compared with no tolerance. The scope's exact `[min, max]` is held for the least too.
- **"Understates one voxel by 0.01"**: the brick's one voxel of 1.75 (every other is under 1.5) under a stored max of 1.74.
- **"Contains a NaN voxel"**: 0x7e00 at another voxel, the majorant left at 1.75, so a check that only compares voxels
  with the majorant passes it and fails here.
- **"Refused before allocating the brick pool"**: an allocation can't be seen from outside, so the file ends before its
  bricks. A program that reads its pool before it holds the cap meets the missing bytes first and answers something other
  than `volume.sparse_cap`.
- **"Naming both sizes"**: the asset's length and `max_bytes`, both in bytes, as digits.
- **"One global majorant and writes zeros"**: the global one goes nowhere in the asset, which has no field for it.

## Not held here

The scope's other refusals, an out-of-range brick index and an infinite voxel, a cap past what one answer line holds, and how
much memory a convert takes: no criterion names them. No dense 512³ grid is ever made, on either side of a line.

## What has run

- **Not run: the suite**, on the base or against a right program. No test grant came in 20 minutes, and it isn't run
  without one. `BASE-FAILURE.txt` says so, with the failure the base's source leads each test to, read and not shown.
- **Run, on `helpers.ts` alone** (a second, no tool started): the asset this suite packs for the 64³ fixture passes its own
  voxel and majorant checks, the sizes and counts above are its output, and the base's reader read the 64³ file (Fixtures).
- The folder typechecks.

## Fixtures

None on disk: every OpenVDB file and asset is made by `helpers.ts` at run time. The OpenVDB files are laid out as
`tests/acceptance/479-redraft-ac4/README.md` gives the format, with active tiles in the lower internal nodes. The base's own
reader read the 64³ file back to the dims, centre and count of occupied voxels the field gives (86,178), so the writer is
checked by a program that isn't this suite's.
