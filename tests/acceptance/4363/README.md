# Acceptance tests for #4363: a ray query tests each hit collider once instead of three times

Written first, blind, from issue #4363 (title, opening paragraph, Scope, three acceptance criteria and Proof line), the
design sections it links (The physics module; Check input: `physics.query`) and base commit `537820281` (origin/main),
by a job that never saw an implementation, a diff of one, or any other worktree, branch, stash or pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- The issue, its criteria's IDs by `scripts/proof-change.mjs`'s rule, and `node scripts/design-section.mjs --issue 4363`.
- `AGENTS.md`, and for form `tests/acceptance/4234` and `tests/acceptance/4401` with
  `crates/deep-physics-rapier/tests/acceptance_4234.rs`; `tests/acceptance/1051` for a twin's `lines.json`.
- At the base, for surfaces only: `crates/deep-physics-rapier/src/lib.rs` (`Rapier`, `hits`, `shared`, `build`, `step`),
  `crates/deep-canvas-physics/src/backend.rs` (`Backend`, `Query`, `Hit`, `ShapeRef`, `Targets`) and
  `crates/deep-canvas-physics/src/doc.rs` (`read`, the shape kinds' fields).

## The surface

`deep_physics_rapier::Rapier::hits(&Query::Ray, groups)`, on a `physics.world@1` document read by `doc::read`, built
through `Backend::build` and stepped through `Backend::step`, all groups (`u32::MAX`). The planted wrapper of
criterion 2 is test code on `rapier3d` itself (the crate's own dependency): a second world with the same terrain and
boxes, one `step()`, and per ray the base's three calls: `intersect_ray`, then `cast_ray` and
`cast_ray_and_get_normal` on each collider it met, with the hits sorted by distance. No environment variable and no
feature chooses it.

## Run it

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 \
  cargo test -p deep-physics-rapier --test acceptance_4363
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 \
  cargo test --release -p deep-physics-rapier --test acceptance_4363
```

The debug run proves criterion 1; criterion 2 is read in release, and in a debug build both its tests fail with a
message starting `INCONCLUSIVE:`, never a pass. The folder runs alone (`lane.json`, timing).

Load gate: the one-minute load (`/proc/loadavg`, else `sysctl -n vm.loadavg`) is read before and after the timing, the
greater is used. At or above the cores, or when it can't be read, the timing tests fail with a message starting
`INCONCLUSIVE:` that gives the readings. A wrong result fails under any load.

## Readings where the issue leaves a choice

- Criterion 1 "bit for bit": a hit's `shape` (body and index) and the IEEE bits of its `distance`, `point` and
  `normal`, in the order `hits()` returns them. Each shape kind has a cell 20 m along +X holding that kind's body, and
  six rays at it (two straight down, one tilted, one from the side along +X, one more straight down off the centre, one
  with a `max` of 4.2 that stops short); the rays' hits at each cell, every hit including the ground plane's, are one
  SHA-256, `step0/<kind>` or `step90/<kind>`. Kinds: sphere, box, capsule, cylinder, plane, convex, rounded convex
  (radius 0.1), mesh (8 × 8 cells), heightfield (9 × 9 samples), compound (a sphere and a turned box) and a static
  box turned by Euler angles. Each kind's test also asserts a ray meets its body, so no digest is of nothing.
- "After stepping": 90 steps (0.75 s at 120 Hz) with gravity; the sphere, box, capsule, cylinder, both convex shapes and
  the compound are dynamic, 1 kg, start turned by (10°, 20°, 30°) and fall about 2.8 m, so their poses at step 90 are
  not those at step 0. Mesh, heightfield, plane and the turned box are static. Step 0 is a world built and never
  stepped, which is `self.step == 0`'s path.
- "The merge base's": `base-readings.json`, written from the first run at base commit `537820281`, on macOS arm64
  (one machine, `enhanced-determinism` on). The static kinds read the same at step 0 and 90, as they must. The file is
  a pure record of that run; a wrong program differs from it, the merge base cannot, so criterion 1 is proved by its
  planted twins (below), not by failing at the base.
- Criterion 2's world: a static mesh of 64 × 64 cells over 65 × 65 vertices (8,192 triangles, heights `((7i + 13j) mod
  5) × 0.2`, 1 m a cell) plus 50 static boxes (half 0.4) at y = 1.5 over it, as the issue measured it, stepped once.
  2,000 rays from y = 20 over x, z in [1, 63] along y = −1 with a tilt of at most ±0.02 in x and z; the test asserts
  every ray meets the terrain and that `hits()` and the wrapper agree on every distance, so the two do the same work.
- "At least 2.0× faster ... alternated": 9 rounds, each running the 2,000 rays through `hits()` and through the wrapper,
  the order swapped every round; the ratio is the median of the wrapper's rounds over the median of `hits()`'s.
- Criterion 3 gets no new test: the existing #1919 (`tests/acceptance/1919`) and #213 suites are run unchanged on macOS
  arm64, and wasm32 as `scripts/physics-wasm32.mjs` runs them; this job writes no wasm32 leg.

## Criteria → tests

| Criterion | Tests in `ray_hits.rs` |
|---|---|
| AC1 `#4363.c6a756d6` ray hits on every shape kind, step 0 and after stepping, equal the merge base's bit for bit | `ac1_every_shape_kind_hits_at_step_0_bit_for_bit_as_the_merge_base`, `ac1_every_shape_kind_hits_after_90_steps_bit_for_bit_as_the_merge_base`; planted twins `distance-one-ulp-off`, `normal-x-negated` |
| AC2 `#4363.258565c2` 64 × 64 terrain, 2,000 rays, `hits()` at least 2.0× faster than the planted triple-cast wrapper | `ac2_hits_on_a_64_by_64_terrain_mesh_runs_2_times_faster_than_the_planted_triple_cast_wrapper` (timed); the base is its wrong program, and `ac2_the_planted_triple_cast_wrapper_fails_the_same_judge` |
| AC3 `#4363.9a4e0e1d` #1919 and #213 suites pass unchanged | none new |

## Twins

`twins.json` names, for criterion 1, two wrong programs as `twins/<name>/lines.json`, each on a line of `hits()` that
any change keeps: `distance-one-ulp-off` puts the returned distance one f32 ULP higher; `normal-x-negated` negates the
normal's x. Both fail both criterion 1 tests at the base (see BASE-FAILURE.txt).

## What the implementer adds outside this folder

Nothing to wire: `crates/deep-physics-rapier/tests/acceptance_4363.rs` holds the `#[path]` module and is in this
commit. The tests use only `Rapier::hits`, `Backend::{build, step}`, `Query::Ray`, `Hit`, `Targets::default()`,
`doc::read` and `deep_canvas::canon::sha256_hex`, as at the base.

Note: the planted twins were retargeted from lib.rs to hits.rs at BASE (Rapier::hits moved there).
