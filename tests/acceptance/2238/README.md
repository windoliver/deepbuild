# Acceptance tests for #2238: a body sliding across a flat floor never catches where tiles, triangles or hull pieces meet

Written first, blind, from issue #2238 (title, opening paragraph, Scope, six acceptance criteria, Proof line and
dependencies), the design sections it links (The physics module; Shape; World and backend `physics.world@1`; Physics:
behavior kit) and base commit `154fa80ff2` ("Merge pull request #5142 …"), by a job that never saw an implementation, a
diff of one, or any other worktree, branch, stash or pull request. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one test per criterion and
one per planted wrong program the criteria name.

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-tiles.test.ts` | `#2238.86a577df`: the box over 40 box tiles on one static body holds 5 m/s within 0.1% and the 40 m box's height within 0.5 mm at every step and moves 20 m within 5 mm in 4 s; the kit's `seam_slide_tiles` passes; the two planted wrappers fail at a tile edge, naming the step and the two shape uses | 3 |
| `ac2-mesh-heightfield.test.ts` | `#2238.f603869a`: the same bounds over a flat mesh of 160 triangles and a flat heightfield of 41 × 3 samples; the kit's `seam_slide_mesh` and `seam_slide_heightfield` pass; the planted build without the interior-edge treatment fails on each, naming the step and the edge | 2 |
| `ac3-raised-tile.test.ts` | `#2238.5a7b7837`: with tile 11 (x from 10 m to 11 m) raised 0.30 m, a `hit` naming shape use 11 within one step of step 234 (1.95 s), and the box's centre never past x = 9.78 m; the kit's `seam_raised_tile` passes; the planted up normal lets the box ride over and fails, naming the step | 2 |
| `ac4-seam-lint.test.ts` | `#2238.79eeab22`: `physics.seam` for two static bodies edge to edge, naming both shape uses and the edge from (1, 0, −0.5) to (1, 0, 0.5); none for the same boxes on one body, none for tops 5 cm apart; the planted one-body lint raises nothing and fails | 2 |
| `ac5-names.test.ts` | `#2238.fa222645`: a ball dropped on the 17th tile writes a `contact_begin` naming shape use 16, and a ray straight down at that tile's centre returns shape use 16; the planted first-part naming fails, naming the occurrence | 2 |
| `ac6-merge-base-hashes.test.ts` | `#2238.148e73c6`: a world of one-use static boxes and spheres (no mesh, heightfield or compound) gives step hashes byte-identical to the merge base `154fa80ff2`'s | 1 |
| `helpers.ts` | the worlds, the runner and the judges, over `../191/helpers.ts` (imported read only) | |
| `twins.json` | each criterion's ID to its planted programs | |
| `lane.json` | how the folder runs | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## What was read

