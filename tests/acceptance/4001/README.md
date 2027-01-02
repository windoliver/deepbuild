# Acceptance tests for #4001: sparse traversal and per-brick tracking, live and in path-traced finals

Written blind, before any implementation was seen, from issue #4001 with the notes under its criteria, the design sections
it links (Volume `volume@1` and Export: path-traced finals in `docs/canvas-primitives.md`), the shipped suites `1394/` (the
`medium` call, the live and final calls, the harness), `4000/` (the asset's bytes) and `4002/`, and the base commit
`abc91c5c16`. No other branch, worktree or pull request was read. The implementer never edits these files; a dispute goes
to this job's blind redraft (AGENTS.md, Proof).

## Criteria

IDs are the first 8 hex digits of SHA-256 of each criterion's text, as `scripts/proof-change.mjs` takes them.

| AC | ID | File | Machine | Tests | Wrong program |
| --- | --- | --- | --- | --- | --- |
| 1 | `#4001.abc66241` | `ac1-sphere.test.ts` | any | 1e6 rays spread over a 256³ grid hold the reference's mean transmittance within 3 standard errors, on at most a quarter of dense tracking's density lookups | the planted stepper below; a tracker under one majorant for the whole grid fails the count |
| 2 | `#4001.6497e30d` | `ac2-final.test.ts` | a Mac with ray queries | two runs of a two-frame final of a 512³ plume give the same frame hashes, and `receipt.final.media.plume.bytes` is at most a fifth of 268,435,456 | the merge base; a tracer that expands the bricks into a dense grid |
| 3 | `#4001.407c0bd3` | `ac3-live.test.ts` | a Mac | at 256³ the sparse view is within 1 code of the dense view on 99.5% of pixels and skips empty bricks; at 512³ it draws and skips empty bricks | the merge base; a march that skips nothing, or draws nothing |
| 4 | `#4001.66a16d82` | `ac4-negative-rays.test.ts` | any | the same lines crossed along negative and positive directions let the same light through, within 3 standard errors | `dda_skips_boundary_voxels_on_negative_rays` |

## Surfaces

All are the issue's or the base's.

- A `smoke` volume names the sparse asset in `grid` and leaves `dims` and `dtype` out. `majorant` is left out too: neither
  the issue nor the design says which proof name a sparse grid takes.
- The asset's bytes are those of `tests/acceptance/4000/README.md`, part 3.
- `medium` with `mode: transmittance` answers `samples`, `mean`, `se` and `lookups`.
- `receipt.final.media.<item>.bytes`, and a frame's `volumes.smoke_steps: {read, skipped}` with `volumes: true`.
- The live view is `view3d` with no `export`, as in `1394/`.

## Expected values

- **The sphere.** Density 1 in every voxel whose centre lies within 64 voxels of (131.3, 126.6, 124.9), 0 elsewhere, in a
  box 2.56 m wide at an extinction of 1.5 per m. The field between voxel centres is trilinear and an absent brick reads 0,
  by the design.
- **The rays.** 200 lines, each through a uniform point of the box, each crossed once along a direction with three positive
  parts and once reversed, 2,500 samples a ray: 1,000,000. The `medium` call follows one ray, so this takes 400 calls.
- **The reference.** exp(−τ), with τ summed in f64 over points a sixteenth of a voxel apart. Its mean is 0.8005.
- **The standard error.** That of the mean of the 400 rays, from each ray's own `se`. A share from 0 to 1 has a standard
  deviation of at most 0.5, so over 1e6 samples it is at most 5e-4.
- **Dense tracking's lookups.** Delta tracking under one majorant M meets its candidates at the rate M while the ray
  survives, so a ray looks the density up M × ∫ exp(−τ(t)) dt times on average: about 3.04 a ray here. A tracker of any
  kind looks up at least once on a ray the medium stops, so the count is also at least the sum of 1 − exp(−τ), less 1%
  for chance.
- **The plume at 512³.** 17,478 of 262,144 bricks. The dense texture is taken at the asset's own half floats, 2 bytes a voxel
  and 268,435,456 in all, the stricter reading beside f32. The occupied half floats alone take 17,897,472 bytes, so fewer
  than that is no true count.
- **The plume's values** are whole 1024ths, which half floats and f32 both hold exactly, so the dense and sparse 256³ grids
  hold the same numbers. Over 10% of pixels must change by more than 8 codes against the view without the plume, so a
  pair of empty pictures doesn't pass.

Each run of AC2 is its own process with its own store, so the second can't read the first's frames.

## The planted program

`dda_skips_boundary_voxels_on_negative_rays` is `twins/<name>/lines.json`. At the base no stepper walks bricks, so it is
planted where the base's tracker visits a candidate, `Cursor::sampled` in `crates/deep-canvas-scene3d/src/medium/track.rs`:
on an axis the ray crosses in the negative direction, the first voxel past a brick's face counts as not visited and reads 0.
It takes the grid as 256 voxels an axis, as this fixture's is. By the same march it lets 0.0203 more light through on
average, far past 3 standard errors, so both AC1 and AC4 fail on it. If the change rewrites that line the twin reads BLOCKED
and goes to a blind redraft.

AC2 and AC3 have no planted program: the brick buffer and the brick skip they would change don't exist at the base. The
merge base is their wrong program, since it takes no smoke grid without `dims`.

## Not held here

- The dense and sparse live views at 512³, which the issue gives to a renderer test.
- The count against main's own per-voxel tracker, which the issue asks of the PR.
- The suggested case of two overlapping boxes: no criterion names it.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4001 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4001/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`; a build with no grant reads `INCONCLUSIVE:`. AC2 and
AC3 read `BLOCKED:` off macOS, and AC2 also where the adapter grants no `ray_query`.

Not run: this job ran no build, test, type check or lint. The counts and means above come from a separate script of the same
arithmetic. The reading at the base is owed.
