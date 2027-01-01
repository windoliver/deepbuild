# Acceptance tests for #4005: caustics in path-traced finals without double counting

Written blind, before any implementation, from issue #4005, the design section it links (Export: path-traced finals in
`docs/canvas-primitives.md`, through `node scripts/design-section.mjs --issue 4005`), the shipped suites `4004/`,
`178/` and `1832/` for conventions and harness, and the base commit `c8410f1d2d`. No other branch, worktree, PR or
session was read. The implementer never edits these files; a dispute goes to this job's blind redraft (AGENTS.md,
Proof).

The issue's oracle page (`doneright/oracles/issues/4005.md`) was not available to this job, and the local oracle zip
holds no page for #4005, so this suite has no `oracle/` folder. The two criteria the page covers stay to be linked by a
job that can read it.

## Criteria

IDs are the first 8 hex digits of SHA-256 of each criterion's text (after `- [ ] `, trimmed, white space collapsed), as
`scripts/proof-change.mjs` computes them.

| AC | ID | File | Surface | Expected value | Wrong program |
| --- | --- | --- | --- | --- | --- |
| 1 | `#4005.65ff9735` | `ac1-caustic-flux.test.ts` | the floor's irradiance readout (surface 2) under the glass sphere and a 0.5° overhead sun: 64 samples with `path.caustics`, 16,384 with `unbiased: true` and no caustics, and 16 seeds of 64 samples each way | flux over the disk of 0.9 R under the sphere within 5% of the reference's; over the core disk of 0.25 R the mean per-cell variance across seeds without caustics at least 4 × that with them, the caustic mean within 10% of the reference's | the merge base (no `material@1.caustics`, no readout); glass that casts a black shadow; naive paths alone (variance ratio near 1); a manifold weight that drops Fresnel (flux off by about 10%) |
| 2 | `#4005.d2a30672` | `ac2-closed-box.test.ts` | the readout on the six inner faces of a closed black 1 m box holding the sphere and an 800 lm lamp, 256 samples with `path.caustics` | each channel's flux at most 1.01 × 800 lm, and at least 0.97 × 800 lm | the merge base; `manifold_without_naive_suppression`; a readout that writes zeros |
| 3 | `#4005.e0db4d93` | `ac3-replay.test.ts` | frame 10 of the sphere-on-floor final at 64 samples with `path.caustics.enabled: true`, rendered twice | the receipt's frame hash and the `linear` and `final` targets' hashes equal between the two; the `linear` target differs from the same frame without caustics | the merge base (caustics parsed but unused, so no difference); a solver whose starts depend on thread order |
| 4 | `#4005.ed7b967e` | `ac4-planted.test.ts` | criterion 2's box, the same function, under `--planted manifold_without_naive_suppression` | it fails, a channel's flux named as one that "exceeds 1.01 × the lamp power" | `manifold_without_naive_suppression` |

`twins.json` maps criterion 4, the one that names a planted program, to it.

The lower bounds are this job's guards against a vacuous program, not the issue's numbers: the black box absorbs
all the lamp's light, so a right integrator reads 800 lm there in expectation, and a readout of zeros would otherwise
pass criterion 2; the core mean in criterion 1 keeps a readout of zeros from a variance of 0. Criterion 3's "differs
without caustics" keeps a final that ignores `path.caustics` from passing a replay it never exercised.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4005 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4005/tsconfig.json
```

Each file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease`; a build with no grant reads `INCONCLUSIVE:`. Off macOS every test reads
`BLOCKED:`, and on a Mac whose adapter grants no `ray_query` every final reads `BLOCKED:`. Nothing missing or unrun
passes. `lane.json` runs the folder alone, since it traces finals on the GPU.

The suite was not run: this job ran no build, no test and no `tsc`. The base failure reading is owed. At the base
every test is expected to fail on its first final: the base parses `export.path.caustics` and `unbiased`, but names no
`material@1.caustics` and no `export.path.irradiance`, so criteria 1, 2 and 4 find no `receipt.final.irradiance`
(or a refusal of the unknown field), and criterion 3 finds the frame with caustics equal to the one without.

## Fixtures

Metres, Y up, in `helpers.ts`. Dark sky, no environment, the look with no tone map and an exposure of scale 1.

- **The glass sphere on a floor (AC1, AC3).** A `ball@1` of radius R = 0.1 at (0, 1.5 R, 0), glass (transmission 1,
  ior 1.5, roughness 0, `caustics: true`), over a `mark.box@1` floor 2 R × 0.02 × 2 R whose top face is y = 0, matte
  0.8. A `light.sun@1` of 1,000 lx, `angle: 0.5`, pointing straight down (`rot: [-90, 0, 0]`, as a spot with that
  rotation points down in the shipped suites). A ball lens of ior 1.5 focuses at 1.5 R from its centre, so the floor
  is at the paraxial focus and the caustic core is on the axis.
