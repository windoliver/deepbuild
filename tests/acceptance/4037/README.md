# Acceptance tests for #4037: active-edge flags and internal-edge removal on triangle meshes and heightfields

Written first and blind, from issue #4037 (its Scope, Fields, design line, four acceptance criteria and Proof line), the
design sections it names, the owner's surface brief and base commit `154fa80ff2` (the merge of #5142, on top of
`285cdd807b`), by a job that never saw an implementation; none existed, and no other worktree, branch, stash or pull
request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

## What was read

- The issue, live with `gh issue view 4037 --repo windoliver/deepbuild`; AGENTS.md; `node scripts/design-section.mjs
  --issue 4037` (technical design: The physics module; canvas primitives: Physics) and `docs/canvas-primitives.md`'s
  World and backend `physics.world@1` and Shape (`mesh {vertices, triangles}`, `heightfield {cols, rows, heights,
  scale}`, static only), Body (`ccd: bool = false`) and contact materials.
- At the base, only for the surfaces these tests extend: `tests/acceptance/3978/` (README, helpers, lane.json,
  twins.json, ac1, BASE-FAILURE.txt), `927/` (README, lane.json, the ac4 Linux x86_64 leg in `web.ts`), `1918/helpers.ts`,
  `2009/helpers.ts`; `scripts/physics-wasm32.mjs`, `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs`
  (how `twins.json` is read); in `crates/deep-canvas-physics/src/doc.rs` and `doc/heightfield.rs` the mesh and
  heightfield readers; in the backend crate behind `deep-physics`: `lib.rs` (how a mesh and a heightfield are built: rows along
  +Z, columns along +X, `scale` the whole extent), `runner.rs` (`bake`), `runner/rows.rs` (`read`).

What the base does, which these tests don't credit: a `mesh` or `heightfield` shape takes no `active_edge_angle_deg` or
`enhanced_internal_edge_removal`, so a world that writes either is refused with `unknown_field`; `deep-physics` has no
`active_edges` call (it answers `{"ok": false, "code": "bad_input"}`); `--planted` names no `active_edges_unclamped`.

## Run them

```sh
npm ci                          # once, if node_modules is missing
CARGO_TARGET_DIR=$PWD/target PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/4037 --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000
npx tsc -p tests/acceptance/4037/tsconfig.json
```

