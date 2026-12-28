# Acceptance tests for #178: path-traced finals

Written blind, before any implementation, from issue #178 (its twenty acceptance criteria and Proof line), the design
section it links (Export: path-traced finals, with its fields and semantics, through `node scripts/design-section.mjs
--issue 178`), its oracle page, its dependency issues and the base commit `a98f272d5d` ("Merge pull request #6162 …"). No
other branch or worktree was read. The implementer never edits these files; a dispute goes to this job's blind redraft
(AGENTS.md, Proof). `TASTE.json` is the one file anyone adds here, and only to record the taste call.

The oracle page's upstream tests (criteria 1, 8 and 9) belong to the separate `tests/acceptance/178-oracle/` job. These
files hold those three criteria on our own fixtures too, against reviewed CPU references in `reference.ts`.

## Criteria

| AC | ID | File | Tests | Planted twin |
| --- | --- | --- | --- | --- |
| 1 | `#178.77c585cd` | `ac1-furnace-cornell.test.ts` | the diffuse white furnace at 1 within 1%; the Cornell box against the f64 CPU path tracer within 1% per 16 × 16 block | `path_cut_short`, `roulette_without_reweight` |
| 2 | `#178.9308b47c` | `ac2-replay.test.ts` | frames 10 to 20 twice, byte-identical, and frame 15 alone equal to frame 15 of the sequence; batches of 16 and 64 give one hash | `seed_from_render_order`, `batch_partials_summed` |
| 3 | `#178.a43a1f98` | `ac3-match.test.ts` | the true final passes final.match | `final_camera_off_2deg`, `final_light_1ev_bright` |
| 4 | `#178.15a8356d` | `ac4-finite-cache.test.ts` | a second export of the same final traces no frame | `nan_in_frame_12` |
| 5 | `#178.47a59047` | `ac5-blocked-oracle.test.ts` | BLOCKED on a software adapter and on a GPU without ray queries; the outside still as a reading that gates nothing | `final_falls_back_to_raster` |
| 6 | `#178.48f80a37` | `ac6-envelope.test.ts` | the envelope stand-in's 1080p final within 60 s a frame and 4 GB | none named; the budget judge's twin in AC16 |
| 7 | `#178.5105e83c` | `ac7-light-response.test.ts` | refused with `light_response_in_final` naming the part, before any frame; renders without the response | `default_lobe_for_light_response` |
| 8 | `#178.1d1a2450` | `ac8-metal-furnace.test.ts` | white metal at roughness 0, 0.5 and 1 at 1 within 1% | `specular_without_ms_compensation` |
| 9 | `#178.4bb2de0c` | `ac9-glass-furnace.test.ts` | clear, dispersive and iridescent glass at 1 within 1% | `thin_film_outside_refraction` |
| 10 | `#178.f82e122d` | `ac10-attenuation-prism.test.ts` | the 4 cm slab is [0.5, 0.8, 1] × the 2 cm slab within 1%; the prism's three images within 1 px of the f64 trace | `one_ior_for_every_channel` |
| 11 | `#178.0900a9fa` | `ac11-denoise-replay.test.ts` | denoised frames 10 to 20 twice, byte-identical; frame 15 alone traces one frame and equals the sequence's | `denoiser_reads_previous_frame` |
| 12 | `#178.5a95323f` | `ac12-albedo-sphere.test.ts` | lone diffuse spheres at 0.25, 0.5 and 1 read their base color within 1%, denoised | `denoise_multiplies_albedo_again` |
| 13 | `#178.b0d849ef` | `ac13-denoise-keys.test.ts` | denoised and undenoised are two keys, each receipt naming its denoise; no cached undenoised frame for a denoised request | `final_key_omits_denoise` |
| 14 | `#178.6350e422` | `ac14-receivers.test.ts` | the lamp contributes exactly 0 outside its room, and its casters hold as in raster light | `receivers_on_light_samples_only` |
| 15 | `#178.1c504593` | `ac15-delta-albedo.test.ts` | the checker's edge contrast through glass and in a mirror within 10% of the 4,096-sample reference | `denoise_albedo_one_at_delta_hit` |
| 16 | `#178.3e556c0a` | `ac16-budgets.test.ts` | 1,024 samples under 60 s a frame and 4 GB; 64 samples with `oidn` under 10 s a frame; final.match under 0.5 s a frame | none named; the judge fed a frame 1 s over its limit |
| 17 | `#178.18e2a6b6` | `ac17-nets.test.ts` | every power-of-two prefix from 2 to 1,024 is a (0, m, 2)-net for 64 pixels and 8 groups | `sampler_hash_per_sample` |
| 18 | `#178.554f517f` | `ac18-convergence.test.ts` | RMS error falls at least 8× from 16 to 256 samples; GPU sampler equals the CPU reference over 4,096 invocations | `sampler_hash_per_sample` |
| 19 | `#178.daebae67` | `ac19-lobes.test.ts` | χ² at p ≥ 0.01 / 54 and the albedo within 4 standard errors for 6 lobes × 3 roughnesses × 3 views | `specular_pdf_without_jacobian`, `fiber_draws_uniform_sphere` |
| 20 | `#178.027ba4ac` | `ac20-taste.test.ts` | the four pictures from the renderer's own output, and the one recorded taste call on them | none; INCONCLUSIVE until `TASTE.json` names this run's pictures |

