# Oracle-lane redraft a for #178: criteria 8 and 9 against the upstream furnace scenes

A blind redraft of the Oracle-lane job for issue #178, for two criteria only, written from the issue, the design sections
it links (`node scripts/design-section.mjs --issue 178`), its oracle page, the upstream files that page links and the base
commit `5d95d0cd90` (`a98f272d5d` plus the main suite `tests/acceptance/178/`). No other branch, commit or worktree was
read. The implementer never edits these files; a dispute goes to a blind redraft (AGENTS.md, Proof).

## Criteria

| AC | ID | Criterion |
| --- | --- | --- |
| 8 | `#178.1d1a2450` | In a white furnace of radiance 1, white metal spheres (base color 1, metallic 1) at roughness 0, 0.5 and 1 render every pixel at 1 within 1% at 1,024 samples; a planted final without the multiple-scattering compensation renders the roughness 1 sphere's center at 1 − ln 2 ≈ 0.31 and fails, naming the material |
| 9 | `#178.4bb2de0c` | In that furnace, a clear glass sphere of ior 1.5 with no attenuation, one with dispersion 1 and one with iridescence weight 1 each render every pixel at 1 within 1% at 1,024 samples; a planted final that adds the thin film's reflection without taking it from the refracted path renders the iridescent sphere above 1 and fails |

## The upstream cases taken, and why

The oracle page's second row links the upstream renderer's three BSDF furnace scenes, its stored reference pictures of
them and its render-test script, pinned at commit `0a18557098`. Each scene is a 3 × 3 grid of radius-1 spheres in a
uniform grey world, seen by a perspective camera at 128 × 128; its stored reference shows every sphere vanishing into the
background, the furnace answer, and the script passes a render within 0.016 of it on all but 1% of pixels.

- **Criterion 8 takes the metallic furnace.** Its nine spheres are a metallic lobe with base color 1 and edge tint 1 under
  the base-color-and-edge-tint Fresnel, so they reflect all they receive at normal incidence: white metal, ours with base
  color 1 and metallic 1. Their roughnesses, 0, 0.1, 0.125, 0.25, 0.3, 0.4, 0.5, 0.75 and 0.95, hold the criterion's 0
  and 0.5. The criterion's roughness 1 is not among them, so a second document puts one white metal sphere of roughness 1
  in the same frame at the grid's centre; at its center the view is along the normal, where the lobe without
  compensation reflects exactly 1 − ln 2 under a uniform environment.
- **Criterion 9 takes the glass furnace.** Its rows are glass of ior 1.1, 1.5 and 2.5 and its columns roughness 0.1, 0.25
  and 0.75, every sphere colorless, so it attenuates nothing. The ior 1.5 row is the criterion's clear glass as it is.
  The criterion names no other ior, so the ior 1.1 row's places carry the criterion's ior 1.5 glass with dispersion 1 and
  the ior 2.5 row's its ior 1.5 glass with iridescence weight 1, each at its column's roughness: one 3 × 3 document with
  the upstream frame, camera and roughnesses.
- **Not taken:** the glossy furnace, since a white glossy lobe is our white metal, so it becomes the metallic furnace's
  document again; the stored reference pictures, since they are the upstream renderer's own output under its own view
  transform, a linked test counts only when run against our output, and the answer they show is the closed form the
  criteria state; and the render-test script, which drives the upstream renderer, read only for its settings and its
  check.

## How each becomes ours

At test time, `helpers.ts` fetches each scene by its git blob from the oracle page's vendor copy, checks its SHA-256 and
reads it through the private runner's `scene-read/run`, which opens it in the upstream renderer in the background with
factory settings and its scripts off. No upstream engine renders anything: every case renders a final through
`deep-gpu run`. From the scene's facts:

- Axes: the upstream's Z-up (x, y, z) is our Y-up (x, z, −y).
- Frame: the render resolution × its percentage, square, so the sensor fit sets no aspect.
- Camera: `camera@1` perspective at the camera's position, looking along its −Z toward the origin's depth, with
  fov 2 · atan(sensor width ÷ 2 ÷ lens); its up is checked to be our +Y.
- World: a background with nothing linked and a grey color, so uniform; it becomes the main suite's uniform environment
  of radiance 1, the criteria's, in place of the upstream's 0.8, since a furnace's answer is its environment's radiance.
- Spheres: each mesh object a `ball@1` of radius half its dimensions at its translation.
- Materials: a metallic lobe (base color and edge tint 1, isotropic, no thin film, nothing linked) becomes
  `{base_color: [1, 1, 1, 1], metallic: 1, roughness}`, named `metal_r<roughness × 1000>`; a glass lobe (color 1,
  isotropic, no thin film, nothing linked) becomes `{base_color: [1, 1, 1, 1], metallic: 0, roughness, transmission: 1,
  ior: 1.5}`, with `dispersion: 1` or `iridescence: {weight: 1, ior: <the scene's thin-film ior, 1.33>, thickness: 400}`
  as above, named `glass_<clear | dispersion | iridescence>_r<roughness × 1000>`. Roughness is the upstream's, rounded to
  three places; both take it as perceptual, squared to the microfacet width.

