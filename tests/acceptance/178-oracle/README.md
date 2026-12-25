# Acceptance tests for #178, Oracle lane: upstream tests, pinned by commit, run against our finals

Written blind, by a job that never saw an implementation of #178, from:

- issue #178 (its Scope, twenty criteria, Proof and Oracle lines);
- its design sections (`node scripts/design-section.mjs --issue 178`): Path-traced finals, Decided (its rows on
  outside renderers as local test oracles and on path-traced finals), Export, Check input: export kinds, Export:
  path-traced finals and Operator output: light response;
- its Oracle page, `doneright/oracles/issues/178.md` on branch `doneright` of `DeepBuildAI/deepbuild`, which links
  upstream tests to criteria 1 (`#178.77c585cd`), 8 (`#178.1d1a2450`) and 9 (`#178.4bb2de0c`);
- those files, read from their vendor copies on that branch;
- for surfaces only, at `5d95d0cd90` (the base `a98f272d5d` plus the blind main suite): `tests/acceptance/178/`
  (README, `helpers.ts`, `fixtures.ts`, `reference.ts`), whose helpers this suite imports;
  `tests/acceptance/1783-oracle/README.md` and `tests/acceptance/157-oracle/README.md`, for an Oracle suite's shape;
  and, at the base, `crates/deep-canvas-scene3d/src/light.rs` and `spec.rs` (a point light's `power` in lumens and its
  intensity in candela as lm ÷ 4π; a material's `emission` × `emission_strength` in linear RGB; the `double_sided`
  flag), `scripts/parity-suite.json` (the outside tools' private runners) and the private-runner setting the base's
  suites read (`DEEP_PRIVATE_RUNNER`, else `~/.deepbuild/private-runner`, as in `tests/acceptance/2216/helpers.ts`).

No other worktree, branch, pull request, stash or transcript was read. #136's rule applies: a linked test counts only
when run against our output, so every case here renders a final through `deep-gpu run` and reads that final's
`linear` target. No upstream engine renders anything: the upstream renderer only reads its own scene files, through a
private runner. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

Scope: criteria 1, 8 and 9, the three the Oracle page links. The other seventeen have no upstream test and stay with
`tests/acceptance/178/`, which also holds 1, 8 and 9 on its own fixtures.

## Sources

| Criterion | Upstream, pinned | File | Cases | Use | License |
|---|---|---|---|---|---|
| 1 | the upstream path tracer, commit `b4ce9687e6c695f5582997c61b0c66cf064bdb4a` | its CPU integrators' test file, the one the Oracle page links | its analytic test scenes: a closed sphere of diffuse albedo 0.5 seen from inside, lit by one point light at its centre, by four sharing that power, or by its own emission of 0.5, each with radiance 1 under global illumination, rendered at depth 8 and required at an image mean within 0.025 of 1 | port: `ac1-closed-enclosures.test.ts` | Apache-2.0 |
| 8 | the upstream renderer, commit `0a185570987c77ae54d4f77fa7888f08609e2b96` | its BSDF render tests' `tests/files/render/bsdf/glossy_furnace.blend` (git blob `133eff8b93fd618758652de6bb63d0dba0225a61`) and `metallic_furnace.blend` (blob `f6060d43e85df43a7171d6412c6a4dc1eddd95a7`), their stored renders and its render test script | each scene whole | run on our code: `ac8-metal-furnaces.test.ts` | GPL-2.0-or-later; its test data is read at test time only |
| 9 | the same commit | `tests/files/render/bsdf/glass_furnace.blend` (blob `86dca889eade70d22bafbf99153393e2d39a6734`), its stored render and the same script | the scene's near-clear column | run on our code: `ac9-glass-furnace.test.ts` | the same |

No upstream code or test data is in this folder. The path tracer's file is Apache-2.0, but a blind suite's file
carries no comment, so its cases are written again here in this suite's own words and values, and this table is their
provenance. The renderer is GPL: its scenes are fetched at test time, by blob from `DeepBuildAI/deepbuild`, into
`~/.deepbuild/fetched/oracle-178/<sha256>.blend` outside the repo, checked against the SHA-256 pins in `helpers.ts`,
and only read, through the private runner below; nothing of them is committed, and the code that drives the renderer
lives in that private runner, as the Decided row on outside renderers says.

## The upstream cases as ours

### Criterion 1: the analytic enclosures (`ac1-closed-enclosures.test.ts`)

Upstream holds a diffuse enclosure seen from inside to its closed form: with albedo a everywhere, a surface lit by its
own emission e has radiance e ÷ (1 − a), and a sphere of radius r lit by intensity I at its centre has a·I ÷ (π r²)
direct, so a·I ÷ (π r² (1 − a)) with every bounce. Ours, with our own values, at a 40 × 30 frame:

- **The emitting room:** six white slabs closing a 2.8 × 2.2 × 3.6 m room, every surface Lambertian of albedo 0.47
  (`specular_level` 0, `diffuse_roughness` 0) emitting 0.53, seen by a perspective camera of 80° inside it, a dark
  sky outside. Any closed enclosure of one albedo and one emission has the closed form, so the room is built of
  `mark.box@1` slabs whose inner faces are their front faces. Its radiance is 0.53 ÷ 0.53 = 1.
- **The lamp-lit shell:** a `ball@1` of radius 1.6 m of the same Lambertian, `double_sided`, seen from inside by an
  orthographic camera 0.6 m wide, lit by three `light.point@1` at its centre with `radius` 0 and shares of 1/6, 2/6
  and 3/6 of 4π² r² (1 − a) ÷ a ≈ 113.97 lm. A point light's intensity is lm ÷ 4π, so its radiance is 1.

Each renders as a final at 1,024 samples with the final's defaults (8 bounces, roulette after 3). Upstream's own
statistic is kept, the image's mean, per channel, held to criterion 1's band, 1%, instead of upstream's 0.025. The
8 bounces leave at most 0.47⁸ ≈ 0.24% of either radiance untraced.

Twins, the main suite's for criterion 1: `path_cut_short` keeps at most 1 − 0.47⁴ ≈ 95.1% of either radiance, and
`roulette_without_reweight`, with survival following the path's throughput, loses nearly all of the ≈ 4.9% that lies
past bounce 3. Each must fail both enclosures, naming `room_lambert` and `shell_lambert`.

### Criteria 8 and 9: the furnace scenes (`ac8-metal-furnaces.test.ts`, `ac9-glass-furnace.test.ts`)

Upstream's harness renders each scene with its own engine at 64 samples and compares the image with its stored render,
failing over 0.016 on more than 1% of pixels. Each scene is a 3 × 3 grid of radius-1 spheres in a world of one uniform
grey, 0.8, so the stored render is the furnace's answer: in the metal renders each sphere's mean is within 0.1 code
values of the background's. Run on our code, each scene is read by the upstream renderer, translated into our
document and rendered as our final at 1,024 samples, and every pixel channel of its `linear` target must be at the
scene's background within 1%; a miss names the item and material the object-ID pass shows there. Every translated
sphere must also show in that pass, so a camera that misses them can't pass on the background alone. The translation
(`furnaceOf`):

- **Camera:** a perspective camera fitted to the larger side, at its world position and looking down its −Z; its
  field of view is 2 atan(sensor width ÷ 2 ÷ lens) across the larger side, as our `fov` spans it. Upstream's Z up turns
  to our Y up, (x, y, z) to (x, z, −y); a camera rolled off that up isn't translated.
- **Frame:** the scene's resolution at its percentage, 128 × 128.
- **World:** one grey background, its colour times its strength, becomes the uniform environment's `intensity` (0.8)
  over the main suite's environment of radiance 1.
- **Meshes:** each is a sphere (equal dimensions), drawn as our `ball@1` of half its dimension at its world position.
  Upstream's meshes are flat-shaded icospheres; a furnace's answer holds for any shape.
- **Shaders:** a white glossy shader or a white F82 metal (base and edge tint 1), both multiple-scattering GGX, becomes
  `material@1 {base_color 1, metallic 1, roughness}`, named `metal_r<roughness × 1000>`; a white glass becomes
  `{base_color 1, metallic 0, roughness, transmission 1, ior}`, named `glass_r<roughness × 1000>_ior<ior × 1000>`.
  Anisotropy, a thin film or any linked input isn't translated, and the test says which.

Criterion 8 renders both metal scenes, white metal at roughness 0, 0.1, 0.125, 0.25, 0.3, 0.4, 0.5, 0.75 and 0.95.
Its twin is the main suite's `specular_without_ms_compensation`, run on the metallic scene, which must fail naming the
roughest metal, `metal_r950`.

Criterion 9 renders the glass scene's near-clear column: roughness 0.1 (α 0.01) at ior 1.1, 1.5 and 2.5. The issue
promises 1 for clear glass (criterion 9) and multiple-scattering compensation for the specular lobe (criterion 8), and
holds rough transmission to its own albedo by quadrature (criterion 19), not to 1, so the six rough spheres would ask
more than the issue does; a GGX interface at α 0.01 loses no energy the band can see. The main suite's twin for
criterion 9, `thin_film_outside_refraction`, has nothing to act on here: every upstream glass has a thin film of
thickness 0. So this case's twin is `path_cut_short`: a path stopped after 2 bounces drops the light that leaves the
glass after an inner reflection, at least about 15% at the centre of the ior 2.5 sphere, which must fail naming
`glass_r100_ior2500`.

## Not ported

- The upstream path tracer's other integrators (volumetric, simple, bidirectional, Metropolis) and its nine samplers:
  a final has one integrator and one sampler. Its one-light and four-light cases are both in the shell's three
  unequal lights.
- The comparison with the stored renders, which are upstream's own regression images under its display transform,
  not our output's. The glass render is noisy at 64 samples: a uniform image is off it by more than 0.016 at 4.1% of
  its pixels, so it would fail a converged furnace.
- The glass scene's rough spheres (roughness 0.25 and 0.75), as above.
- The scenes' samples (64), bounce limits (1,024), pixel filter and view transform: a final takes its own.

## Planted programs

None added. The twins are the main suite's (`tests/acceptance/178/README.md`, Planted programs), each reached through
`deep-gpu run --planted <name>`:

| Name | What it does wrong | Here |
| --- | --- | --- |
| `path_cut_short` | stops every path after 2 bounces | both enclosures (criterion 1); the near-clear glass (criterion 9) |
| `roulette_without_reweight` | ends paths by roulette and leaves the survivors' weight as it was | both enclosures (criterion 1) |
| `specular_without_ms_compensation` | traces the specular lobe without its multiple-scattering compensation | the metallic furnace (criterion 8) |

## The runner

The furnace files need the upstream renderer's command-line build and a private runner that drives it, kept outside
the repo: an executable `scene-read/run` in the private runner (`$DEEP_PRIVATE_RUNNER`, else
`~/.deepbuild/private-runner`). `run <scene> <out.json>` opens the scene in the upstream renderer in the background,
with factory settings and the scene's own scripts off, and writes `out.json`, exiting 0:

```json
{
  "tool": {"version": "<the renderer's version>"},
  "render": {"resolution": [128, 128], "percentage": 100},
  "camera": {"type": "PERSP", "lens": 60, "sensor_width": 36, "sensor_fit": "AUTO", "matrix": [[4 numbers] × 4, the world matrix by rows]},
  "world": {"node": "<the world output's surface node type>", "inputs": {"<socket name>": <its value>}, "linked": ["<linked socket names>"]},
  "objects": [{"name": "…", "type": "MESH | CAMERA | …", "matrix": [[…] × 4], "dimensions": [x, y, z], "material": "<first slot's material>"}],
  "materials": {"<name>": {"node": "<the material output's surface node type>", "distribution": "…", "fresnel_type": "…", "inputs": {…}, "linked": […]}}
}
```

Objects hidden from the render are left out. Without the executable, or when it can't start, exits non-zero or
writes nothing, a furnace test ends `BLOCKED:` naming it, with one unblock ask. A scene neither cached nor fetchable
(`gh` signed out, or no read access to `DeepBuildAI/deepbuild`) ends `BLOCKED:` with its own ask. The enclosures need
no runner.

## Readings where the issue and the design leave a choice

- The surfaces are the main suite's: a final is a `view3d` call with `class: "export"` and `export: {frames:
  "path_traced", path: {samples}}`, run with `--ray-verdicts` and, for twins, `--planted`; `linear` is the frame's
  traced light as f32 RGBA; `ids` is the object-ID pass with its `picks`; a final whose adapter grants no
  `ray_query` reads `BLOCKED:`.
- A `double_sided` material is lit and seen on its back face in a final as in real-time light, so the shell seen from
  inside is its Lambertian.
- A `light.point@1` of `radius` 0 is a point light with no emitter to hit, its `power` in lumens as at the base, and a
  `range` of 100 m windows nothing at 1.6 m.
- `emission` × `emission_strength` is radiance in the `linear` target under the main suite's look, as the main suite's
  emissive backdrop reads it.
- `roulette_without_reweight` fails the enclosures when survival follows the path's throughput. A roulette whose
  survival ignores the throughput, say a fixed 0.9 after bounce 3, loses 0.79% of the room's radiance, inside the
  band, so this twin would read as passing; the albedo can't rise to catch it, since 8 bounces would then leave more
  than 1% untraced.

## Run

```sh
npm ci --offline --ignore-scripts         # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/178-oracle \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/178-oracle/tsconfig.json
```

Set `DEEP_PRIVATE_RUNNER` first when the runner isn't at `~/.deepbuild/private-runner`. Each file builds `deep-gpu`
with the test seam through the main suite's `useGpu` (`scripts/lease`). Off macOS every
test reads `BLOCKED:`; a build with no grant reads `INCONCLUSIVE:`. `lane.json` runs the folder alone: it shares the
GPU. `BASE-FAILURE.txt` is the run at the base.
