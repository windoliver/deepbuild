# Blind redraft C of #178's criterion 19: the lobe samplers

Written blind at `82944da9d0` from the criterion `#178.daebae67` (moved to #6188), issue #178's body, the design section
Export: path-traced finals, and `tests/acceptance/178/`'s `README.md`, `helpers.ts` and `twins.json`. Nothing under
`crates/`, no other test of #178, no pull request and no issue comment was read. The implementer never edits it.

## The criterion

> For each lobe at roughness 0.05, 0.3 and 1 and view angles 0°, 45° and 80°, 10⁶ directions drawn by the final's GPU
> sampler, binned on a 32 × 64 (cos θ, φ) grid against the pdf integrated per cell in f64, pass a Pearson χ² test at
> p ≥ 0.01 after a Bonferroni correction over all cases (cells expecting under 5 pooled), and the mean of f·cos ÷ pdf
> equals the lobe's albedo by f64 quadrature within 4 standard errors. A planted specular pdf without its
> 1 ÷ (4 |v·h|) Jacobian fails, and a planted fiber sampler that draws uniformly on the sphere while weighting correctly
> keeps its mean and fails χ², each naming the lobe, angle and roughness.

| Test | Planted program |
| --- | --- |
| the quadrature holds closed-form lobes (no GPU) | none; a coarser quadrature fails it |
| every lobe's draws follow its pdf and average to its albedo, 54 cases | none |
| a specular pdf without its Jacobian fails in all 9 specular cases | `specular_pdf_without_jacobian` |
| a uniform fiber sampler keeps its mean and fails χ² in all 9 fiber cases | `fiber_draws_uniform_sphere` |

## Surfaces

`deep-gpu run`'s `{call: "final_lobe", lobe, roughness, view, mode: "draw", count}` and `{…, mode: "eval", directions}`,
as assumed surface 8 of `tests/acceptance/178/README.md` states them. `view` is sent in degrees, 0, 45 and 80, as the
criterion writes it. So that a program reading it otherwise doesn't pass on another angle, the honest test also asks that
the specular draws at roughness 0.05 average to the view's mirror direction within 0.02.

A whole test is one run of `deep-gpu` for the draws and one a quadrature round, at most 8, every case batched in each. The
54 draws take about 1.1 GB in the test's temporary folder, which goes when the test ends.

## The quadrature (`quadrature.ts`)

- It integrates over (θ, φ) with weight sin θ, so a lobe at a pole keeps its width. Each cell of the 32 × 64 grid starts
  as boxes at most 0.04 rad wide, with θ boundaries staggered from column to column so that one rounded cos θ isn't read
  by all 64. A box is read at 7 × 7 Kronrod nodes in f64 weights; its error is the difference from the 3-point Gauss rule
  along each axis.
- It splits the worst boxes along the axes that need it until every cell's error, boxes summed in quadrature, is under
  0.03 √E draws of 10⁶ (E is the cell's expected draws, at least 1), and the albedo's under 0.3 of half a standard error
  plus 10⁻⁴ of the mean. After 8 rounds a case whose cells are within 0.1 √E and whose albedo is within that sum counts as
  converged; any other reads INCONCLUSIVE by name and gets no verdict.
- **Proven error.** The reference's own test runs it on 27 densities at roughness 0.05, 0.3 and 1: heavy-tailed lobes at
  each pole and at the mirror and refraction directions of 45° and 80°, as wide as a reflection (2α) and a refraction at
  ior 1.5 (α ÷ 3, 0.0008 rad at 0.05), with every cell's mass in closed form, and microfacet reflections cut at the
  horizon, whose mass above each cos θ edge up to the view's is a smooth periodic integral over the half vector's azimuth.
  Directions and values go through f32, and the microfacet's n·h is rounded to f32 as well. Worst seen: a cell 0.43
  standard deviations of its count off, 0.16 added to χ² over a whole case, 9.9 × 10⁻⁵ off the total and 7.9 × 10⁻⁵ off
  the albedo. The test allows 0.5, 0.5, 2 × 10⁻⁴ and 2 × 10⁻⁴. The cases at roughness 0.3 and 1 are within 4 × 10⁻⁷.
- **Coarser ones fail it.** With the cell tolerance 30 times looser it failed on the total and on χ²'s shift; with at most
  4 rounds it failed as not converged.

## The f32 floor (`judge.ts`)

One f32 step under 1 is u = 2⁻²⁴.

- **Arithmetic:** 64 u (3.8 × 10⁻⁶), 128 half-step roundings that all lean one way.
- **A narrow lobe:** a microfacet pdf goes as (α² + 2t)⁻² with t = 1 − n·h, so an n·h one step off scales it by
  4u ÷ (α² + 2t), and over the lobe's own mass that averages 2u ÷ α². With α = roughness² it's 2u ÷ roughness⁴: 1.9% at
  0.05, 1.5 × 10⁻⁵ at 0.3 and 1.2 × 10⁻⁷ at 1. This is a bias only if every rounding leans one way.

ε(roughness) = (64 + 2 ÷ roughness⁴) u is how far the pdf's total may stray from one common scale. The test picks the one
scale within 1 ± (ε + the total's quadrature error) that brings the pdf's total nearest the share of draws that found a
direction, and applies it to every cell and to the albedo. A total still over 1 fails; what's left under 1 is the expected
count of draws with no direction, a cell of its own.

Because the scale takes the common part, the mean's floor is only (64 u + ε × the relative spread of f·cos ÷ pdf) of the
albedo: 3.8 × 10⁻⁶ for a lobe of constant weight. The mean may be off by 4 standard errors, that floor and the albedo's
quadrature error, itself at most half a standard error plus 10⁻⁴ of the mean.

p comes from the regularized upper gamma function with one degree of freedom under the cells kept, against 0.01 ÷ 54.
Cells expecting under 5 are pooled, and a pool still under 5 joins the smallest cell kept.

## Run it

```sh
npm ci
npx vitest run --root tests/acceptance/178-redraft-c -t 'the quadrature holds'
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/178-redraft-c \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/178-redraft-c/tsconfig.json
```

The first command needs no GPU and no build and takes about 4 s. Off macOS the other three tests read `BLOCKED:`, and a
build with no grant reads `INCONCLUSIVE:`.

## Not run here

The three GPU tests were **not run** by the job that wrote them: it built no `deep-gpu` and took no grant. It ran the
reference's own test, the type check, and the judge on simulated microfacet samplers in f64: 9 honest cases passed, the 9
without the Jacobian and the 9 drawn uniformly failed by name, and the uniform ones kept their mean.
