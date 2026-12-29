# Acceptance tests for #4004: a bounded specular manifold solver for caustic chains

Written blind, before any implementation, from issue #4004, the design sections it links (Path-traced finals in
`docs/technical-design.md`, Material and Export: path-traced finals in `docs/canvas-primitives.md`), the shipped suites
`4002/`, `178/` and `1832/` for conventions and harness, and the base commit `ee0281f002`. No other branch, worktree or
PR was read. The implementer never edits these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

## Criteria

IDs are the first 8 hex digits of SHA-256 of each criterion's text (after `- [ ] `, trimmed, white space collapsed), as
`scripts/proof-change.mjs` computes them. The same form gives #4002's four IDs once the "Proven by PR" note that was
added to its ticked boxes is left off.

| AC | ID | File | Surface | Expected value | Wrong program |
| --- | --- | --- | --- | --- | --- |
| 1 | `#4004.b4b23c9d` | `ac1-closed-form.test.ts` | `final_manifold` on the slab and on the sphere, 16 receiver and light pairs with 64 seeded walks each | every converged walk's two vertices within 1e-4 m of the test's own Snell solution; no walk over 8 iterations; at least 32 of 64 walks converge for each slab pair and at least 1 of 64 for each sphere pair | the merge base (no solver); `manifold_ignores_ior_ratio` |
| 2 | `#4004.8080d929` | `ac2-threads.test.ts` | `final_manifold` for 10,000 seeded receivers under the slab, and 10,000 behind the sphere, with `threads` 1 and 8 | the two output files are the same bytes; over 2,500 different solutions; every converged weight over 0, and on the slab within 1e-3 (relative) of the closed form | the merge base; a solver that writes nothing or a constant weight |
| 3 | `#4004.50ff1685` | `ac3-degenerate.test.ts` | `final_manifold` for 500 walks with the light in a slab face's plane and 500 with the receiver in one | exit 0, no NaN or infinity in any field, every walk `converged` 0, `iterations` exactly 8, `weight` 0 | the merge base; a solver that divides by the zero cosine, stops elsewhere or claims a solution |
| 4 | `#4004.13b6ccf7` | `ac4-planted.test.ts` | criterion 1's slab comparison, the same function, under `--planted manifold_ignores_ior_ratio` | it fails, naming a vertex "off the closed form" | `manifold_ignores_ior_ratio` |

`twins.json` maps criterion 4, the one that names a planted program, to it.

## Run them

```sh
npm ci
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/4004 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4004/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`. A build with no grant reads `INCONCLUSIVE:`. The
tests run on macOS and on Linux and never ask for ray queries. `lane.json` runs the folder alone, since it opens the GPU.

The suite was not run: this job ran no build, no test and no `tsc`. The base failure reading is owed. At the base every
test should fail because `deep-gpu run` does not know the call `final_manifold` (criterion 4: or the planted name).

## Geometry and expected values

Metres, right-handed, air (IOR 1) outside, glass (IOR 1.5) inside.

- **Slab.** The two faces z = 0 and z = 0.05, each a 0.2 m square centred on the z axis, two triangles a face, no side
  faces. Receivers lie on a disk of radius 0.05 at (−0.15, 0, −0.5), light points on a disk of radius 0.02 at
  (0.3, 0, 1.05). With s the sine in air, the solution is the one root of
  (0.5 + 1.0) s ÷ √(1 − s²) + 0.05 s ÷ √(1.5² − s²) = the horizontal distance. The left side grows with s from 0 without
  bound, so there is exactly one root, at about 16°, with both vertices within the faces. The triangles are the slab
  exactly, so they add no error.
- **Sphere.** Radius 0.05 at the origin. Receivers lie on a disk of radius 0.01 at (0.05, 0, −0.2), light points on a
  disk of radius 0.005 at (0, 0, 0.5). The path stays in the plane of the receiver, the light point and the centre, so
  the solution is a root in one angle; the test scans every entry point the receiver sees and requires exactly one. It is
  unique because every ray from the light has already crossed the axis before the receivers' plane. (Close behind a ball
  lens there are up to three paths, which is why the receivers are not there.)
- **Sphere tessellation.** An icosahedron divided five times, 20,480 triangles, vertices on the sphere, vertex normals
  radial. Interpolated and normalized, those normals are exactly radial at every point of a triangle, so the only error is
  how far a triangle lies under the sphere: at most 1.43e-5 m. A throwaway solver of this job's own on that mesh landed
  within 1.4e-5 m of the exact root, a seventh of the bound.
- **Convergence.** The same throwaway solver, undamped Newton from starts uniform over the faces, converged on the slab
  in at most 6 iterations from all of 10,000 starts. On the sphere mesh it converged from all starts in at most 5
  iterations with the half vector left at its own length, and from 31 to 43 of 64 in at most 8 with it normalized. So the
  sphere test asks each pair for one converged walk, and the slab test for half.
- **False roots.** A half vector parallel to the normal also occurs where a direction lies on the wrong side of the
  surface. The normalized form ended off the exact root in 12 to 21 of 64 sphere walks. Those are not Snell paths and
  fail criterion 1 here if reported as converged (surface 5).