- The issue's body; the criterion IDs computed by `scripts/proof-change.mjs`'s rule.
- `node scripts/design-section.mjs --issue 2238`.
- At the base, for surfaces only: `tests/acceptance/191` (helpers), `2308` (README, helpers, `ac1`, `ac5`, `twins.json`),
  `1919` (helpers: physics.query), `4363` and `4363-edges` (README, `lane.json`), `927/lane.json`, `2239/twins.json`;
  `crates/deep-physics-rapier/src/main.rs`, `runner.rs` (`check`, `bake`, `query`, `shape_use`), `runner/posed.rs`,
  `runner/kit.rs`, `planted.rs`, `lib.rs` (`shared`: how each shape kind is built); `crates/deep-canvas-physics/src/`
  `doc.rs` (the shape, use and pose readers), `doc/heightfield.rs`, `occurrence.rs` (`KINDS`, a row's JSON),
  `small.rs` (a lint issue's fields), `kit.rs` (a failing row's `step`), `backend.rs` (`ShapeRef`, `Hit`).

## Run them

```sh
npm ci                     # once, if node_modules is missing
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:/opt/homebrew/opt/rustup/bin:$PATH \
  CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/2238 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2238/tsconfig.json
```

Each file builds `cargo build --locked --release -p deep-physics-rapier --bin deep-physics` (#191's `release`) into
this checkout's target folder. `ac6` also exports the merge base `154fa80ff2` (pinned in `MERGE_BASE`, the commit
these tests were written on) by `git archive` into `$TMPDIR/deep-2238-base-*/tree`, with every `GIT_*` variable
stripped, builds it there through `scripts/lease` with `CARGO_TARGET_DIR=$TMPDIR/deep-2238-base-*/target`, and removes
that folder when the file ends. The folder runs alone (`lane.json`). A process that can't be run throws `BLOCKED:`; a
reply that can't be read reads `INCONCLUSIVE:`; both fail, neither passes.

## The worlds

All at 120 Hz, 4 substeps, g = 9.81 m/s², one contact material `ice` (friction 0, restitution 0, density 1000), 480
steps (4 s) unless said.

- The box: dynamic, one `box` of half extent 0.25 m, centre at (0, 0.25, 0), `velocity.linear` (5, 0, 0).
- Tiles: one static body `floor` at (0, −0.1, 0) holding 40 uses of `box {half: [0.5, 0.1, 0.5]}`, use `i` at offset
  x = i − 0.5, so use `i` spans x from i − 1 to i and the tops are at y = 0. The 17th tile is use 16; the tile from
  x = 10 m to 11 m is use 11.
- One 40 m box (the reference of criteria 1 and 2): `floor` holding one `box {half: [20, 0.1, 0.5]}` at offset x = 19.
- Mesh: `floor` at the origin holding one `mesh` of 41 × 3 vertices at y = 0, x from −1 to 39 and z from −1 to 1, each
  1 m square cut along its diagonal from (x, z + 1) to (x + 1, z), 160 triangles facing +y.
- Heightfield: `floor` at (19, 0, 0) holding `heightfield {cols: 41, rows: 3, heights: 123 zeros, scale: [40, 1, 2]}`,
  which at the base's build (`scale` the whole extent) puts samples 1 m apart from x = −1 to 39 and z = −1 to 1.
- The drop: the tiles and a dynamic ball of radius 0.25 m at (15.5, 1.25, 0), 120 steps.
- The lint's worlds: blocks `box {half: [0.5, 0.1, 0.5]}`; `left` at x = 0.5 and `right` at x = 1.5, tops at y = 0;
  the same two as uses of one body `pair`; and `right`'s top at y = 0.05.
- Criterion 6: a static ground box, a static sphere, a static box turned 20° about z, four static one-box tiles each its
  own body, a sliding crate, a dropped ball and a dynamic body of two uses (a box and a sphere), 240 steps.

## Readings where the issue leaves a choice

- "Speed along x" is `linear[0]` of the box's state after each step, the built state included; "height" is `pos[1]`,
  compared step by step with the same step of the 40 m box's bake. "Moved 20 m" is `pos[0]` after step 480 less the
  built `pos[0]`.
- "At a tile edge" and "naming the edge": the judge names the floor's edge nearest (in x–z) to the box's leading bottom
  edge (x + 0.25, z from −0.25 to 0.25) at the first step off bounds, among the edges that cross the motion: for tiles
  the 39 lines x = e from z = −0.5 to 0.5, named with their two uses `floor/e` and `floor/e+1`; for the mesh its
  interior x-lines and diagonals; for the heightfield its interior x-lines between samples. A planted tile wrapper is at
  a tile edge when that edge is within 0.25 m of the leading face.
- "Within one step of 1.95 s": a `hit` row at step 233, 234 or 235 whose floor side's use (`a_use` or `b_use`) is 11.
  "Never passes 9.75 m by more than 0.03 m": `pos[0]` ≤ 9.78 at every step; the planted twin fails naming the first
  step past it.
- "Fails, naming the occurrence" (criterion 5): the failure quotes the first `contact_begin` row between `ball` and
  `floor`: its kind, step and the two bodies with their uses.
- "The merge base's" (criterion 6) is `154fa80ff2`, pinned; at the base it is compared with itself and passes.

## Surfaces the base lacks, which these tests expect

- Planted programs, each `deep-physics --planted <name>` (`main.rs`'s list; the base exits 2 with `bad_input`):
  - `seam_separate_colliders`: each shape use of a static body built as its own collider, as at the base.
  - `seam_compound_box_parts`: the joined compound built with the interior-edge treatment, its parts left as boxes.
  - `seam_edges_untreated`: mesh, heightfield, compound and decompose shapes built without the interior-edge treatment.
  - `seam_up_normal_everywhere`: every contact on the floor's body given the floor's up normal.
  - `seam_lint_one_body`: `physics.seam` comparing only shape uses of one body.
  - `seam_contacts_name_first_part`: every contact on a joined compound naming its first part (use 0).
- `physics.seam`, raised in the `check` reply's `issues` beside the others, of severity other than `error` (the world
  is accepted), one issue a seam: `{"code": "physics.seam", "uses": [{"body", "index"}, {"body", "index"}], "edge":
  [[x, y, z], [x, y, z]], …}`. `uses` and the edge's two ends may come in either order; ends within 1e-6 m.
- physics.query's `result` gains `uses`: the shape uses a ray, sweep or overlap meets, nearest first, each
  `{"body", "index"}` (`index` the use's place in the body's `shapes`). The base names only `ids`, bodies.
- Bake occurrence rows keep the base's `a_use` / `b_use`, naming the tile's use on the joined floor.
- The behavior kit's fixtures `seam_slide_tiles`, `seam_slide_mesh`, `seam_slide_heightfield` and `seam_raised_tile`,
  each once in `behavior_kit`'s `results`, reading `pass` on the shipped program; under the planted program of the
  criterion each reads `fail` with a numeric `step` in its row, as the base's failing rows carry one.

## How each test fails at the base, and how each twin fails once a right program exists

At the base (BASE-FAILURE.txt): every planted test fails at `run.problem`, since `deep-physics` exits 2 on a name it
doesn't know. `ac1`'s first test fails because the tiles are separate colliders: the box drops speed at a tile edge
(the issue's probe: step 19) and the kit holds no `seam_slide_tiles`. `ac2`'s fails on the mesh and the heightfield,
built without the treatment, and on the missing kit fixtures. `ac3`'s fails because the box catches on the first tile
edges long before 1.95 s, so no hit on use 11 comes then, and on the missing kit fixture. `ac4`'s fails: no
`physics.seam` is raised. `ac5`'s fails: the ray's result names no `uses`. `ac6` passes, the merge base against itself.

Once a right program exists, each twin fails as its test names it:
`seam_separate_colliders` and `seam_compound_box_parts` read a lower speed or a higher centre with the leading face at
a tile edge, and the judge names that step and `floor/e`, `floor/e+1`; `seam_edges_untreated` reads one on the mesh and
on the heightfield, named by its step and an edge's two ends; `seam_up_normal_everywhere` carries the box's centre past
9.78 m, named by its first step there; `seam_lint_one_body` raises no `physics.seam` for the two bodies, so the judge
reads "raises 0 physics.seam issues"; `seam_contacts_name_first_part` writes the `contact_begin` with use 0, which the
judge quotes. Each planted test also asserts the kit's fixture reads `fail` with a step under its plant (not `ac4`,
`ac5`). None of these has been run against a right program; none exists here.
