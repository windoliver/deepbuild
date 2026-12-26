# Blind redraft B of #178's acceptance tests, criteria 1 and 19

Written blind from issue #178, the design sections it links (`node scripts/design-section.mjs --issue 178`, chiefly
Export: path-traced finals), its oracle page and the base commit `a98f272d5d`, plus the first draft's surfaces in
`tests/acceptance/178/README.md` ("Assumed surfaces"). No implementation was read. Every test, fixture, tolerance and
expected value here is this redraft's own, taken from the two criteria.

## Criteria, tests and twins

| AC | ID | File | Tests | Planted twins |
| --- | --- | --- | --- | --- |
| 1 | `#178.77c585cd` | `ac1-furnace-cornell.test.ts` | the white furnace at 1 within 1% at 1,024 samples; the Cornell box at 4,096 samples within 1% of the f64 CPU path tracer on every 16 × 16 block mean | `path_cut_short` and `roulette_without_reweight` each leave a furnace pixel off 1 by more than 1% |
| 19 | `#178.daebae67` | `ac19-lobe-samplers.test.ts` | 6 lobes × roughness 0.05, 0.3, 1 × view 0°, 45°, 80°: Pearson χ² at p ≥ 0.01 ÷ 54, and the mean of f·cos ÷ pdf within 4 standard errors of the f64 albedo | `specular_pdf_without_jacobian` fails, each failure naming the lobe, view and roughness; `fiber_draws_uniform_sphere` fails χ² so named and keeps its mean |

## Surfaces

The first draft's, imported from `tests/acceptance/178/helpers.ts`, so the implementer provides one set:

- A final is a `deep-gpu run` `view3d` call with `class: "export"`, `export: {frames: "path_traced", path: {samples}}`,
  `store`, `assets` and `receipt: true` (`finalCall`), run with `--ray-verdicts` planting `{"hardware": "yes",
  "emulated": "no"}`. An adapter that grants no `ray_query` reads `BLOCKED:`; off macOS every test reads `BLOCKED:`; a
  build with no grant reads `INCONCLUSIVE:`.
- `linear` is the frame's traced light as f32 RGBA, before anything drawn after lighting; `ids` is the object-ID pass
  with its `picks`; `receipt.final.samples` is the samples traced.
- The lobe probe: `{call: "final_lobe", lobe, roughness, view, mode: "draw", count}` answers `{samples}`, a `.f32` of
  x, y, z, pdf, f·cos ÷ pdf per draw (pdf 0 for no direction); `mode: "eval"` with `directions` (an f32 x, y, z file)
  answers `{values}`, the lobe's pdf and f·cos per direction. Normal on +Z, view at (sin θ, 0, cos θ), the fiber's
  tangent on +X. Lobes: `diffuse`, `specular`, `coat`, `sheen`, `transmission`, `fiber`.
- Planted programs through `deep-gpu run --planted <name>`, with the names in `tests/acceptance/178/twins.json`.

## Fixtures and readings

- White furnace (`scenes.ts`): a ball, a thin-walled hemispherical bowl (`lathe@1`) opening up, and a floor-and-wall
  inside corner, all white Lambertian (`specular_level` 0, `diffuse_roughness` 0), apart from each other, in an 8 × 4
  Radiance HDR of radiance 1, 256 × 256 at the default bounces and roulette. Every channel of every pixel, the
  environment's included, must be within 1% of 1; a failure names the item the ID pass shows there. The bowl and the
  corner keep at least half of a cosine lobe open to the sky at every point, so 8 bounces leave under 0.4% unreached.
- Cornell box (`scenes.ts`, `cornell-reference.ts`): five axis-aligned slabs (grey 0.5 floor, ceiling and back, red
  [0.5, 0.1, 0.1] left, green [0.1, 0.5, 0.1] right), open at the front, a tall and a short grey block, lit only by the
  uniform environment through the opening, 64 × 64 at 4,096 samples. The reference traces 128 × 128 stratified paths a
  pixel in f64 with cosine sampling until each escapes (at most 256 scatterings), which is the converged answer; at
  these albedos the final's 8 bounces leave under 0.2% unreached.
- Lobes (`lobe-quadrature.ts`): 10⁶ draws a case, binned on 32 cos θ × 64 φ cells over the sphere, plus one cell for
  draws with no direction against 1 − the pdf's integral. Each cell's pdf and f·cos are integrated in f64 by 4 × 4
  Gauss–Legendre rules from the probe's eval, halving a rectangle along its longer arc until its halves agree within
  0.02 √(expected draws) and 10⁻⁶ of its f·cos, and while a draw inside it has an f·cos above twice every node's (a
  peak between nodes), for at most 30 rounds. Cells expecting under 5 draws are pooled. The albedo check allows 10⁻⁵
  beyond 4 standard errors for f32 rounding, since a cosine-sampled diffuse lobe's weights are constant.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/178-redraft-b \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/178-redraft-b/tsconfig.json
```

`lane.json` runs the folder alone: it builds `deep-gpu` and draws on the GPU. `BASE-FAILURE.txt` is the run at the base.
