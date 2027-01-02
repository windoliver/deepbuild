# Acceptance tests for #4015: baked mesh SDF indirect fallback for GPUs without ray queries

Written blind, before any implementation, from issue #4015 (its Scope, Fields, design line and four acceptance
criteria), the design sections it links (`node scripts/design-section.mjs --issue 4015`: Light: ray traced, Light probe
`light.probe@1`) and the base commit `f04a3294fe` ("Merge pull request #6613 …"). No other branch, worktree, pull request
or session's work was read. The implementer never edits these files; a dispute goes to this job's blind redraft
(AGENTS.md, Proof).

## What was read

- Issue #4015, live. Its oracle page (`doneright/oracles/issues/4015.md` on `DeepBuildAI/deepbuild`, branch `doneright`)
  answered 404 to `gh api` from this machine, and the local oracle zip holds nothing for #4015, so nothing is ported.
  The criterion it covers says its own expected values (analytic sphere and box distances), which the suite checks.
- For surfaces and patterns only: `tests/acceptance/4014/` (`deep-gpu run` through the test seam, `--ray-verdicts`,
  `receipt.light`, pixel hashes on seek vs play, the look), `tests/acceptance/140/gpu/` (`--withhold <feature>`, the
  adapter reply's `granted` and `withheld`), `tests/acceptance/447/` (a light job's tool run by its `serve` protocol, the
  `light_inputs` call and the `bakes` the view takes), `tests/acceptance/1832/README.md` (planted wrong programs).
- At the base, for names and defaults only: the seam's feature table (`crates/deep-gpu/src/seam.rs`: `ray_query`), the
  receipt's light (`crates/deep-scene3d-render/src/rays.rs`: `rays | without_history`), the golden and decide calls
  (`crates/deep-gpu-layer/src/golden.rs`), the asset tools' job protocol (`packages/jobs/asset-tools/mesh/serve.mjs`),
  the profile's up axis (`crates/deep-canvas-scene3d/src/profiles.json`: `+Y`) and the orthographic camera's
  `view_width` (`crates/deep-canvas-scene3d/src/pointer.rs`).

## Run them

```sh
npm ci
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4015 \
  ac1-sdf-bake.test.ts --testTimeout=1800000
```

That bake test runs on any machine (node only, no GPU) and writes this machine's reading to
`$DEEP_4015_READINGS/reading-<platform>-<arch>.json` (default `target/acceptance-4015-readings/` in the checkout) once
its distances pass. Criterion 1's hash half needs an arm64 reading (the Mac or the Spark) and an x86_64 one (an x86_64
machine, or the Mac's x86_64 node under Rosetta: `arch -x86_64 <an x86_64 node> …`, which gives `process.arch` `x64`)
made from the same committed `packages/jobs/asset-tools` tree. Copy both files into one folder, then:

```sh
DEEP_4015_READINGS=<that folder> node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4015 ac1-arch-hashes.test.ts
```

Without both readings of one tool tree it reads `BLOCKED`, naming what the folder holds, never `PASS`.

The GPU files, on the reference Mac:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/4015 \
  ac2-corner-fallback.test.ts ac3-ac4-golden-refusal.test.ts --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4015/tsconfig.json
```

Each builds `deep-gpu` with the test seam through `scripts/lease`. Off macOS they read `INCONCLUSIVE`. Criterion 3 blesses
its golden from a frame drawn with rays, so a GPU without ray-tracing units reads `BLOCKED` there, naming what the
adapter granted. `lane.json` runs the folder alone. `BASE-FAILURE.txt` says what the base does.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space
collapsed. `twins.json` names the planted program.

| AC | ID | File | Surface, expected value, and the wrong programs it fails on |
|---|---|---|---|
| 1 | `#4015.c902030c` | `ac1-sdf-bake.test.ts` | The `mesh.sdf@1` tool on a 128 × 64 UV unit sphere and a 2 m box (half extent 1) at resolution 32: the field is keyed by the mesh's SHA-256, at most 64 a side, its bounds hold the shape with 5 cm to spare, and at 4,096 seeded points spread over its cell centres' span the field read trilinearly is within `sqrt(3) × cell` of `\|p\| − 1` and of the analytic box distance, with points on both sides. The same mesh baked twice hashes the same. Fails on the base (no tool), an unsigned field, a field with the sign turned over, distances in cells, and bounds that clip the shape |
| 1 | `#4015.c902030c` | `ac1-arch-hashes.test.ts` | The readings above: the sphere's and the box's output SHA-256 on arm64 equal those on x86_64 at one tool tree. Fails on output that depends on the machine (a platform's math, a hash map's order, a thread count); lacking either reading, `BLOCKED` |
| 2 | `#4015.0c6109ff` | `ac2-corner-fallback.test.ts` | `deep-gpu run --withhold ray_query`, the niche (below) rendered back with its fields: `receipt.light` is `sdf_fallback`; along each of the four diagonals, at 0, 0.3, 0.55, 0.75, 0.88 and 0.95 of the way from the centre to a corner, the ratio of its linear luminance to the probe-only frame's never rises by more than 0.005, never passes 1.005 and is 0.9 or less at 0.95. Then the niche with a drifting cube at 2.5 s has one pixel hash played from 0 and sought from 5 s, both `sdf_fallback`. Fails on the base (un-occluded ambient: the ratio is 1 everywhere, and the light reads `without_history`), occlusion that brightens or oscillates toward a corner, a receipt that names another light, and anything carried between frames |
| 3 | `#4015.a5a14ebc` | `ac3-ac4-golden-refusal.test.ts` | `decide` blesses the niche's golden from a frame drawn with rays (`receipt.light` `rays`) and `golden` passes that frame against it. Then, with ray queries withheld, the frame reads `sdf_fallback` and `golden` on it, perceptual and `oracle: "hash"`, is refused (`outcome: "refused"`, or a verdict `BLOCKED`, `INVALID` or `INCONCLUSIVE`), naming both `sdf_fallback` and `rays`. Fails on the base and on any check that reads `PASS` or `FAIL` by pixels across the two lights |
| 4 | `#4015.bd89e750` | `ac3-ac4-golden-refusal.test.ts` | `sdf_fallback_omits_light` in the withheld run must fail criterion 3's check, naming the receipt or the golden |