- **Caustic region and core.** Floor cells whose centres lie within 0.9 R (region) and 0.25 R (core) of the point under
  the sphere. Inside 0.9 R no direct sun reaches the floor, whatever the 0.5° sun's penumbra.
- **Reference noise.** Naive paths reach a 0.5° sun through the sphere with a chance of about 2 × 10⁻⁵ a sample, so the
  reference's 65,536 cells at 16,384 samples hit it about 10⁴ times in the region, about 1% noise in its flux.
- **The closed box (AC2, AC4).** Six black matte slabs 0.02 thick whose inner faces bound the cube [−0.5, 0.5]³ exactly,
  the same glass sphere at the origin, and a `light.point@1` of 800 lm, radius 0.02, white, at (0, 2 R, 0). The sphere
  takes about 6.7% of the lamp's light, so counting its caustic twice reads about 1.06 × the lamp power.

## Assumed surfaces

The issue names `material@1.caustics: bool = false`; the design names `path.caustics: {enabled, max_iterations,
max_chain}`, `path.unbiased` and the final's receipt. It names no fixture, no flux readout, and no way to measure
"caustic core" or "variance". These are this job's choices, the nearest extension of the base's `deep-gpu run` final
(178's `view3d` call with `class: "export"`, and its `path.beam`, which reads a share of light into the receipt):

1. **A final** is 178's call: `{call: "view3d", class: "export", doc, look, size, fps, from, frames: 1, capture:
   "every", targets: ["final", "linear"], receipt: true, store, export: {frames: "path_traced", path: {samples,
   unbiased?, caustics?: {enabled, max_iterations, max_chain}, irradiance?}}}`, run with `--ray-verdicts`
   `{"hardware": "yes", "emulated": "no"}`, after an `adapter` call whose `granted` must hold `ray_query`.
2. **The irradiance readout.** `export.path.irradiance: [{item, face, grid: [nu, nv]}]`, `item` a `mark.box@1` with no
   rotation, `face` one of `+x`, `-x`, `+y`, `-y`, `+z`, `-z`. The final adds `receipt.final.irradiance: [{item, face,
   grid, cells: <sha256>}]`, one entry a receiver, and writes `<sha256>.f32` in the run's `out` folder: nu × nv cells,
   cell (u, v) at index v × nu + u, three little-endian f32 a cell (R, G, B). u and v run along the face's other two
   world axes in the order x, y, z (for `±y`, u along x and v along z) from the face's lowest corner, the cells tiling
   the face exactly.
3. **A cell's value** is the irradiance, in lx a channel, onto the face from the side its outward normal points to, as
   the final's own integrator estimates it at a diffuse point there: next-event estimation, the manifold connections
   when `path.caustics` is on, and BSDF paths with all their bounces, over `samples` samples, each at a point uniform
   in the cell drawn from the final's sampler with (u, v) as its pixel. It is π × the radiance a white Lambertian
   surface there would leave, the receiver's own material ignored for the reading and kept for every other bounce. A
   white light of `power` P lm emits P in each channel of this unit; a sun of `illuminance` E lx gives E on a face
   square to it.
4. **Flux** is the sum of cell irradiance × cell area, in lm.
5. **Independent runs** differ only in the document's `seed`, which scrambles the sampler (design: Semantics).
6. **Unguided** means no `path.caustics` and no `path.guiding`; **the reference** is `path: {samples: 16384,
   unbiased: true}` with no caustics, whose naive paths are unbiased.
7. **Variance** is, for each core cell, the sample variance (n − 1) of its mean-of-channels irradiance across the 16
   seeds, averaged over the core's cells.
8. **Replay.** `receipt.final.frame_hashes` holds one hash for the one frame, and the reply's `frames[].linear` and
   `frames[].final` name the targets by SHA-256, as in 178.
9. **The planted program** is reached through `deep-gpu run --planted <name>`, as at the base.

| Name | What it does wrong | Criterion it fails |
| --- | --- | --- |
| `manifold_without_naive_suppression` | adds the manifold caustic connection and still counts the naive specular-to-light path that reaches the same lamp through the chain | 2 |

## Not covered

Only the four criteria are tested. No test renders dispersion (`dispersion > 0`, one wavelength a path sample), a
reflective caster, a chain of more than two refractions, or the real-time frame; no test compares against the outside
path tracer.
