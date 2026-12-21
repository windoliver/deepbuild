# Blind redraft A of #178's acceptance tests, criteria 1 and 19

Written from issue #178, its linked design sections (`node scripts/design-section.mjs --issue 178`), its oracle page and
the base commit `a98f272d5d`, for two criteria only. The first draft's `tests/acceptance/178/` gave the surfaces; every
test, fixture and expected value here was decided again from the issue.

| AC | ID | File | Tests | Planted twins |
| --- | --- | --- | --- | --- |
| 1 | `#178.77c585cd` | `ac1-white-furnace-cornell.test.ts` | the white furnace at 1 within 1% on every pixel at 1,024 samples; the Cornell box at 4,096 samples within 1% of a converged f64 CPU path tracer on every 16 × 16 block's mean | `path_cut_short` and `roulette_without_reweight` each fail the furnace in the bowl |
| 19 | `#178.daebae67` | `ac19-lobe-samplers.test.ts` | 6 lobes × roughness 0.05, 0.3, 1 × views 0°, 45°, 80°: Pearson χ² at p ≥ 0.01 ÷ 54, and the mean f·cos ÷ pdf at the f64-quadrature albedo within 4 standard errors | `specular_pdf_without_jacobian` fails naming lobe, angle and roughness; `fiber_draws_uniform_sphere` keeps its mean and fails χ², naming them |

## Surfaces

The same as `tests/acceptance/178/README.md`'s "Assumed surfaces", through its `helpers.ts`: a final is a `deep-gpu run`
`view3d` export call with `export: {frames: "path_traced", path: {samples}}`, run with `--ray-verdicts` planting
`{"hardware": "yes", "emulated": "no"}`; `linear` is the traced light as f32 RGBA, `ids` the object-ID pass with its
`picks`; `receipt.final.samples` is read. The lobe probe is `{call: "final_lobe", lobe, roughness, view, mode: "draw",
count}` answering a `<sha>.f32` of x, y, z, pdf, f·cos ÷ pdf per draw (pdf 0 for a draw with no direction), and
`mode: "eval", directions: <f32 xyz file>` answering pdf and f·cos per direction, normal on +Z, view at (sin θ, 0, cos θ).
Planted programs come through `deep-gpu run --planted <name>`, with the names in `tests/acceptance/178/twins.json`.

## Fixtures and readings

- **White furnace:** 128 × 128, a 0.35 m hemispherical bowl shell (`lathe@1`, flat-shaded), a dihedral inside corner of
  a floor and a wall, and a ball, all `base_color` 1, `specular_level` 0, `diffuse_roughness` 0, apart from each other,
  in an 8 × 4 HDR environment of radiance 1. Every channel of every `linear` pixel, the environment's too, within 0.01
  of 1; a failure names the item the ID pass shows. The corner is two planes, not three: at a three-plane apex a path
  escapes about a quarter of bounces, so 8 bounces would leave it over 1% short even when right.
- **Cornell box:** 64 × 64, the camera inside an axis-aligned box of 0.1 m slabs (white 0.5, red wall
  [0.5, 0.12, 0.1], green wall [0.12, 0.5, 0.1]) with a tall and a short block, lit by the uniform environment through
  the open front behind the camera and a hole in the ceiling out of view, so no block holds a silhouette against the
  sky. `cpu.ts` traces 2²⁰ stratified cosine-sampled paths a block in f64, to 24 bounces (the light left after 8 is
  about 0.1%), and each block's mean per channel is held within 1% of it.
- **Lobes:** 10⁶ draws a case, binned on 32 cos θ × 64 φ cells over the sphere. Each cell's probability and f·cos are
  integrated in f64 from the probe's eval at 4 × 4 Gauss–Legendre nodes, bisecting a cell along c or φ, whichever its
  halves disagree on more, until both halves agree within 10⁻⁶ of the cell (plus 10⁻⁹), and further while a cell holds
  at least 4 draws but expects under an eighth of them, for at most 40 rounds. Cells expecting under 5 are pooled; the
  draws with no direction are a cell expecting 10⁶ × (1 − the integrated pdf). p comes from the regularized upper gamma
  function. The albedo test allows 4 standard errors plus the quadrature's own error bound and 10⁻⁴ of the albedo: near a
  roughness-0.05 peak an f32 cos θ moves in steps of about 1% of the lobe's width, so the f32 pdf and f·cos the
  probe evaluates there carry about 10⁻⁵ of the albedo in error even from a right lobe, while its weights barely vary.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/178-redraft-a \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/178-redraft-a/tsconfig.json
```

Off macOS every test reads `BLOCKED:`; a build with no grant reads `INCONCLUSIVE:`; a Mac whose adapter grants no
`ray_query` reads `BLOCKED:` for every final. `BASE-FAILURE.txt` holds the run at the base.