- **No solution.** With the light in the top face's plane past its edge, Snell's law at the top face needs the critical
  angle inside, hence 90° at the bottom face, which a receiver 0.5 m below cannot give. With the receiver in the bottom
  face's plane past its edge the same holds in reverse. This rules out wrong-side roots too, since only the sines enter.
  On a grid over both faces the half-vector residual stayed above 0.36 for the disks' centres, against a tolerance of
  1e-5.
- **Weight on the slab.** With θ the angle in air, θ′ the one in glass and D the horizontal distance,
  |dω ÷ dA| = sin θ ÷ (D × D′(θ)), D′(θ) = 1.5 ÷ cos²θ + 0.05 cos θ ÷ (1.5 cos³θ′); checked against finite differences.

"The glass slab focal point" of criterion 4 is read as the slab's caustic vertices: a planar slab has no focus. The
receivers are off the light's axis, since at normal incidence the IOR ratio changes nothing; ignoring it moves the first
vertex by over 1e-3 m.

## Assumed surfaces

The issue names `export.path.caustics: {enabled: bool = false, max_iterations: u8 ≤ 8 = 8, max_chain: u8 ≤ 4 = 2}`,
`tolerance: 1e-5` and the half-vector constraint. The rest is this job's choice, the nearest extension of the base's
`deep-gpu run` probe calls (`final_sampler`, `final_lobe`, `final_guiding`).

1. **The call.** One call of `deep-gpu run`, needing no ray queries and no `--ray-verdicts`:
   `{call: "final_manifold", mesh: {positions, normals, indices}, ior, chain, caustics, jobs, seed, frame, threads}`. It
   runs the solver that a final with `path.caustics` runs, not a copy and not a closed form for a slab or a sphere.
2. **`mesh`** holds three file paths. `positions` and `normals` are little-endian f32 `x, y, z` a vertex, in metres and
   as unit vectors; `indices` is little-endian u32, three a triangle, counter-clockwise seen from outside. Normals point
   out of the glass. The surface at a point of a triangle is the flat triangle's point with the vertex normals
   interpolated and normalized there. A mesh may be two separate sheets (the slab), and a chain vertex may lie on any
   triangle but never off the mesh.
3. **`ior`** is the IOR on the side the normals point away from; the side they point to is air, 1.0. **`chain`** lists
   what happens at each vertex from the receiver to the light, `"refract"` or `"reflect"`; its length is at most
   `caustics.max_chain`. These tests use `["refract", "refract"]`. **`caustics`** is the issue's field, as written there.
4. **`jobs`** is the path of a file of 9 little-endian f32 a job: the receiver's position, the light sample's position,
   and the light's unit normal there, each `x, y, z`. The test draws the points on the disk light itself. Job i is one
   walk, seeded by the hash a final gives `(seed, frame, pixel [i mod 256, ⌊i ÷ 256⌋], sample 0)` and nothing else.
   `seed` and `frame` are whole numbers. How the hash picks the start is the solver's choice; a start whose chain misses
   the mesh or is totally reflected is drawn again from the same hash's sequence, a bounded number of times.
5. **Converged** means that within `max_iterations` the half-vector residual fell under 1e-5 at a chain on the mesh whose
   directions lie on the sides `chain` asks for: receiver and light in air, the segment between the two vertices in
   glass. A root with a direction on the wrong side is not converged.
6. **Iterations** counts Newton steps tried, a refused or shortened step included; the start is iteration 0. A walk ends
   early only by converging. Every walk that does not converge, a singular matrix, a step off the mesh, a wrong-side root
   and a start never found included, reports `iterations` equal to `max_iterations`.
7. **`weight`** is the Jacobian |dω ÷ dA|, in sr/m²: the solid angle at the receiver, around the direction to the first
   vertex, that the specular chain maps to a unit of area on the light's own surface at the light sample. It holds no
   cosine at the receiver, Fresnel term, radiance factor η², BSDF, visibility or pdf. It is over 0 for a converged walk
   and exactly 0 for one that did not converge.
8. **The reply** is `{solved: <sha256>, threads}`, `threads` being the number the walks were solved on. `<solved>.f32` in
   the run's `out` folder holds, job by job in the order of `jobs`, 3 + 3 × (chain's length) little-endian f32, here 9:
   `converged` (0 or 1), `iterations`, `weight`, then each vertex's `x, y, z` from the receiver's side to the light's. All
   are finite always; for a walk that did not converge the vertices may be any finite values. The solver's own precision
   is its choice; the results are rounded to f32.
9. **`threads`**, a whole number from 1, is the number of CPU threads that share the jobs.
10. **The planted program** is reached through `deep-gpu run --planted <name>`, as at the base.

| Name | What it does wrong | Criterion it fails |
| --- | --- | --- |
| `manifold_ignores_ior_ratio` | solves the constraint with `eta_i / eta_t` taken as 1 at every vertex | 1, on the slab |

## Not covered

Only the four criteria are tested. No test renders a final with `path.caustics` (the evidence machine's adapter traces no
rays), solves a reflective chain, or reads the "no per-path heap memory" rule, which no criterion names.