Each fact the mapping relies on is asserted, so a scene that reads otherwise fails naming it.

## Tests and planted twins

| AC | File | Tests | Planted twin |
| --- | --- | --- | --- |
| 8 | `ac8-metal-furnace.test.ts` | the upstream metallic furnace's nine spheres at 1 within 1% in every pixel channel; the roughness 1 sphere in its frame at 1 within 1% | `specular_without_ms_compensation`: the roughness 1 sphere's center 3 × 3 window within 0.02 of 1 − ln 2, and the furnace check fails naming `metal_r1000` |
| 9 | `ac9-glass-furnace.test.ts` | the nine ior 1.5 spheres, clear, dispersive and iridescent at the upstream's three roughnesses, at 1 within 1% in every pixel channel | `thin_film_outside_refraction`: each iridescent sphere's mean over pixels 3 px inside its silhouette above 1.01, and the furnace check fails naming each `glass_iridescence_r…` material |

Every final is 1,024 samples at the default bounces and roulette, one frame, read from the `linear` target. The furnace
check is the main suite's `furnaceFailures`: every channel of every pixel, the environment's included, within 1% of 1,
and a failure names the item and material the object-ID pass shows there.

## Surfaces

The main suite's, through its `helpers.ts` (`tests/acceptance/178/README.md`, "Assumed surfaces"), so the implementer
provides one set: a final is a `deep-gpu run` `view3d` call with `class: "export"` and `export: {frames: "path_traced",
path: {samples: 1024}}` and a `store`; every run plants `{"hardware": "yes", "emulated": "no"}` through `--ray-verdicts`;
the frame's `linear` target is f32 RGBA traced light and `ids` the object-ID pass with its `picks`; a planted program is
`deep-gpu run --planted <name>`, with the names of the main suite's `twins.json`; the look has no tone map. Materials use
`material@1`'s `roughness`, `metallic`, `transmission`, `ior`, `dispersion` and `iridescence {weight, ior, thickness}`
(docs/canvas-primitives.md).

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/178-oracle-redraft-a \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/178-oracle-redraft-a/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`. Nothing missing or unrun passes: off macOS a test
reads `BLOCKED:`; on a Mac whose adapter grants no `ray_query`, `BLOCKED:`; a build with no grant, `INCONCLUSIVE:`;
without gh read access to the vendor copy or a file at its SHA-256, `BLOCKED:` asking for one; without an executable
`scene-read/run` under `DEEP_PRIVATE_RUNNER` or `~/.deepbuild/private-runner`, or when it fails, `BLOCKED:` asking for it.
`lane.json` runs the folder alone: it shares the GPU.

## Provenance and licenses

| File | Git blob in DeepBuildAI/deepbuild (branch `doneright`, `doneright/oracles/vendor/`) | SHA-256 | Use |
| --- | --- | --- | --- |
| `tests/files/render/bsdf/metallic_furnace` scene | `f6060d43e85df43a7171d6412c6a4dc1eddd95a7` | `7aaeb0eb6821a1725b8e28543c72acb1d93e7778af038960061ba75bb8c61e3a` | read at test time (AC8) |
| `tests/files/render/bsdf/glass_furnace` scene | `86dca889eade70d22bafbf99153393e2d39a6734` | `d002e58cd38824b80b56a80bc793f30df2eacd1c95ef1caa982207cef7cb1f8b` | read at test time (AC9) |
| `tests/files/render/bsdf/glossy_furnace` scene | `133eff8b93fd618758652de6bb63d0dba0225a61` | `8e90e758b111456d42649bc2c8019aa4806c6b9345811fe2e843b2ba991efcf3` | read while drafting, not taken |
| `tests/files/render/bsdf/…_renders/{metallic,glass,glossy}_furnace.png` | `ee4b6fb4…`, `ae47a6b8…`, `d54af948…` | `7c82452c…`, `5924db1d…`, `53a1d1b9…` | read while drafting, not taken |
| `tests/python/…_render_tests.py` | `8820241b98ff620f743a6703cee63699937f9189` | `067e087a48b7581fd2470f7aeb4050801e7505bb97d96298bad5a0692bebc6f0` | read while drafting for its settings and check |

The scenes and pictures are the upstream renderer's test data, under its GPL: they are fetched into
`~/.deepbuild/fetched/oracle-178-redraft-a/` and read at test time only, and nothing of them is committed or ported. The
render-test script is Apache-2.0 by its SPDX header; nothing of it is ported either. This folder's code is the repo's own.