`twins.json` maps each criterion's ID to its planted programs.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/178 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/178/tsconfig.json
```

Each GPU file builds `deep-gpu` with the test seam (`cargo build --locked -p deep-gpu-layer --bin deep-gpu --features
test-seam`) through `scripts/lease`; `ac6-envelope.test.ts` and `ac16-budgets.test.ts` build it with `--release`. A
build with no grant reads `INCONCLUSIVE:`. Off macOS every GPU test reads `BLOCKED:`, and on a Mac whose adapter grants
no `ray_query` every final reads `BLOCKED:`. Nothing missing or unrun passes. `lane.json` runs the folder alone: it
shares the GPU, and its two timed files read the reference Mac's limits.

## At the base

`BASE-FAILURE.txt` holds the attempt at `a98f272d5d`: the type check passes, and the suite did not run, since the
throttle gave no test grant within its 60-minute wait. That is INCONCLUSIVE, not a pass. The base's `crates/` name no
`path_traced` final, `final_sampler`, `final_lobe` or `light_response_in_final`, so every GPU test is expected to fail
there on its first final; only AC16's test of its own judge calls no binary.

## Assumed surfaces

The issue and the design name the fields (`frames: path_traced`, `path {samples, bounces, roulette_after, denoise}`,
`match {iou, exposure}`), the receipt's `final {frame_hashes, samples, denoise, match}`, `light_response_in_final`,
final.match and frames.finite. They name no call to ask for a final, no sampler or lobe probe and no planted programs.
These are the natural extensions of the base's `deep-gpu run` surface, used the same way in every file:

1. **A final** is a `deep-gpu run` `view3d` call with `class: "export"` and `export: {frames: "path_traced", path:
   {samples, bounces?, roulette_after?, denoise?, batch?}, match?: {iou, exposure}}`, beside the base's `doc`, `look`,
   `size`, `fps`, `from`, `frames`, `capture`, `targets`, `receipt: true` and `assets: {sha: path}`. `path.batch` is the
   batch size the export sets, in samples. Every final runs with `--ray-verdicts` planting `{"hardware": "yes",
   "emulated": "no"}`, as #474 was closed as not planned.
2. **The store.** `store: <folder>` is the asset store the final keeps its frames in, by hash; an empty folder is an
   empty store. A final that fails or is refused writes nothing there.
3. **Targets.** `linear` is the frame's traced light, denoised when `denoise: oidn`, before anything drawn after
   lighting, as f32 RGBA; `ids` is the object-ID pass with its `picks`; `final` is the PNG. Each file is named by its
   SHA-256, as at the base.
4. **The receipt.** `receipt.final` holds the design's `frame_hashes` (frames `from` onward), `samples`, `denoise`
   (`"none"` or `{tool: "oidn@<version>", weights: <sha256>}`) and `match: [{frame, item, iou, ev}]`, and adds `traced`
   (the frames whose light this run traced; empty on a cache hit), `keys` (one frame key per frame), `timing: {match}`
   (final.match's seconds per frame) and, with an oracle still, `oracle: [{frame, ev}]` (the final's mean log luminance
   minus the still's, in EV).
5. **Failures.** A final whose checks fail answers `{code: "failed", issues: [{check, frame, item?, iou?, ev?}]}` with
   `check` `final.match` or `frames.finite`. A film with a part under a light response answers `{code:
   "light_response_in_final", part}`. A final with no ray queries answers `{code: "blocked", reason}`.
6. **The outside still.** `oracle: {still: <sha in assets>, frame}` hands final.match the outside path tracer's still of
   that frame. Its runner is not set up here, so AC5 gives it a stand-in: the real-time frame's PNG darkened by 2 EV.
7. **The sampler probe.** `{call: "final_sampler", seed, frame, pixels: [[x, y]], samples, groups}` answers `{values:
   <sha>}`, a `<sha>.u32` file of the final's own sampler, ordered pixel, sample, group, dimension, two dimensions a
   group.
8. **The lobe probe.** `{call: "final_lobe", lobe, roughness, view, mode: "draw", count}` answers `{samples: <sha>}`, a
   `<sha>.f32` file of x, y, z, pdf and f·cos ÷ pdf per draw, a draw with no direction having pdf 0;
   `{…, mode: "eval", directions: <f32 x, y, z file>}` answers `{values: <sha>}`, pdf and f·cos per direction. The
   local frame has the normal on +Z, the view at (sin θ, 0, cos θ) and, for the fiber, the tangent on +X. `lobe` is one
   of `diffuse` (base 1, `diffuse_roughness` r), `specular` (white metal, roughness r), `coat` (coat 1, `coat_roughness`
   r), `sheen` (weight 1, white, roughness r), `transmission` (transmission 1, ior 1.5, roughness r) and `fiber` (hair,
   melanin 0, `roughness` and `azimuthal_roughness` r).
9. **Planted programs** are reachable only through `deep-gpu run --planted <name>`, as at the base.
10. **The envelope's scene.** #99 is open and no envelope scene is in the checkout, so AC6 renders a stand-in: the product
    fixture with a subsurface skin ball, a hair card, a fog `volume@1` and a `physics.world@1` whose `outputs` bind a
    falling ball's pose to the drawn item of the same name.

## Planted programs

| Name | What it does wrong | Criterion |
| --- | --- | --- |
| `path_cut_short` | stops every path after 2 bounces | 1 |
| `roulette_without_reweight` | ends paths by roulette and leaves the survivors' weight as it was | 1 |
| `seed_from_render_order` | seeds paths by the frame's place in the render, not its index | 2 |
| `batch_partials_summed` | sums each batch's partial sum into the pixel, not one sample at a time | 2 |
| `final_camera_off_2deg` | turns the final's camera 2° | 3 |
| `final_light_1ev_bright` | traces every light 1 EV bright | 3 |
| `nan_in_frame_12` | writes a NaN into frame 12's traced light | 4 |
| `final_falls_back_to_raster` | draws raster light where no ray query runs | 5 |
| `default_lobe_for_light_response` | traces a part under a light response with the default lobe | 7 |
| `specular_without_ms_compensation` | traces the specular lobe without its multiple-scattering compensation | 8 |
| `thin_film_outside_refraction` | adds the thin film's reflection without taking it from the refracted path | 9 |
| `one_ior_for_every_channel` | traces every channel at the material's ior | 10 |
| `denoiser_reads_previous_frame` | hands the denoiser the previous frame's color too | 11 |
| `denoise_multiplies_albedo_again` | multiplies the denoised output by the albedo input again | 12 |
| `final_key_omits_denoise` | leaves `denoise` out of the frame's key | 13 |
| `receivers_on_light_samples_only` | filters a light's receivers on light-sampled paths only | 14 |
| `denoise_albedo_one_at_delta_hit` | gives the denoiser an albedo of 1 at the first delta hit | 15 |
| `sampler_hash_per_sample` | draws each sample's numbers from a hash of that sample alone | 17, 18 |
| `specular_pdf_without_jacobian` | leaves the 1 ÷ (4 \|v·h\|) Jacobian out of the specular pdf | 19 |
| `fiber_draws_uniform_sphere` | draws fiber directions uniformly on the sphere, weighting by that pdf | 19 |

## Fixtures

All in `fixtures.ts`, written for this suite. The look has no tone map and an exposure of scale 1, so `linear` reads
radiance. The uniform environment is an 8 × 4 Radiance HDR of radiance 1 in every pixel.

- **The diffuse furnace (AC1, AC20):** a ball, a hemispherical bowl (a closed `lathe@1` shell) and a floor-and-wall
  inside corner, every surface white Lambertian, in the uniform environment.
- **The Cornell box (AC1):** an open-fronted box of axis-aligned slabs with a 0.6 m hole in its ceiling, white 0.5, red
  [0.5, 0.15, 0.15] and green [0.15, 0.5, 0.15] walls, a tall and a short block, lit only by the uniform environment,
  64 × 64 at 4,096 samples and 8 bounces.
- **The trio (AC8, AC9):** three spheres under an orthographic camera in the uniform environment.
- **The slabs (AC10):** two glass slabs, 2 cm and 4 cm, head-on before an emissive white backdrop, black sky.
- **The prism (AC10):** a 60° glass prism of side 12 cm (`hull@1`), ior 1.5 and dispersion 1, turned to minimum
  deviation, and a thin emissive line 0.35 m behind it outside the frame, seen only through the prism under an
  orthographic camera. The f64 trace (`reference.ts`) puts red, green and blue at 174.8, 180.8 and 187.1 px.
- **The product fixture (AC2 to AC5, AC11, AC13, AC16, AC20):** a stage, a glass ball, a gold ball and a red cube under a
  sun and the half-strength environment, the camera panning over 10 s. Each suite defines its own; this is ours.
- **The cel film (AC7):** a sphere under #485's cel light response, a floor, a sun.
- **The house (AC14):** two roofless rooms parted by a half wall, black everywhere but their white floors, dark sky,
  and one sphere lamp over room A whose receivers are room A and whose casters are one plate and the wall; a second
  plate beside it casts nothing.
- **The checker (AC15):** a 16 × 16 checker of tiles under a glass slab and before a mirror, in the environment.
- **The lone sphere (AC12):** one diffuse sphere, `specular_level` 0 and `diffuse_roughness` 0, in the environment.

## Readings

- **Furnaces:** every channel of every `linear` pixel, the environment's included, within 1% of 1; a failure names the
  item and material the object-ID pass shows there.
- **Cornell:** each 16 × 16 block's mean per channel against `pathTraceBlocks`, 2²² stratified cosine-sampled paths a
  block in f64, within 1% of the reference.
- **The prism:** per channel and row, the centroid within ±3 px of the brightest prism pixel, averaged over rows 100 to
  219, within 1 px of the trace.
- **Edge contrast (AC15):** the mean absolute difference of luminance between neighbours, over pixels 2 px inside the
  slab and the mirror.
- **Nets (AC17):** for each m from 1 to 10, each pixel and group, every elementary interval of 2⁻ᵃ × 2⁻ᵇ with a + b = m
  holds one of the prefix's 2ᵐ points.
- **Convergence (AC18):** e^u cos v over the unit square, whose integral is (e − 1) sin 1, from the u32 values ÷ 2³².
- **Lobes (AC19):** each case's 10⁶ draws binned on 32 cosθ × 64 φ cells; each cell's probability is the eval pdf
  integrated by adaptive 4 × 4 Gauss–Legendre in f64, split until a cell's two halves agree with it within 0.02 √E
  draws and its f·cos within 10⁻⁷, or until a half that holds draws expects under a thousandth of them is refined; cells
  expecting under 5 are pooled with the draws that found no direction; p from the regularized upper gamma function.
- **Budgets (AC6, AC16):** wall time per frame of the whole `deep-gpu` process over its frames, peak memory as
  `/usr/bin/time -l`'s peak memory footprint (1 GB = 10⁹ bytes), final.match's own seconds from the receipt. One reading
  each, judged by `judgeReading`: INCONCLUSIVE off the reference Mac or its conditions (`scripts/benchmark.mjs`
  `judgeMachine`), PASS within the limit, INCONCLUSIVE over a time limit while under one core was idle, FAIL otherwise.
  The merge base has no path-traced final, so there is no base reading to compare.

## The CPU references

`reference.ts` is reviewed test code: the f64 path tracer of axis-aligned Lambertian slabs, the prism's 2D refraction
trace in f64, the sampler, the net count, the regularized gamma function and the Gauss–Legendre cells.

The sampler the final must equal bit for bit (AC18) is: `mix(h, v) = lowbias32(h ^ v)`; a pixel's seed is
`mix(mix(mix(mix(mix(0, seed mod 2³²), ⌊seed ÷ 2³²⌋), frame), x), y)` and a group's `g = mix(pixel seed, group)`;
sample i of dimension d in that group is `owen(sobol_d(owen(i, mix(g, 0))), mix(g, d + 1))`, where `owen(v, s)` is the
bit reverse of the Laine–Karras permutation of the bit-reversed `v` with seed `s`, `sobol_0` is the bit reverse of the
index and `sobol_1` the second Sobol dimension.

## The taste call

`ac20-taste.test.ts` writes `product-final.png`, `product-realtime.png`, `white-furnace.png` and `glass-prism.png`
into `docs/evidence/178/` from the renderer's own PNGs and prints their SHA-256s. It stays INCONCLUSIVE until
`tests/acceptance/178/TASTE.json` records `{issue: 178, criterion: "#178.027ba4ac", verdict: "looks_right" |
"looks_wrong", who, when, screenshots: {name: sha256}}` naming exactly this run's four pictures; `looks_wrong` fails.