Every file builds `deep-physics` (`cargo build --locked --bin deep-physics`, #2009's helper) and copies it to a temporary
folder. ac3's wasm32 test runs the same calls through `node scripts/physics-wasm32.mjs`, which builds the debug wasm32
library itself. Nothing is timed. `lane.json` runs the folder alone.

**Linux x86_64** (criterion 3) is read from a folder named by `DEEP_4037_X64_LINUX_EXPORT` holding that machine's
replies `floor.active_edges.json`, `floor.bake.json`, `floor-shuffled.active_edges.json` and `floor-shuffled.bake.json`
(each one `deep-physics` reply line, as JSON). Each run writes the four calls to `$TMPDIR/deep-4037-proof/<name>.call.json`
for such a runner. Without the folder that test throws `BLOCKED`, never PASS.

## The surface under test (the owner's brief)

- **Fields** on a `shapes` entry of kind `mesh` or `heightfield`: `active_edge_angle_deg` (default 5, 0 to 90) and
  `enhanced_internal_edge_removal` (default true). The mesh fixtures write both as the issue's values (5, true); the
  heightfield fixture writes neither, so it runs on the defaults.
- **`{"call": "active_edges", "world": W}`** answers `{"ok": true, "shapes": {"<id>": {"edges": [{a, b, faces,
  angle_deg, active}], "hash"}}}`: each distinct edge once, `a` < `b` lexicographically as f32, sorted by (a, b);
  `faces` the triangles sharing it; `angle_deg` 0 flat, positive convex, negative concave, 0 for boundary and
  non-manifold; interior active when `angle_deg > active_edge_angle_deg`, boundary and non-manifold always active;
  `hash` the SHA-256 over each edge's a (3 × f32 LE), b (3 × f32 LE) and one byte 1 or 0 for `active`.
- **Bake**: a shuffled, rotated mesh bakes to the same `step_hashes`. Contacts on inactive edges are clamped to the face
  normal.
- **Planted program** `deep-physics --planted active_edges_unclamped`: the same flags, never a clamp.

The tests compute each mesh's expected edges (`expectedEdges` in `helpers.ts`) from its vertices and triangles, and
recompute every `hash` from the reply's own edges. For the heightfield they judge behavior only.

## The fixtures (`helpers.ts`)

All worlds: 120 Hz, 4 substeps, gravity (0, −9.81, 0), seed 4037, one contact material `ice` {friction 0, restitution 0,
density 1000}, so any horizontal slowdown is a ghost collision; the floor a static body at the origin.

- **The 20-triangle floor** (`flatFloor`): 22 vertices at x = −20, −16, …, 20 and z = ±3, y = 0; ten 4 m × 6 m quads
  along +X, quad i (vertices a = 2i at z = −3, a + 1 at z = +3) split as `[a, a+1, a+3]`, `[a, a+3, a+2]` (normals +Y).
  41 distinct edges: 22 boundary, 9 transverse and 10 diagonal interior edges, all flat.
- **The flat heightfield** (`flatField`): `cols` 11, `rows` 2, heights all 0, `scale` [40, 1, 6]: the same 40 m × 6 m
  extent and ten cells.
- **The shuffled floor** (`shuffledAndRotated(flatFloor(), 4037)`): the triangles permuted by Fisher-Yates over
  mulberry32 seeded 4037 (#1918's `rng`), triangle k of the new list rotated k mod 3 places (winding kept).
- **The step** (`stepUp`): a floor at y = 0 from x = −10 to 0, a riser at x = 0 facing −X, a top at y = 0.1 from x = 0
  to 10, z = ±3; its foot edge is concave at −90°, its top edge convex at +90°.
- **The non-manifold floor** (`nonManifoldFloor`): the 20-triangle floor plus a 21st triangle hanging from the
  transverse edge at x = 0 to (0, −1, 0), so three triangles share that edge.
- **Movers**: a 1 m cube (box, half 0.5) or a 0.5 m sphere (radius 0.25), `sleep: false`, resting on the floor at
  z = 0 with linear velocity (10, 0, 0), `ccd: false` (discrete stepping) or `ccd: true` (CCD linear cast). On the flat
  floors they start at x = −17 and slide 360 steps (3 s) to about x = 13, past the last transverse edge at x = 12; on
  the step and the non-manifold floor they start at x = −5 and run 120 steps.

**Judging a glide** (`glideOf`, `glideFailures`): a bounce is a body's height above the lowest it has reached so far
(sinking into the contact isn't one); it fails over 1e-4 m. A slowdown is the horizontal speed √(vx² + vz²) under
10 − 1e-3 m/s at any step after the first. The body must also end past x = 12.5.

Calibrated once at the base with the fields left out (the base refuses them) and a debug `deep-physics`: on a 40 × 0.2
× 6 m box floor (no internal edges) all four slides rise 0 m and keep 10.00000 m/s, ending at x = 12.99988; on the
20-triangle mesh the cube rises 0.93 m (discrete) and 0.72 m (CCD) and the sphere 0.47 m and 0.44 m, each slowed to
1.4 to 6.8 m/s; the heightfield gives the same rises. Into the step the sphere leaves the edge at (4.43, 4.85) m/s and
stays clear of the step's solid.

## Criteria

IDs as `scripts/proof-change.mjs` computes them from the live issue.

| Criterion | Test | Planted twin |
|---|---|---|
| 1 `#4037.bdb0f742` cube and sphere, 10 m/s, flat 20-triangle mesh and flat heightfield, discrete and CCD: no bounce over 1e-4 m, no slowdown | `ac1-glide`: the four slides on the mesh (fields written), then the four on the heightfield (defaults) | `active_edges_unclamped` |
| 2 `#4037.a7cc791f` a 90° convex step edge stays active and blocks or deflects; a non-manifold edge degrades safely | `ac2-step-and-non-manifold`: the step's edges (convex +90 active, concave −90 inactive) and the sphere at 10 m/s, discrete and CCD, slowed under 9 m/s within 0.5 m of the step and never more than 0.02 m into its solid; the non-manifold floor's edges (the shared edge faces 3, active, angle 0), the same hash twice and shuffled, and two bakes of a cube over it exiting 0 with finite states and equal step hashes | none |
| 3 `#4037.9f4211bc` shuffled triangle and index order: identical behavior and bit-identical hashes on arm64, x86_64 and wasm32 | `ac3-order-and-machines`: on arm64 the shuffled floor's edges equal the expected and the original's, with the same hash and every step hash of the sliding cube; on wasm32 and on Linux x86_64 (BLOCKED without its replies) both floors' flag hashes and step hashes equal arm64's | none |
| 4 `#4037.df4621cd` planted: no clamping makes the cube jump over 2 mm and fails criterion 1 | `ac4-planted-unclamped`: under `--planted active_edges_unclamped` the flag hash equals the real program's, the cube on the 20-triangle floor (discrete) rises over 2 mm and criterion 1's judge fails it | itself |

`twins.json` also lists criterion 1 under `active_edges_unclamped`, so criterion 1's tests are run against that twin too.

The proof's oracle (upstream tests for 2 of 4 criteria, on the issue's Oracle page) is not part of this folder.

## The base

See `BASE-FAILURE.txt`. The twins can't run at the base (it has no `active_edges_unclamped`), so there is no
`TWINS-RUN.txt`.
