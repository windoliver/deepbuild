# Acceptance tests for #475, Oracle lane: the upstream path tracer's analytic-scene check and the upstream renderer's ambient-occlusion scenes, run against our output

Written blind, by a job that never saw an implementation of #475, from:

- issue #475, live (its Scope, Fields, eleven criteria, Proof and Oracle lines);
- its design sections (`node scripts/design-section.mjs --issue 475`): Ray-traced light, Decided, Light and the light
  policy, Light: ray traced;
- its Oracle page, `doneright/oracles/issues/475.md` on branch `doneright` of `DeepBuildAI/deepbuild`, which links
  criterion 1 (`#475.67d6b2d6`) to the upstream path tracer's integrator tests and criterion 2 (`#475.e2ed9af3`) to the
  upstream renderer's two ambient-occlusion scene files and its render-test script, both "port";
- those three files, read from their copies under `doneright/oracles/vendor/` on the same branch; the two scene files
  were opened with the upstream renderer's app, headless, by a script of this job's that prints their objects and nodes;
- for surfaces and patterns only: `tests/acceptance/475/` at the base `fc90b9d43d` (README, `helpers.ts`, `fixtures.ts`,
  `reference.ts`, `meshes.ts`, `twins.json`), whose helpers, closed forms and planted names this suite imports, and
  `tests/acceptance/1783-oracle/README.md`; at the base, the lane scripts (`public-text.mjs`, `alone-lint.mjs`,
  `lanes-lists.mjs`) for their rules.

No other branch, worktree, pull request, stash or transcript was read. #136's rule applies: a linked test counts only
when run against our output, so each test here draws through `deep-gpu run` as the first draft does and holds what it
reads to the upstream check's kind of answer. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

Scope: criteria 1 and 2 only, as the page says. The other nine have no upstream test and stay with
`tests/acceptance/475/`.

## Sources

| Criterion | Upstream, pinned | File | Use | License |
|---|---|---|---|---|
| 1 `#475.67d6b2d6` | the upstream path tracer, commit `b4ce9687e6c695f5582997c61b0c66cf064bdb4a` | its CPU integrators' test, the one file the page links (`RenderTest.RadianceMatches` over its analytic test scenes) | port: `analytic-shadow.test.ts` | Apache-2.0 (its header) |
| 2 `#475.e2ed9af3` | the upstream renderer, commit `0a185570987c77ae54d4f77fa7888f08609e2b96` | its shader render tests' `ambient_occlusion` and `ambient_occlusion_only_local` scene files | port: `upstream-occlusion.test.ts`, with the upstream renderer's app | no notice in the files |
| 2 | the same commit | its render-test script for its path tracer, under `tests/python/` | port of its CPU-device reference only: `upstream-occlusion.test.ts` | Apache-2.0 (its SPDX line) |

No upstream code and no upstream test data is copied: each file was read for what it checks, then written again against
our surface with this suite's own scenes and values, so no file carries a license notice, and a blind suite's file
carries no comment: this table and the two sections below are the tests' provenance. The scene files are not shipped or
loaded by any test; the reference scene is built from nothing by `upstream_ao.py`.

## Criterion 1: an analytic scene's closed form

**What upstream checks.** Three scenes whose answer is known in closed form (a point light at the centre of a diffuse
sphere seen from inside it, the same light split into four lights of a quarter each, and a sphere that both emits and
reflects), each rendered by every integrator and sampler on a small film, whose mean must come within 0.025 of the
known radiance, 1. The upstream test holds a path tracer to an answer worked out by hand, not to another renderer.