## Assumed surfaces

The base lacks each of these. The tests read nothing else it lacks.

1. **The job's tool** `packages/jobs/asset-tools/mesh/run-sdf.mjs`, speaking `serve.mjs`'s protocol as `run-light.mjs`
   does: in, `{params: {mesh: <sha256 of the glb>, resolution: 32}, inputs: {mesh: <glb, base64>}}`; out,
   `{outputs: {field, report}}`. `field` is `resolution[0] × resolution[1] × resolution[2]` little-endian f32 signed
   distances in metres, negative inside, x fastest then y then z, each at its cell's centre
   `lo + (i + 0.5) × (hi − lo) / n`. `report` is JSON holding at least `{mesh, resolution: [n, n, n], lo, hi}`. The
   output hash is the SHA-256 of `field`'s bytes. The cell the tolerance uses is the largest of the three axes'.
2. **`{call: "sdf_inputs", doc}`** on `deep-gpu run`: `{meshes: [{item, mesh, glb}]}`, one row per static mesh, `glb` a
   file in `out` holding that mesh in the item's own space and `mesh` its SHA-256, as `light_inputs` gives a light job's
   inputs.
3. **`sdfs: {<mesh sha256>: <path of a field>}`** on `view3d`: the baked fields a frame traces, as `bakes` gives a grid.
4. **`receipt.light: "sdf_fallback"`** where SDF cone tracing stands in for ray queries, and not where the light policy's
   `effects` hold neither `ao` nor `gi` (the probe-only frame: the same niche with `effects: ["shadows"]`).
5. **The `golden` call refusing across lights**: its reply carries `outcome: "refused"` or a verdict of `BLOCKED`,
   `INVALID` or `INCONCLUSIVE`, and names both lights.
6. **The planted name** `sdf_fallback_omits_light`, given to `deep-gpu run --planted`: the fallback draws as before but
   its frame key and receipt leave `light: sdf_fallback` out.

## The niche

A 4 × 4 m white back plate (ρ 0.7, matte) at z = 0 with four white walls 1.5 m deep standing out of it toward the
camera, open to a white sky (ambient 1). No lamp: all of the picture is ambient or bounced light, so occlusion is all that
changes it. An orthographic camera on the +z axis looks down −z with `view_width` 4, so at 256 × 256 the plate fills the
picture, 64 px a metre, and the walls are seen end on. The niche is symmetric, so which way the picture is turned or
flipped does not matter: each diagonal runs from the plate's centre to a corner where three faces meet. Each reading is
the mean linear luminance of a 3 × 3 patch. The seek half adds a 0.5 m cube drifting along x from −1.2 m to 1.2 m over
5 s, 0.6 m out from the plate.

## Readings

- **Probe-only shading** is the same niche, fields and withheld run with `effects: ["shadows"]`: no ambient occlusion
  or bounce from rays or their stand-in, which is what the base draws when a GPU has no ray queries.
- **Monotonic darkening** allows 0.005 of slack a step and requires the corner's ratio at 0.9 or less: at 0.95 of the
  way a point is 10 cm from two 1.5 m walls, which hide about half its sky.
- **Canonical** frames are render-backs, 4 samples, no history.
- Criterion 1's sphere is faceted by at most `1 − cos(π / 64)` ≈ 1.2 mm, far under a 32-cell field's diagonal (~0.12 m).
