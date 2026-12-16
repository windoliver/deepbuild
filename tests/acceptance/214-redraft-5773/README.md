# Blind redraft of #214's AC8 and AC9 for #5773

| Criterion | Text (its ID is the first 8 hex digits of the text's SHA-256) |
| --- | --- |
| `#214.6c64caae` (AC8) | "A 128 × 256 Gray-Scott on a torus writes 32,768 colors a step, only changed chunks upload, and seeking equals playing by hash" |
| `#214.1078bb7e` (AC9, taste) | "Shown to you: screenshots of the dug terrain with the tunnel in chunk 2, the 20 x 14 cloth banner and the Gray-Scott surface, taken by the check run from the renderer's own output, with a recording of the terrain being carved, are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it" |

#5365 (ADR 0100) charges a float lane `add`, `sub` or `mul` 6 fuel units and `floor` 7. The earlier drafts stepped
their Gray-Scott in `f64x2` lanes and trap fuel at step 0 on these units, so both criteria had no running test. This
redraft keeps the named size, a 128 × 256 torus whose logic item writes 32,768 colors every step, and chooses the work
a step does so that each step fits its `budget.fuel` with room.

Drafted at base `2de5f9c1ba` by a job that saw no other draft's expected values, fuel readings or taste call.

## What was read

- Issue #5773's body and issue #214's body (not their comments or pull requests).
- The design sections they link: Logic: sandbox, Mesh from logic `mesh.logic@1` and Mesh from logic: skins in
  `docs/canvas-primitives.md`, Array and table: column view's changed ranges there, and Mesh from logic and
  Dogfooding in `docs/technical-design.md`; ADR 0100; `AGENTS.md`.
- Source, for the surface only: `crates/deep-canvas-sandbox/src/rewrite.rs` (`vector_units`),
  `crates/deep-canvas-scene3d/src/logic_mesh.rs` (`Held::settle`, `Held::frame`, `built`),
  `crates/deep-logic/src/bake.rs` and `bake/read.rs` (the changed runs and `handed`), `crates/deep-gpu-layer`
  (`view3d_args.rs`, `view3d/history.rs`'s seeks, `fed.rs`'s `chunk_uploads`, `view3d.rs`'s `projected`) and
  `crates/deep-scene3d-render/src/mesh.rs`, where a chunk upload is counted.
- The retired drafts `214-redraft-5376/` and `214-redraft-5674/`, for their surfaces. Imported from
  `214-redraft-5674/` unchanged: the terrain and banner programs (`terrain.ts`, `banner.ts`), the PNG reader and
  recorder (`png.ts`) and the write layout helpers (`wat.ts`). Copied unchanged into `scenes.ts`: the look, the terrain
  and banner scenes and the picture call. `tests/acceptance/544/wat`, #544's assembler, is built and run, read only.

## The program

`gray-scott.ts` writes the WebAssembly text of the logic item `reaction` and steps the same model in JavaScript.

- The 128 × 256 cells are a torus, 128 rows around the tube and 256 columns around the ring; each field keeps a ghost
  row and column on each side, refreshed after every pass. Chunk c holds columns 32c to 32c + 31, its vertex for row r
  and column j at index 32r + j, so `colors` holds 8 × 4,096 = 32,768 elements. `init` writes the positions, normals,
  indices and counts once; each chunk's last column of vertices lies on the next chunk's first, so the torus closes.
- The Gray-Scott is in fixed point: A and B are whole numbers with 1 = 32,768, diffusion 0.2 and 0.1, feed 0.0545,
  kill 0.062, a 5-point Laplacian, each product shifted right by 15 and each result held between 0 and 1. It runs four
  cells at a time in `i32x4` lanes, where an add, shift, min or max charges 1 fuel unit and a multiply 2, so a step can
  run **4 passes**. Two 12 × 12 seeds, in chunks 1 and 4, grow.
- Each step then writes all 32,768 colors: a cell's B, shifted right by 11, picks one of 17 colors from a table, the
  bare surface's blue at level 0 and a warm ramp above it, so a color changes only when its level does.

## The expected values

`changedColorRunsByStep` steps the same integer Gray-Scott in JavaScript (`Math.imul` and `>>` are the lanes'
32-bit multiply and arithmetic shift, so every number is equal) and reads each step's levels in the program's element
order. A step's uploaded chunks are those its runs of changed colors cover, at most 64 runs with any more merged into
their span, as Array and table: column view hands them over (`handedRuns`, `chunksCovered`); frame 0 builds every
chunk. Over steps 1 to 599 the sets are `[0, 1, 4, 5]` at 338 steps, `[0, 1, 2, 3, 4, 5]` at 118, `[1, 4]` at 56,
`[0, 1, 4]` at 46, `[0, 1, 3, 4, 5]` at 36 and none at 5; chunks 6 and 7 never change after frame 0. At 268 steps more
than 64 runs change, and at 19 of them (266, 303, 314, 325, 382, 432, 442, 451, 455, 459, 463, 464, 465, 479, 480, 482,
485, 501 and 554) the merged span reaches chunk 2, or chunks 2 and 3, whose colors that step didn't change. Those
chunks upload too, as the column view's rule says (at most 64 ranges a step, any more merged into their span), so the
expected set is the chunks the handed ranges cover.

## The tests

| Criterion | File | Test | Replaces |
| --- | --- | --- | --- |
| `#214.6c64caae` | `ac8-gray-scott.test.ts` | `#214.6c64caae each played frame uploads exactly the chunks that its step's changed colors cover, of the 8 chunks of 4,096 colors` | `214-redraft-5376/ac8-gray-scott.test.ts`'s first test |
| `#214.6c64caae` | `ac8-gray-scott.test.ts` | `#214.6c64caae a frame reached by seeking forward or back draws the pixel hash it draws played straight` | `214-redraft-5376/ac8-gray-scott.test.ts`'s second test |
| `#214.1078bb7e` | `ac9-taste.test.ts` | `#214.1078bb7e the check run draws the tunnel in chunk 2, the 20 × 14 banner, the Gray-Scott torus and the terrain being carved from the renderer's own frames, and the recorded taste call on exactly those pictures says they look right` | `214-redraft-5674/ac9-taste.test.ts` |

`ac8-gray-scott.test.ts`: one `deep-gpu run` with two `view3d` calls at 640 × 360. Frames 0 to 599 played with
`counts`: each frame's `chunk_uploads` for `torus` equals its step's expected set. Frames 0, 420 (a seek forward), 75
(back), 76 (played on), 599 (forward) and 300 (back): the six draw six different pictures played straight, and each
sought frame's `pixel_hash` equals the played one's.

`ac9-taste.test.ts`: `deep-logic bake` steps each drawn program to its last drawn step, and none traps. `deep-gpu
run`'s `view3d` then draws, at 1280 × 720, the terrain at step 300, the banner at step 240 and the torus at step
900, and at 960 × 540 and 10 frames a second the terrain from lower down, frames 15 to 53 (steps 90 to 318). Before
the taste call the test reads what the pictures are of, never how they look: the recording's picture changes in each
frame the bore goes one slice deeper (frames 20 to 48) and in no other; a click at the bore's mouth, where `view3d`
projects it, picks `terrain#2` and hits more than 1 m behind chunk 2's face; each subject is in its frame, cut off at
no edge (each covers at least a set share of it: the terrain 25%, the banner 10%, the torus 20%); on the torus's
pixels the pattern's warm colors (red over blue by 48 of 255 or more) and the bare surface's blue (blue over red by 48
or more) each cover more than 15%. It writes the three PNGs and the APNG recording to the folder `DEEP_TASTE_OUT`
names, prints their SHA-256s, and reads `TASTE.json` in this folder.

Off macOS's GPU, `view3d` answering `unsupported_platform` or `gpu_unavailable` fails `INCONCLUSIVE:`; a build that
fails, `BLOCKED:`.

## The step's fuel

Read on the base from the step records of `deep-logic`'s `bake` call, the test's own `baked` (each program alone, its
writes and its budget, no track), at ADR 0100's units:

| Program | Most fuel a step takes | `budget.fuel` | Steps read |
| --- | --- | --- | --- |
| `reaction`, this Gray-Scott, 4 passes a step | **3,986,967**, the same at every step | 6,000,000 | 901 |
| `digger`, the terrain (`214-redraft-5674/terrain.ts`) | 2,272,875, at a step that carves | 10,000,000 | 319 |
| `cloth`, the banner (`214-redraft-5674/banner.ts`) | 5,389,219 | 10,000,000 | 241 |

The Gray-Scott step branches on no cell's value, so every step takes the same fuel: 2,013,033 units under its budget
(34% room) and 6,013,033 under the 10,000,000 cap. A probe baked 5 steps of it at `budget.fuel` 10,000,000 and read the
same 3,986,967. No program traps at any step it is drawn at, `init` included.

## The taste call

`TASTE.json` in this folder, written by whoever makes the call on the pictures the run printed, and by nobody else:

```json
{
  "issue": 214,
  "criterion": "#214.1078bb7e",
  "verdict": "looks_right",
  "who": "<name>",
  "when": "<ISO 8601 time>",
  "screenshots": {
    "terrain-tunnel.png": "<sha256 of the file's bytes>",
    "cloth-banner.png": "<sha256>",
    "gray-scott-torus.png": "<sha256>",
    "terrain-carving.apng": "<sha256>"
  },
  "note": "<what was seen>"
}
```

`verdict` is `looks_right` or `looks_wrong`. With no file, or one made on other pictures than the run drew, the test
fails `INCONCLUSIVE`; `looks_wrong` fails; `looks_right` on exactly these pictures passes. This job wrote no
`TASTE.json`.

## Twins

`twins.json` names one wrong program a criterion, each kept as its wrong lines in `twins/<name>/lines.json`:

- `changed-colors-rebuild-every-later-chunk` (`#214.6c64caae`): `Held::settle` in `logic_mesh.rs` marks every chunk
  from a changed range's first to the mesh's last, so a step that changes chunk 1's colors uploads chunks 1 to 7.
- `mesh-drops-its-colors` (`#214.1078bb7e`): `built` in `logic_mesh.rs` drops the `colors` array, so the torus draws
  its material's white and shows no pattern.

Each was built into this checkout's `target/` with its lines swapped in, then the file was put back byte for byte
(`git diff --quiet` clean). Run with the twin's `deep-gpu` and the base's `deep-logic`:

- `changed-colors-rebuild-every-later-chunk`: `ac8-gray-scott.test.ts`'s upload test fails, `594 frames upload other
  chunks than their step's changed colors cover`, first `frame 1: uploaded [1,2,3,4,5,6,7], its step changed the
  colors of [1,4]`. Its seek test still passes: the wrong uploads draw the same pictures.
- `mesh-drops-its-colors`: `ac9-taste.test.ts` fails before any taste call, `the Gray-Scott pattern's warm colors
  cover part of the torus's pixels: expected 0 to be greater than 0.15`. The terrain, recording, pick and banner
  checks before it pass: none of them reads a color.

## How to run

At the base, `scripts/lease npm ci`, then:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu --bin deep-logic
DEEP_BIN_DIR=target/debug DEEP_TASTE_OUT=<folder> node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/214-redraft-5773 --testTimeout=600000 --hookTimeout=7200000
node node_modules/typescript/bin/tsc -p tests/acceptance/214-redraft-5773/tsconfig.json
```

Without `DEEP_BIN_DIR` the files build `deep-gpu` and `deep-logic` themselves; they always build #544's assembler into
`target/acceptance-214-redraft-5773-wat`, so `lane.json` runs them alone. `RUNS.txt` holds the run on the base and
each twin's.
