# Blind redraft A of #4037's criterion 2: a convex step edge stays active, a non-manifold edge degrades safely

Written blind from issue #4037, the design sections it names, base commit `285cdd807b` ("Merge pull request #5128 …")
and the owner's surface brief, by a job that never saw an implementation; none existed, and no other worktree, branch,
stash, pull request or later commit was read. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- The issue, live with `gh issue view 4037 --repo windoliver/deepbuild`; AGENTS.md; `node scripts/design-section.mjs
  --issue 4037`; in `docs/canvas-primitives.md`, World and backend `physics.world@1` (its Semantics on discrete stepping,
  `ccd` and the swept collision), Shape (`mesh {vertices, triangles}`, `heightfield {cols, rows, heights, scale}`, static
  only) and Body (`ccd: bool = false`).
- At the base, for surfaces only: `tests/acceptance/3978/` (README, helpers, lane.json, tsconfig, ac3),
  `tests/acceptance/1918/helpers.ts`, `tests/acceptance/2009/helpers.ts` (`physics`, `prebuild`, `statesOf`, `world`'s
  fields), `tests/acceptance/2010/helpers.ts`'s exports; `crates/deep-canvas-physics/src/doc.rs` (a shape's keys, `mesh`)
  and `src/doc/heightfield.rs`; the backend crate's `src/main.rs`, `src/runner.rs` (`answer`, `state`),
  `src/runner/rows.rs` (`read`), `src/runner/posed.rs` (`every`); `scripts/proof-change.mjs` (`criterionId`).

## The criterion

`#4037.a7cc791f`: "A 90-degree convex step edge (> 5 deg) remains marked active and blocks or deflects the sliding body
cleanly, while a non-manifold mesh edge degrades safely with 0 panics and deterministic flags."

## The surface under test (the owner's brief)

- `active_edge_angle_deg` (default 5) and `enhanced_internal_edge_removal` (default true) on a `mesh` shape.
- `{"call": "active_edges", "world"}` answers `{"ok": true, "shapes": {"<id>": {"edges": [{a, b, faces, angle_deg,
  active}], "hash"}}}`: each distinct edge once, `a`/`b` as f32 in the shape's frame, `a` the smaller, `angle_deg` positive
  convex, 0 on boundary and non-manifold edges, which are always active; `hash` is SHA-256 over each edge's a and b as
  six f32 little-endian then one byte 1 or 0 for `active`.
- `bake` as at the base, `read` naming the sliding bodies: one state a step plus the built state, and `step_hashes`.
- `ccd: true` on a body is CCD linear cast; `ccd: false` discrete stepping. Contact material friction 0, restitution 0 (density 500, so the sliders have mass);
  gravity unwritten, the world's default.

## The fixtures (`helpers.ts`)

Every world: 120 Hz, 4 substeps, seed 4037, one static body `ground` holding the mesh shape `ground`, and four sliders in
lanes at z = −4.5, −1.5, 1.5 and 4.5 m, started at x = −3 m resting on the floor with `linear: [10, 0, 0]`: a 0.5 m
sphere (radius 0.25) and a 1 m cube (half 0.5), each once with `ccd: false` and once with `ccd: true`. 120 steps (1 s).

- **The step** (`stepMesh`): three quads, two triangles each, 16 m deep in z: a floor y = 0 for x in [−10, 0] facing up,
  a riser x = 0 from y = 0 to 0.25 m facing the sliders (−x), and an upper floor y = 0.25 for x in [0, 12] facing up. The
  riser's top edge (0, 0.25, −8)–(0, 0.25, 8) is the 90-degree convex step edge. The shape writes
  `active_edge_angle_deg: 5` and `enhanced_internal_edge_removal: true`.
- **The non-manifold seam** (`nonManifoldSeamMesh`): two floor quads y = 0 meeting at x = 0, plus a third upward triangle
  on the seam edge (0, 0, −8)–(0, 0, 8) with its apex at (3, 0, 0), so three triangles share that edge. The shape writes
  neither field.

## The tests

| File | Asserts |
|---|---|
| `ac2-convex-step.test.ts` | `active_edges` lists the convex step edge once with `faces` 2, `angle_deg` within 1e-3 of 90 and `active` true; in the bake every slider's state is finite, no slider is ever more than 0.02 m inside the step or the floor (a sphere by its centre's distance to the solid; a cube by its eight corners and the step edge in its frame), its speed never exceeds 10.1 m/s, and its forward speed falls to 5 m/s or less at some step (blocked or deflected) |
| `ac2-non-manifold.test.ts` | two separate `deep-physics` processes each answer `active_edges` and the bake with exit 0 (no panic); the seam edge is listed once with `faces` 3, `angle_deg` 0, `active` true; `hash` equals SHA-256 over the listed edges as the brief defines it; the second run's edges and hash equal the first's; the two bakes' 121 `step_hashes` are equal; every slider's state is finite, and never more than 0.02 m through the floor (a ghost bump at the active seam is the safe degradation and is allowed) |

The criterion has no planted twin of its own.

Calibrated at the base with both new fields left out (the base refuses them) and a debug `deep-physics`, by a probe
outside this folder: on the step, both spheres stop dead against the riser at x = −0.25 and both cubes trip onto the
upper floor (forward speed down to 1.36 m/s), at most 0.0024 m inside anything; on the seam, the spheres hop at it (up to
0.72 m) and the cubes tumble over it, at most 0.0001 m inside. An earlier fixture 12 m deep in z threw the `ccd` cube,
in the lane 1.5 m from the mesh's side, off the mesh before the step; at 16 m deep it runs as the discrete cube.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/4037/redraft-ac2-a --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000
npx tsc -p tests/acceptance/4037/redraft-ac2-a/tsconfig.json
```

Each file builds `deep-physics` with `cargo build --locked --bin deep-physics` through #2009's helper and copies it to a
temporary folder deleted after the file. `lane.json` runs the folder alone.

## The base

See `BASE-FAILURE.txt`.
