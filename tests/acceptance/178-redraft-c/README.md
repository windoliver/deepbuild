# Blind redraft C of #178's criterion 19: the lobe samplers

Written blind at `82944da9d0` from the criterion `#178.daebae67` (moved to #6188), issue #178's body, the design section
Export: path-traced finals, and `tests/acceptance/178/`'s `README.md`, `helpers.ts` and `twins.json`. Nothing under
`crates/`, no other test of #178, no pull request and no issue comment was read. The implementer never edits it.

Its first version refused a right lobe: along a step inside a cell its quadrature reported 4.0 × 10⁻⁶ of error where it
was 2.7 × 10⁻⁵ off. The same job redrew the quadrature blind and gave the reference's own test the densities that show it.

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

A whole test is one run of `deep-gpu` for the draws and one a quadrature round, at most 20 and at most 9 on the lobe
shapes below, every case batched in each. The
54 draws take about 1.1 GB in the test's temporary folder, which goes when the test ends.

## The quadrature (`quadrature.ts`)

- It integrates over θ along whole meridians, with weight sin θ, then over φ across them. A meridian is cut at every
  cos θ edge of the grid and into spans at most 0.05 rad long, staggered from one meridian to the next so that one rounded
  cos θ isn't read by all; each φ cell starts as two pieces of 7 meridians. Spans and pieces are read at the 7 Kronrod
  nodes in f64 weights. On a meridian a step is one point, so splitting finds it without filling the cell with boxes.
- **The error it reports.** A span's error is 3 × the length of its fifth and sixth Legendre coefficients, and so is a
  piece's, cell by cell. For one step anywhere between the first and the last node that is at least the rule's real error
  (the factor needed is 2.995), and the two never vanish together. A step in the 2% beyond an end node shows as a jump
  between neighbours that their slopes don't explain, and adds that jump times the gap. Errors are added up as if all
  leaned one way. Only those under the lobe's own f32 floor ε, below, are rounding and add in quadrature.
- It splits the worst spans and pieces until every cell's error is under 0.03 √E draws of 10⁶ (E is the cell's expected
  draws, at least 5, under which cells are pooled), the total's under 1.5 × 10⁻⁵, and the albedo's under 0.3 of half a
  standard error plus 10⁻⁴ of the mean. After 20 rounds a case within 0.1 √E, 5 × 10⁻⁵ and that whole sum counts as
  converged; any other reads INCONCLUSIVE by name and gets no verdict.
- **Proven error.** The reference's own test runs it on 37 densities, directions and values through f32:

| Densities | What is exact | Worst seen | Allowed |
| --- | --- | --- | --- |
| 18 heavy-tailed lobes at each pole and at the mirror and refraction directions of 45° and 80°, 2α and α ÷ 3 wide (0.0008 rad at roughness 0.05) | every cell | a cell 0.12 standard deviations of its count off, 0.04 added to χ², 3.8 × 10⁻⁶ off the total | 0.2, 0.2, 2 × 10⁻⁴ |
| 9 microfacet reflections cut at the horizon, n·h rounded to f32 | the mass above each cos θ edge up to the view's, and the total | 0.09 standard deviations, 0.11 added to χ², 8.5 × 10⁻⁵ off the total | 0.2, 0.2, 2 × 10⁻⁴ |
| 9 rough refractions at ior 1.5, whose pdf steps to 0 at cos θ = −cos(view) ÷ 1.5 | the total, 1 | 7 × 10⁻⁷ off the total | 2 × 10⁻⁴ |
| a uniform hemisphere tilted 45°, a step along its rim | every cell | 0.01 standard deviations, 2 × 10⁻⁷ off the total | 0.2, 0.2, 2 × 10⁻⁴ |

  Each total must also lie within the error reported plus ε, which is all `judge.ts` allows it. In every row but the
  second the reported error covers the real one alone, by 3 times or more, or by less where both are f32 noise near 10⁻¹⁰. In the
  second, at roughness 0.05, 8.5 × 10⁻⁵ stands against 2.5 × 10⁻⁵ reported: there the rounded n·h changes the density
  itself, and ε is what allows for it.
- **Random steps.** On 61 random rough refractions and tilted hemispheres (roughness 0.4 to 1, view to 85°, ior 1.2 to
  2.2) the reported error always covered the real one, which was at most 9% of it.
- **Worse ones fail it.** The first version fails on the refractions at roughness 1, views 45° and 80°, and on the tilted
  hemisphere's cells. So do steps' errors added as if independent, at most 3 rounds, and tolerances 30 times looser.

## The f32 floor (`judge.ts`)

One f32 step under 1 is u = 2⁻²⁴.

- **Arithmetic:** 64 u (3.8 × 10⁻⁶), 128 half-step roundings that all lean one way.
- **A narrow lobe:** a microfacet pdf goes as (α² + 2t)⁻² with t = 1 − n·h, so an n·h one step off scales it by
  4u ÷ (α² + 2t), and over the lobe's own mass that averages 2u ÷ α². With α = roughness² it's 2u ÷ roughness⁴: 1.9% at
  0.05, 1.5 × 10⁻⁵ at 0.3 and 1.2 × 10⁻⁷ at 1. This is a bias only if every rounding leans one way.

ε(roughness) = (64 + 2 ÷ roughness⁴) u is the relative error under which the quadrature takes a span for rounding, and
how far the pdf's total may stray from one common scale. The test picks the one scale within 1 ± (ε + the total's
quadrature error) that brings the pdf's total nearest the share of draws that found a direction, and applies it to
every cell and to the albedo. A total still over 1 fails; what's left under 1 is the expected count of draws with no
direction, a cell of its own.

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

The first command needs no GPU and no build and took 16 to 34 s on a loaded Mac. Off macOS the other three tests read `BLOCKED:`, and a
build with no grant reads `INCONCLUSIVE:`.

## Not run here

The three GPU tests were **not run** by the job that wrote them: it built no `deep-gpu` and took no grant. It ran the
reference's own test, the type check, and the judge on simulated samplers in f64: 9 honest reflections and 9 honest
refractions passed, the 9 reflections without the Jacobian and the 9 drawn uniformly failed by name, and the uniform ones
kept their mean. The first version refused two of those honest refractions, at roughness 1 and views 45° and 80°.
