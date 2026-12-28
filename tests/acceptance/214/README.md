# Acceptance tests for #214: meshes and skins from logic arrays

Written before any implementation existed, by a job that had issue #214 (its opening paragraph, Scope, both Fields
blocks, nine criteria, Proof line and Oracle line), the seven design sections it links and those they lean on, the
issues it names (for the words it cites), its Oracle page with the five upstream files that page pins, and the base
commit `58c845f6b` ("Merge pull request #3122"). It read no implementation, no other checkout, branch or pull request.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). The Oracle line's lane is `tests/acceptance/214-oracle/`.

## What was read

- `docs/canvas-primitives.md`: Mesh from logic `mesh.logic@1`; Mesh from logic: skins; Instance `instance@1`: logic
  columns; Physics output; Logic `logic@1`; Array and table: column view; Camera `camera@1` (`near, far: m = auto`);
  World and backend, Shape, Body; Check input and its loop kinds (`geometry.shading`'s result); Item and kind.
- `docs/technical-design.md`: Mesh from logic; The canvas core; How we know version 0 works. `docs/parallel-proof.md`:
  binaries for tests, a suite's own lane file, budget windows. `AGENTS.md`, `docs/adr/0001`.
- At the base, for call shapes only: `crates/deep-gpu-layer` (`main.rs`'s `Planted`, `view3d.rs` and `view3d/`,
  `fed.rs`, `physics.rs`, `axes.rs`'s `world`), `crates/deep-show` (`main.rs`'s calls and scenario `planted`,
  `frames.rs`'s `eval`, `physics.rs`), `crates/deep-canvas/src/columns.rs` and `camera.rs` (`screen_basis`),
  `crates/deep-canvas-scene3d` (`skin.rs`, `arrays.rs`, `hit.rs`, `spec.rs`), `crates/deep-canvas-physics/src/skin.rs`,
  `crates/deep-canvas-loop/src/lib.rs` (the shading result's fields), `crates/deep-logic` (`piece.rs`'s write types
  and budgets, `bake.rs`'s changed ranges), `scripts/benchmark.mjs`, `scripts/lanes-lists.mjs`,
  `benchmarks/canvas-world.mjs`; the suites `537/`, `537-oracle/`, `1383/`, `524/`, `1921/`, `405/`, `1935/`, `3507/`,
  `3530/`, `211/`.

Every expected value comes from the issue, the design or this suite's own models of its programs.

## Run them

```sh
npm ci && npm run build --workspaces   # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/214 <file> --testTimeout=600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/214
```

One file at a time. A file takes `deep-gpu` and `deep-show` from `DEEP_BIN_DIR` when the run sets it, else builds each
with `cargo build --locked --bin <name>` and copies it out of `target/`; it builds #544's assembler
(`tests/acceptance/544/wat`, read only) into `target/acceptance-214-wat/`. A binary that can't be had is `BLOCKED:`.
Off macOS, or where `view3d` answers `unsupported_platform` or `gpu_unavailable`, a test that draws is `INCONCLUSIVE:`.
Every test passes its own timeout. Temporary folders are `deep-214-*` under the system's temporary folder and are
removed; only `ac9-taste.test.ts` writes elsewhere, into `docs/evidence/214/`. `lane.json` runs the folder alone,
names `ac7-budget.test.ts` timed and `ac1-terrain.test.ts` and `ac9-taste.test.ts` slow (181 played frames; a bake of
600 steps and four pictures; both by estimate, since the base draws no mesh). PNG reading and writing, `PLAIN` and
`FILMIC` come from `../1383/helpers.ts` by import. At the base the whole suite takes about a minute.

## Programs and models

`programs.ts` holds each logic program as WebAssembly text; `models.ts` holds the same arithmetic in TypeScript, in
the same order of operations, so a model's f64s are the program's bit for bit. Each program exports `memory`, `init`,
`step`, `reads_at` (0) and `writes_at` (4096) and lays its write region out as the base's logic module does.

| Program | Writes | What it does |
|---|---|---|
| `dig` | `positions` vec3 × 65,536, `indices` i32 × 98,304, `counts` i32 × 8 | Four chunks of 32 × 32 × 32 cells of 0.5 m, side by side along x. Column (X, Z) is solid below `24 − ((X >> 3) + (Z >> 3) & 3) − pit` cells, `pit` 6 in an 8 × 8 pit per chunk. `init` meshes each chunk: a quad for every face between a solid cell and an empty one, four vertices a quad, none under the terrain. Step 120 meshes chunk 2 again with the tunnel X 76 to 83, Y 6 to 11, all of Z, carved. Chunks hold 14,752, 11,968, 11,968 and 14,752 vertices, chunk 2 15,168 once carved. `dig('index')` writes chunk 1's index 100 as its vertex count + 7 (11,975) at step 50; `dig('nan')` writes its vertex 100's y as NaN |
| `lift` | vec3 × 96, i32 × 144, i32 × 8 | Four 2 m boxes 4 m apart on the ground; step 200 adds 40 m to the y of chunk 3's 24 vertices |
| `cloth` | `positions` vec3 × 280 | A 20 × 14 lattice 0.1 m apart hung from its pinned top row at y = 3 m: each step a Verlet move under gravity and a gusting wind along z, then four passes over its 507 links; row-major, index = row × 20 + column |
| `grayScott(ONE_SPOT)` | `positions` vec3 × 32,768, `colors` quat × 32,768, `indices` i32 × 190,464, `counts` i32 × 16 | A 128 × 256 Gray-Scott field (Du 0.16, Dv 0.08, feed 0.035, kill 0.06) wrapped both ways, one iteration a step from one 6 × 6 spot in chunk 3, every color written every step as (min(1, 3v), max(0, 1 − u), 0.3 + 0.5u, 1). The torus (R 2 m, r 1 m) is 8 chunks of 128 × 32 vertices, a band of the major circle each. `MANY_SPOTS` starts from 32 spots, iterates to step 599 and writes its colors at step 600, for the taste picture |
| `sheet` | positions and `normals` vec3 × 24,000, i32 × 36,000, i32 × 4 | Two chunks of 3,000 quads, 12,000 vertices each; every step moves every vertex of chunk 1 |
| `idle` | as asked | Writes nothing: the refusals' arrays |

Proven before the base run, in scratch and not committed: the terrain model's faces are exactly those of a plain voxel
mesher over the same solid, carved and not; each program assembles, and run in node's WebAssembly its whole write
region equals its model's at sampled steps, byte for byte; on the base's `deep-show` a scene of each program and a
camera is presented with no issue, `eval` reads the model's `counts`, and no step traps (`logic.trap` shows for a
variant made to run out of fuel, and for none of these).

## The surface under test

The issue names fields, an issue code, upload counts, a bounds-pass count, picks and planted programs, but no call.
`deep-gpu run`'s `view3d` holds what a frame shows and counts; `deep-show run` holds the check, a frame's issues, the
physics bake and `geometry.shading`. **Everything below that the issue or the design doesn't give is this job's
choice, the smallest the criteria need; the implementer builds exactly these, or disputes them.**

### Documents

| Field | As written | Source |
|---|---|---|
| A mesh | `{kind: "mesh.logic@1", material: <material ID>, params: {logic, chunks, max_vertices, max_indices, positions, indices, counts, normals?, colors?}}`, each array a name of the logic item `logic` | the issue's Fields; `material` and `at` at item level, as on every item |
| `colors` | names a logic array declared `quat`: four f64, read as r, g, b, a | this job's: the logic module's write types (`bool, i32, f64, vec2, vec3, quat`) hold no vec4, so the suite's program runs at the base |
| A skin | `{kind: "mesh.logic@1", params: {skin: {logic, positions, item}}}`, `item` the ID of a `plate@1` | this job's: the design puts skins under `mesh.logic@1` and names no home for the field |
| The plate | `{kind: "plate@1", params: {grid: [19, 13], size: [1.9, 1.3], two_sided: true}}`, no `at`; vertex k is particle k mod 280 | #524's |

### `view3d`: what this suite adds

| Field | Meaning |
|---|---|
| Logic and seeks | as #537: frame n at 60 fps shows step n; the first frame of a call rebuilds and uploads every chunk |
| `counts`: `chunk_uploads` | `{"<mesh item>": [chunk, …]}`, ascending: the chunks the frame rebuilt and uploaded; `[]` when none |
| `counts`: `bounds_passes` | `{"<mesh item>": [chunk, …]}`: the chunks whose bounds the frame computed, one pass each; the count is the list's length |
| `timings`: `chunk_ms` | one number a frame: the wall time in ms the frame spent on meshes from logic (finding changed chunks, rebuilding, bounds, uploads); exactly 0 in a scene with no mesh from logic and in a frame that rebuilds none |
| Picks | a chunk is `<item>#<chunk>` in `clicks`; a hidden chunk gives no pick and no hit |
| `world: ["<plate>"]` | the skinned plate's vertices as the frame draws them (base field) |
| `--planted` | the four names below |

`project`, `clicks`, `capture` with `targets: ["final"]`, `pixel_hash`, `from`, `frames`, `seeks` stand as the base has them.

### `deep-show`: what this suite reads

- `deep_show` presents or refuses a document at check; a refusal carries an error, other than `unknown_kind` and
  `unknown_field`, whose fields or `what` name what the criterion says (counts as numbers, arrays by name).
- `eval` at a step's time returns, among `issues`, `mesh.out_of_range` with `item`, `chunk`, `index`, `value`, `step`
  on the issue or in its `actual`, at the first step of the excursion and not the step before; a NaN `value` is null
  or text. `eval`'s `paths` and `arrays` stand as the base has them.
- A scenario's `planted: "mesh_registers_collider"`.
- `verdict` on a claim whose check is `{kind: "geometry.shading", at_times: [flicks]}`: its requirement's `results`
  hold one row with `item: "<mesh item>"`, whose `triangles` and `welded_vertices` are those of every drawn chunk
  together at that time.

### Outside the binaries

- `benchmarks/budgets.json`: a task `{id: "mesh-logic-chunk", command: ["node", "benchmarks/canvas-world.mjs",
  "tests/acceptance/214/ac7-budget.test.ts"], targets: {chunk_12000_ms: 0.1}, criteria: ["#214.571429f4"], …}`, and
  that file in `benchmarks/canvas-world.mjs`'s list. This is the budgets table's own way of comparing with the merge
  base: the window measures the task on each commit against its merge base.

## Planted programs

| Name | Where | The wrong program | Test that fails on it, and what it names |
|---|---|---|---|
| `mesh_rebuilds_every_chunk` | `deep-gpu` | a mesh from logic rebuilds and uploads every chunk at every step, whatever changed; it draws the same pixels | ac1, third: `terrain: frame 120 records 4 in chunk_uploads` |
| `mesh_clamps_index` | `deep-gpu` | an index past its chunk's vertex count is clamped to the last vertex and the chunk draws and is hit; nothing else changes | ac2, third: `frame 50, chunk 1's terrace … picks terrain#1, not nothing` |
| `skin_reads_next_step` | `deep-gpu` | a skin draws its array as the step after the frame's left it, played or sought | ac4, third: `frame <n> (after a seek): vertex <k> …` |
| `mesh_registers_collider` | `deep-show` scenario | each drawn chunk of a mesh from logic is a static mesh shape in every world of its scene | ac5, third: `terrain stopped marble …` |
| `mesh_keeps_first_bounds` | `deep-gpu` | a chunk keeps the bounds of its first build: culling, near and far and shadows read those | ac6, third: `… chunk 3 raised 40 m at step 200 …` |

Criteria that plant nothing, and a wrong program each fails on: 3, the base, which skips the kind and presents all
four documents; 7, the work with every frame of every scene entering the mesh module (`chunk_ms` above 0 in the scene
with no mesh), and the base; 8, the work uploading every chunk whenever any color changed; 9, a build that draws
nothing, whose pictures show no subject at their centre.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId` over `issue-214-body.md`; each test's name starts with its ID. 25
tests: 3 + 3 + 3 + 3 + 4 + 3 + 2 + 1 + 2 + 1, and 1 in the Oracle lane.

| ID | File (tests) | What it asserts |
|---|---|---|
| 1 `#214.b5d3cadc` | `ac1-terrain.test.ts` (3) | Played 0 to 180: clicks on each chunk's terrace at 1 s and 3 s pick `terrain#<c>`; a session opened at step 200 and sought to 180 then 60 gives the played pixel hashes, which differ from each other. Steps 118 to 121: uploads `[0,1,2,3]`, `[]`, `[2]`, `[]`. Planted: same hashes, `[0,1,2,3]` at 120, the judge fails naming `terrain` |
| 2 `#214.b7fd94d3` | `ac2-out-of-range.test.ts` (3) | For the index and for the NaN: at step 49 every chunk is picked and its terrace's pixel is 16 code values off the sky's; at step 50 chunk 1's click picks nothing with no hit and its pixel is the sky's within 2, the others as before; `eval` raises nothing at 49 and at 50 `mesh.out_of_range` naming `terrain`, chunk 1, the value (11,975; not finite) and step 50, and no other chunk. Planted: chunk 1 picked at 50 |
| 3 `#214.3fdb8199` | `ac3-refusals.test.ts` (3) | A mesh of 4 × 64 vertices: presented with arrays that fit; refused naming 255 and 256 with 255 positions; refused naming `ghost`; refused naming `verts` declared linear |
| 4 `#214.751b2f23` | `ac4-banner.test.ts` (3) | At frames 5, 10, … 60, played and in a session opened at 62 and sought backwards, every vertex of `banner` lies within 1e-6 m (the f32 a vertex holds) of the array's value for its row and column. 279 refused naming 279 and 280, 280 presented. Planted: the sought frames fail, naming the frame |
| 5 `#214.cee89821` | `ac5-pick-body-shading.test.ts` (4) | At 3 s clicks pick each chunk and, through the tunnel's mouth, `terrain#2`. A 0.5 m ball dropped from 22 m above the terrain over the tunnel: its height at 0, 1, 2, 2.5 and 3 s equals that in the same scene without the terrain, and at 3 s it is over 3 m under the surface; the scene is presented and `digger.counts` holds the carved counts. Planted: the ball stops, naming `terrain`. `geometry.shading` at 1 s and at 3 s reads 26,720 and 28,320 triangles, 13,498 and 14,296 welded vertices |
| 6 `#214.ec44aa0d` | `ac6-raised-chunk.test.ts` (3) | An orthographic camera on (13, 40, 1), 16 m wide, no `near` or `far`. Step 199: the click at the raised centre picks `deck` and the deck is lit. Step 200: it picks `lift#3`, three deck points under it along the sun read 25% under two lit ones. `bounds_passes` and `chunk_uploads` are `[0,1,2,3]` then `[3]`. Planted: the pick fails, naming chunk 3 and step 200 |
| 7 `#214.571429f4` | `ac7-counts.test.ts` (2) | Steps 198 to 201 of the boxes: uploads and bounds `[0,1,2,3]`, `[]`, `[3]`, `[]`, `chunk_ms` above 0 on the first and third and 0 on the others. The banner's scene without its skin: `chunk_uploads` and `bounds_passes` `{}` and `chunk_ms` 0 on four frames, while the same run counts a scene with a mesh |
| 7 | `ac7-budget.test.ts` (1, timed) | The judge proven on made-up readings; on the debug build every step rebuilds chunk 1 alone and reports `chunk_ms`; the budget task is in the table. On a reference Mac at rest: a release build, a warm-up and five runs of 60 frames, each the median `chunk_ms` of frames 10 on, by `judgeLimit` against 0.1 ms. Elsewhere `INCONCLUSIVE:` with the debug build's reading and the load |
| 8 `#214.6c64caae` | `ac8-gray-scott.test.ts` (2) | 8 × 4,096 = 32,768 colors. Played 0 to 48: every chunk picked; uploads at each step are the chunks whose colors the model changed (`[3]` to step 13, `[2,3,4]` to 45, then `[1,2,3,4,5]`). Opened at 50 and sought to 48 then 24: the played hashes, which differ |
| 9 `#214.1078bb7e` | `ac9-taste.test.ts` (1) | Below |

## Readings where the issue leaves a choice

- **Played straight** is every frame from 0 at 60 a second in one call; **after a seek**, a call that opens past the
  frames and seeks back to them. **Step 120's uploads** are read in a call opened at step 118.
- **"Isn't drawn or hit"**: no pick and no hit at the chunk, and the sky's color there.
- **"Naming both counts"** and the like: numbers and names as whole words anywhere in the error but its `fix`.
- **"Equals the array's value"**: within 1e-6 m, as #524 holds a physics skin; the plate has no transform.
- **"Falls through"**: the body's path is its path with no mesh in the scene, read after the carve.
- **"Its shadow lands"**: measured on the frame's final target in a plain look under a black sky, against the same
  deck's lit points; the base draws a stand-in box's shadow there at 0 against 0.65.
- **`geometry.shading`**: one row for the item, as for a `mesh.asset@1`, with `at_times` as Check input gives it.
- **The budget**: "compared with the merge base" is the budget window's comparison, by the task above. "Gains no
  work" is read, as #211 read it, as the feature's own counters and timer at zero.

## The taste call

`ac9-taste.test.ts` is the check run. It draws, in the filmic look, `terrain-tunnel.png` (step 180), `cloth-banner.png`
(step 60) and `gray-scott.png` (step 600) at 960 × 540 and `terrain-carved.apng` (steps 108 to 132, 480 × 270), each
from the frame's final target, requires each still's centre to pick its subject, writes them to `docs/evidence/214/`
and prints their SHA-256s. Then it reads `tests/acceptance/214/TASTE.json`: `{"issue": 214, "criterion":
"#214.1078bb7e", "verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601, "screenshots": {<the four names>:
sha256}, "note"?}`. Absent, or on other SHA-256s, is `INCONCLUSIVE:`; `looks_wrong` fails. This job wrote none.

## Not tested, because no criterion reaches it

`normals` and `uv0` beyond the budget's normals; `by_chunk` materials; a count past its cap; an infinite value in the
main suite (the Oracle lane has both); a skin on a tube or a ball, `item: auto`, a skin's `material`, a skin's linear
blend and its 10 km rule; the caps 1,024, 65,536 and 196,608; the geometry audit; a world shape `from` a mesh from
logic; uploads after a seek.

## What the implementer adds outside this folder

The surfaces above in `deep-gpu` and `deep-show`, the five planted names, the budget task and its line in
`benchmarks/canvas-world.mjs`, and after the taste call `TASTE.json` with the pictures on the PR.

`BASE-FAILURE.txt` is the run at the base.
