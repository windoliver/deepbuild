# Acceptance tests for #4037, criterion 2: blind redraft B

Written blind from issue #4037 (Scope, Fields, design line, acceptance criteria, Proof), the design sections it names,
the owner's surface brief and base commit `285cdd807b` ("Merge pull request #5128 …"), by a job that never saw an
implementation; none existed, and no other worktree, branch, stash or pull request was read.

## The criterion

`#4037.a7cc791f` (`scripts/proof-change.mjs`'s `criterionId` of the checkbox text): "A 90-degree convex step edge (> 5
deg) remains marked active and blocks or deflects the sliding body cleanly, while a non-manifold mesh edge degrades
safely with 0 panics and deterministic flags."

## What was read

- `gh issue view 4037 --repo windoliver/deepbuild`; AGENTS.md; `node scripts/design-section.mjs --issue 4037` (technical
  design: The physics module; canvas primitives: World and backend `physics.world@1`, including how a body's `ccd`
  sweeps and predicts and how discrete stepping meets fixed shapes).
- At the base, for surfaces only: `tests/acceptance/3978/` (README, helpers, lane.json, ac2), `tests/acceptance/1918/helpers.ts`,
  `2009/helpers.ts` and the head of `2010/helpers.ts`; in `crates/deep-canvas-physics`: `src/doc.rs` (a shape's keys,
  `mesh {vertices, triangles}`, a body's keys) and `src/doc/heightfield.rs`; in `crates/deep-physics-rapier`:
  `src/runner.rs` (`bake`, `record`), `src/runner/posed.rs` (`bake_answer`), `src/runner/rows.rs` (`series`, `read`).

## The surface under test (the owner's brief)

- On a `mesh` shape, `active_edge_angle_deg` (default 5) and `enhanced_internal_edge_removal` (default true). The step
  world writes both (5 and true); the non-manifold world writes neither and gets the defaults.
- `{"call": "active_edges", "world"}` answers `{"ok": true, "shapes": {"ground": {"edges": [...], "hash"}}}`, each
  edge `{a, b, faces, angle_deg, active}` sorted by (a, b), `hash` the SHA-256 of each edge's a and b as f32
  little-endian and one byte for `active`.
- `bake` with `read: ["mover"]` and the base's per-step body states; `ccd` on the body (`false` discrete, `true` the
  linear cast). Contact material `slick`: friction 0, restitution 0; gravity the world's default.

## The fixtures (`helpers.ts`)

- **Step mesh**, 11 vertices, 9 triangles: a lower floor y = 0 over x −6…0 (three triangles fanned from (−6, 0, 0), so
  the sphere's path z = 0 stays inside one of them and crosses no flat seam), a wall x = 0 facing −x from
  y = 0 to 0.25, an upper floor y = 0.25 over x 0…6 (two quads), z −2…2. Its top edge (0, 0.25, ±2) turns +90 degrees
  (convex), its foot −90 (concave). A sphere of radius 0.25 (0.5 m) starts at (−3, 0.25, 0) at 10 m/s along +x; the step
  is as high as its centre, so it meets the convex edge itself. 120 steps (contact near step 33).
- **Non-manifold mesh**, 7 vertices, 5 triangles: a flat floor y = 0 over x −4…4 (two quads) and a fin hanging below
  the seam x = 0, so the edge (0, 0, ±2) is shared by three triangles. A 1 m cube starts at (−2.5, 0.5, 0) at 10 m/s
  along +x and slides across the seam. 120 steps.
- Every expected edge, angle and flag is computed in `helpers.ts` from the fixture's triangles and the issue's
  threshold: angle the turn between the two faces' normals, positive where the other face falls behind the first
  (convex); interior edges active when the angle is over 5; boundary and non-manifold edges active at angle 0.

## Tests and tolerances

One file, `ac2-step-and-non-manifold.test.ts`, two tests, each titled with `#4037.a7cc791f`:

1. The step edge is listed with 2 faces, +90 degrees, active; every edge of the step mesh matches the expected list
   (angles within 0.01 degree, end points as f32 exactly) and the hash is the SHA-256 of the expected list. In both
   the discrete and the CCD bake the sphere is blocked cleanly: every state finite; its centre never past x −0.25 by
   more than 0.02 m; never above y 0.25 by more than 1e-3 m (no lift at the edge); never rebounding faster than
   0.1 m/s; after 120 steps within 0.02 m of x −0.25 moving under 0.05 m/s.
2. The non-manifold edge is listed with 3 faces, angle 0, active; the whole list matches the expected one with its
   hash; two `active_edges` calls in each of two `deep-physics` processes give the same edges and hash. Both bakes (discrete and CCD)
   answer in both processes with exit 0 and no `panicked` on stderr, every state finite, the cube's centre reaching
   at least x 0.5 (wholly across the seam), and the same `step_hashes` in both processes.

Planted twin: none for this criterion. The brief's `active_edges_unclamped` changes no flag and no contact on an
active edge, so it would pass here by design; it is criterion 4's. The tests fail on a wrong program through their
expected lists: a convex edge flagged inactive, a non-manifold edge flagged inactive or given a nonzero angle, or a
listing that varies between calls fails the edge comparison.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  npx vitest run --root tests/acceptance/4037/redraft-ac2-b --no-file-parallelism --testTimeout=3600000 --hookTimeout=3600000
```

`lane.json` runs the folder alone: it builds `deep-physics` (debug) and runs it three times.

## The base

See `BASE-FAILURE.txt`.
