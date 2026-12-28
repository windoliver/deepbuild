# Blind redraft of #214's AC8 for #5376

Criterion `#214.6c64caae` (AC8): "A 128 × 256 Gray-Scott on a torus writes 32,768 colors a step, only changed chunks
upload, and seeking equals playing by hash". The ID is the first 8 hex digits of the SHA-256 of that text.

#5335 (ADR 0095) charges a scalar float instruction 6, 7, 11 or 15 fuel units, and #5367 (ADR 0096) an integer
multiply 2, a divide 7, a remainder 12 and a conversion 7. The first draft's Gray-Scott declared `budget.fuel` at the
10,000,000 cap and stepped several passes of 23 scalar float instructions a cell, so on these units its steps trap fuel.
This redraft keeps the named size, 128 × 256 cells and 32,768 colors written by logic each step, and chooses the work
a step does so that it fits its budget with room.

Drafted at base `2f4303fcdd2d14c30d3b4cdb4dc99be3d96e1e46` by a job that saw no other draft of #214's criteria.

## What was read

- Issue #5376's body and issue #214's body (not their comments, pull requests or other issues).
- The design sections both issues link: Logic: sandbox, Logic `logic@1`, Mesh from logic `mesh.logic@1`, Mesh from
  logic: skins and Array and table: column view in `docs/canvas-primitives.md`; Mesh from logic, Dogfooding and The
  logic module in `docs/technical-design.md`; ADR 0094, 0095 and 0096; `AGENTS.md`; `GLOSSARY.md`.
- Source, for the surface only: `crates/deep-gpu-layer` (`view3d.rs`, `view3d_args.rs`, `view3d/history.rs`'s
  frame order and seeks, `fed.rs`'s logic bake and `chunk_uploads`); `crates/deep-canvas-scene3d/src/logic_mesh.rs`;
  `crates/deep-scene3d-render/src/mesh.rs` (where a chunk upload is counted); `crates/deep-logic` (`bake`, the
  changed ranges and `handed`, the write layout, the budget fields); `crates/deep-canvas-sandbox/src/rewrite.rs`
  (the fuel units).
- Other suites, for conventions only: `537/` (view3d documents, the look, logic programs), `531/` (`deep-logic bake`),
  `212-redraft-3975/` and `546-redraft-3442-table/` (redraft layout, `DEEP_BIN_DIR`), `4913/` and `896/` (twins in
  line form). `tests/acceptance/544/wat`, #544's assembler, is built and run, read only.

## The surface

`deep-gpu run`'s `view3d` call, which runs the document's logic item from step 0 in the call, draws each frame of the
scene on the GPU at 60 frames a second, applies `seeks`, and with `counts` reports each frame's `chunk_uploads`, the
chunks of each `mesh.logic@1` item it uploaded. Every frame reports `pixel_hash`.

The document (`helpers.ts`, `torusScene`): a logic item `reaction` at 60 steps a second and a `mesh.logic@1` item
`torus` of 8 chunks, `max_vertices` 4,096 and `max_indices` 23,808, reading its `positions`, `normals`, `colors`,
`indices` and `counts`, lit by a sun under a sky, seen by a perspective camera at 640 × 360.

The program (`gray-scott.ts`, `grayScottText`), WebAssembly text in the logic subset:

- The 128 × 256 cells are a torus: 128 rows around the tube, 256 columns around the ring, each edge wrapping to the
  opposite one through ghost rows and columns refreshed after every pass. Chunk c holds columns 32c to 32c + 31, its
  vertex for row r and column j at index 32r + j, one vertex a cell, so `colors` holds 8 × 4,096 = 32,768 elements.
  `init` writes the positions, normals, indices and counts once; each chunk's last column of vertices lies on the next
  chunk's first, so the torus closes.
- Each step runs 4 passes of Gray-Scott (diffusion 0.2 and 0.1, feed 0.0545, kill 0.062, a 5-point Laplacian), two
  cells at a time in `f64x2` lanes, then writes all 32,768 colors: a cell's B, floored to one of 8 levels, picks its
  color, so a cell's color changes only when its level does.
- A 16 × 16 seed in chunk 3 grows: by step 599 the pattern spans about 68 of the 256 columns, over chunks 2 to 4.

## The expected values

`changedChunksByStep` steps the same Gray-Scott in JavaScript, whose numbers are the same IEEE-754 doubles with the
same operations in the same order as the program's lanes, and reads each step's levels in the program's element
order. A step's changed chunks are those its runs of changed colors cover, at most 64 runs with any more merged into
their span, as Array and table: column view hands them over. Frame 0 uploads every chunk. Over the 600 steps the sets
are: `[3]` at 186 steps, `[2, 3, 4]` at 342, `[2, 4]` at 21, none at 50; chunks 0, 1, 5, 6 and 7 never change after
frame 0.

## The tests

`ac8-gray-scott.test.ts`, one `deep-gpu run` with two `view3d` calls in `beforeAll`:

- `#214.6c64caae writes 32,768 colors a step, and each played frame uploads only the chunks whose colors that step
  changed`: frames 0 to 599 played straight with `counts`; each frame's `chunk_uploads` for `torus` equals the
  expected set for its step.
- `#214.6c64caae a frame reached by seeking forward and back draws the pixel hash the same frame draws played
  straight`: frames 0, 150 (a seek forward), 480 (forward), 90 (back), 91 (played on) and 599 (forward); each one's
  `pixel_hash` equals the played frame's.

Off macOS's Metal device, or when `view3d` answers `unsupported_platform` or `gpu_unavailable`, the file fails
`INCONCLUSIVE:`; a build that fails, `BLOCKED:`. Neither is a pass.

## The step's fuel

The logic item declares `budget.fuel` 8,000,000, under the 10,000,000 cap, and `budget.memory` 6 MiB.

Read on the base from the step records of `deep-logic`'s `bake` call over the same piece (the program, its writes and
its budget, 600 steps, no track): every step takes **6,678,025** fuel units, the same at each step since the program
branches on no cell's value. That leaves 1,321,975 units, about 17 % of the budget, as room. No step failed and the
bake reported no trap, `init` included.

The units are ADR 0094's for the `f64x2` lane work (2 a lane add, multiply or floor, 3 a splat, extract or replace,
1 the other lane instructions) and ADR 0096's for the address arithmetic; `memory.copy` of the ghost rows charges 1 a
byte. ADR 0095 charges a scalar `f64` add or multiply 6, so the redraft steps two cells at a time in lanes rather than
one at a time in scalar instructions.

## Twins

`twins.json` names two wrong programs for `#214.6c64caae`, each kept as its wrong lines in `twins/<name>/lines.json`:

- `chunks-rebuild-every-step`: `Held::frame` in `logic_mesh.rs` rebuilds every chunk at every step, so every frame
  uploads all 8 chunks. The first test fails, naming frames.
- `seek-skips-steps-between`: `Held::settle` applies only the frame's own step after a seek forward, so a chunk keeps
  colors from before the seek. The second test fails, naming the sought frames.

## How to run

At the base, `scripts/lease npm ci`, then:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/214-redraft-5376 --testTimeout=600000 --hookTimeout=7200000
node node_modules/typescript/bin/tsc -p tests/acceptance/214-redraft-5376/tsconfig.json
```

The file builds `deep-gpu` (or takes it from `DEEP_BIN_DIR`) and #544's assembler into
`target/acceptance-214-redraft-5376-wat`, both with cargo in this checkout's `target/`, so `lane.json` runs it alone.
`RUNS.txt` holds the run on the base and each twin's.