**As ours** (`analytic-shadow.test.ts`). Criterion 1's scene is analytic too, so our ray-traced shadow is held to its
closed form directly, which is the value the criterion's f64 CPU path tracer converges to. A 0.3 × 0.3 m rect light,
centre 2 m above the floor, faces down over a black box 0.5 × 0.5 m on a floor of ρ 0.7, under a dark sky (so only the
light's direct path carries anything). From a floor point (x, y) beyond the box's side at x = 0.25 m, the box hides the
light's points with x_l < x − (2/h)(x − 0.25), for a box h tall, so the part it leaves is a rectangle. The
illuminance from a uniform rectangle parallel to the floor has a closed form (the corner form factor: 475's
`unoccludedFloorIrradiance`, called with the unblocked rectangle). The test reads:

- the shadow beside the 0.3 m box at 20 points, x = 0.285 to 0.3325 m every 2.5 mm at y = ±0.012 m (15 in the penumbra,
  5 in full light), each the mean of 7 × 7 px of the `linear` target, within 3% of the closed form averaged over the
  same pixels at 16 positions a pixel;
- the penumbra's width from 10% to 90% of the unshadowed light, read from our output along the row through the box's
  centre, beside the 0.05 m box and the 0.3 m box: it must widen at least 3 times (closed form: 6.1 mm and 42.3 mm,
  6.9 times).

Planted twin `shadow_rays_to_centre` (475's `twins.json`): every shadow ray aims at the light's centre, so the shadow
has a hard edge, both widths are about a pixel and the check fails, naming the penumbra.

## Criterion 2: the upstream renderer's traced occlusion as the CPU reference

**What upstream checks.** Each scene file holds a unit sphere resting on a checkered plane, a point light and a camera;
the sphere's material is the ambient-occlusion node, which traces cosine-weighted rays from the shading point out to
the node's distance and outputs the share that meets nothing. One file counts every object; the other only the
sphere's own geometry. The render-test script renders each scene with the path tracer on a device and compares the
whole image with a stored reference image under a pixel threshold, a GPU device's render against the CPU device's.

**As ours** (`upstream-occlusion.test.ts`). The upstream renderer, on its CPU device, is criterion 2's CPU reference for
the same scene our document draws: our box, 0.6 × 1 × 0.5 m, on a 10 m floor, with the node's distance set to our
`ao.length`, 1 m. `upstream_ao.py` builds that scene from nothing, puts the node on the floor with its occlusion
emitted as the floor's radiance, looks down through an orthographic camera matching ours (2.4 m over 960 × 480 px),
and renders on the CPU at 512 samples of 16 occlusion rays, a 1 px box filter, no denoising and no adaptive sampling,
over a band of 48 rows around the box's centre line, written as a 32-bit EXR and read back as one f32 a pixel. The test
reads our `ao` target (475's surface):

- at 10 points 0.01 to 0.7 m off the box's side on its centre line, each the mean of 3 × 41 px (the same pixels in both
  images, the long side along the box), ours within 3% of the upstream renderer's;
- at every pixel of those rows whose centre lies more than 1.005 m from the box, where the upstream renderer reads
  exactly 1, ours reads 1 within 1e-6 (at least 15,000 pixels).

Planted twin `ao_rays_unbounded` (475's `twins.json`): occlusion rays count hits past their length, so the floor
farther than 1 m from the box reads under 1 and the check fails, naming those pixels.

## Not ported

- **Criterion 1, upstream's scenes as they are**: closed spheres lit from inside, whose answer of 1 needs eight bounces
  of global illumination. Our shadow rays carry direct light; criterion 1 holds a shadow.
- **Criterion 1, the light split in four**: it checks how the upstream sums several lights; criterion 1 names one light.
- **Criterion 1, the sweep over samplers and integrators and the whole-image mean**: our rays have one sampler, the
  pixel hash and the sample index, and criterion 1 reads 20 points.
- **Criterion 2, the only-local file**: our light policy has `ao: {length}` and no occlusion that counts only a part's
  own geometry.
- **Criterion 2, the sphere on a checkered plane and its lamp**: criterion 2 names a box's foot; the lamp and checker
  don't reach the node's output.
- **Criterion 2, the whole-image comparison with stored images**: those images are the upstream renderer's own renders
  of its own scene, not vendored and not our output. Criterion 2 reads points.
- **The render-test script's blocklists, device, hardware-ray and shading-language variants and per-folder
  thresholds**: they choose among the upstream's own runs.

## Planted programs

None added. Both are the first draft's, defined in `tests/acceptance/475/README.md` and reached through
`deep-gpu run --planted <name>`:

| Name | What it does wrong | Criterion |
|---|---|---|
| `shadow_rays_to_centre` | every shadow ray aims at the light's centre, not at a point on its shape | 1 |
| `ao_rays_unbounded` | occlusion rays count hits at any distance, past `ao.length` | 2 |

## Readings

- The surfaces are 475's, none added: `light_policy` on the document, `deep-gpu run --ray-verdicts` (planted as
  hardware yes, emulated no), the `adapter` call granting `ray_query` (else BLOCKED), `receipt.light`, the `linear` and
  `ao` targets, `class: render_back` with the look's export samples.
- "Matches a CPU path tracer in f64 within 3%" is held against the closed form, the path tracer's limit, and "within 3%"
  is relative to it. The points are those where the closed form reads at least a third of the unshadowed light, so the
  GPU's sampling noise stays well inside the band.
- "As the box rises from 0.05 m to 0.3 m" is the box's height; the penumbra's width is where our shadow rises from 10%
  to 90% of the unshadowed light, so the reading doesn't hang on the umbra's or the full light's noise. On stand-in
  floors drawn on the CPU by a probe of this job's, the check passes 475's f64 grid integral (`pathTracedFloorIrradiance`:
  worst point 0.46%, widths 6.1 and 42.2 mm) and fails a hard-edged floor (both widths 0.4 mm, 14 of 20 points off).
- "A CPU reference" for criterion 2 is the upstream renderer on its CPU device. Its renders agree with 475's own f64
  cosine-weighted integral (`ambientOcclusion`, 64 × 64 directions) within 0.53% at the 10 points on this Mac (read by
  a probe of this job's, not by a test).
- "1 at points farther than its length from every surface": the floor is the surface the point lies on, so the
  distance is to the box; 5 mm of margin covers a pixel's footprint.

## How the upstream renderer runs

`upstream.ts` finds the app without naming it: the first app in `/Applications` whose `Info.plist` lists the extension
of the upstream's scene files among its document types, and its `CFBundleExecutable`. `upstream-occlusion.test.ts`
runs it once, before its two tests, in a temp folder removed after them:

```sh
<app>/Contents/MacOS/<executable> --background --factory-startup --python-exit-code 1 \
  --python tests/acceptance/475-oracle/upstream_ao.py -- <tmp>/job.json
```

The test waits on the child's exit, or its 30-minute limit. `upstream_ao.py` finds the app's Python API and its path
tracer by their shape (the module that holds `context`, `data`, `ops`, `types`, `props` and `utils`; the render engine
whose scene settings hold `device`, `samples` and `pixel_filter_type`), so no file names either, and the test checks
that it drew on the CPU, at the samples asked, over the whole frame. On this Mac (Mac17,10, the app's 5.3.0 release)
the reference takes about 4 s.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/475-oracle \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/475-oracle/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease` (475's `useGpu`). `lane.json` runs the folder
alone: it shares the GPU, and its reference takes every CPU core.

## Legs that read BLOCKED or INCONCLUSIVE

None is ever a pass:

- off macOS, every test is INCONCLUSIVE (475's `requireMetal`); no build grant is INCONCLUSIVE (475's `useGpu`);
- an adapter that grants no ray queries is BLOCKED, naming what it granted (475's `runWithRays`);
- criterion 2 only: no app in `/Applications` opens the upstream renderer's scene files is BLOCKED, with one unblock
  ask: install the upstream renderer's macOS release in `/Applications`.

## At the base

`BASE-FAILURE.txt`: the type check passes; all four tests fail at the base, each at its first `deep-gpu run`, which
answers the unknown `--ray-verdicts` with `bad_input`. The upstream reference renders at the base and passes its own
checks, since it runs before our first draw.
