# Blind acceptance tests of #6279: one formula for bare plastic and one for rough metal, in raster and in finals

Written blind from issue #6279, the design's Material section
(`node scripts/design-section.mjs docs/canvas-primitives.md#material`), GLOSSARY.md, AGENTS.md, ADR 0001, glTF 2.0's
Appendix B and the base: commit `d52bc23a39` of the branch `worktree-github-issue-1396-2c5b2d`, on top of main. No
implementation of #6279 was read.

At the base only surfaces and names were read: `tests/acceptance/1396` (its README, `helpers.ts`, `materials.test.ts`,
the top of `spheres.test.ts` and its config files), `tests/acceptance/178/helpers.ts`, `scripts/parity-suite.json` and
`.mjs`, `scripts/truth-lane.mjs`, the `material_albedo` call in `crates/deep-gpu-layer/src/truth.rs`, the coat, sheen and
iridescence documents in `parity/truth`, and the scripts that hold the rules for criterion IDs, lane files and twins. No
shader, no table code, neither ADR 0112 nor 0126, not `parity/truth/albedo.mjs` and no other suite's lobe reference was
opened.

## Criteria, tests and planted twins

| AC | ID | File | Tests | Planted twin, and what it must read |
| --- | --- | --- | --- | --- |
| 1 | `#6279.995f6d12` | `albedo.test.ts` | plastic and metal of color 0.5 at three roughnesses and three views: raster and traced within 1% of each other and each within 1% of the f64 quadrature (`bare-reference.ts`); in white neither passes 1.01 on either side | `published_bare_lobes`: raster reads the issue's Published column, traced doesn't move, and the same checks fail, naming each case of the issue's table by material, roughness and angle |
| 2 | `#6279.d667ef7f` | `lane.test.ts` | each new row passes at 512² and 4,096 samples; its ball's lit fraction, recomputed from the frames the lane compared, is at least 95%, and its linear mean in raster is within 1% of the traced one | `published_bare_lobes`: the metal ball's means in raster are more than 1% off the traced ones |
| 3 | `#6279.91b7b6f0` | `lane.test.ts` | the twin alone | `published_bare_lobes`: both rows read `FAIL`, each naming its material with a roughness and an angle at which its raster albedo is more than 1% off the quadrature |

`twins.json` maps each criterion to its planted program.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 RUSTC_WRAPPER= CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6279 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6279/tsconfig.json
```

`albedo.test.ts` starts `deep-gpu run` twice, shipped and planted, with 36 calls each. `lane.test.ts` runs the lane
twice over both rows, shipped with their own twins and planted without, from one store, so each final is traced once. A
run with no build grant reads `INCONCLUSIVE:` and a lane that answers BLOCKED reads `BLOCKED:`; neither is a pass.

## The quadrature

`bare-reference.ts` integrates the single scatter over half vectors: GGX with α = roughness², the joint Smith term,
Schlick at v·h, F90 = 1, and F0 = 0.04 for a dielectric or the color for a metal. The design's text gives the rest. A
plastic part's diffuse factor toward the light has the cosine-weighted mean 1 − Ē, which cancels its divisor, so its
albedo is E + color × (1 − E). A metal's is E + Fₘ × (1 − E₁).

| Color 0.5 | Roughness | 0° | 45° | 80° |
| --- | --- | --- | --- | --- |
| Plastic | 0.05 | 0.5200 | 0.5210 | 0.7048 |
| Plastic | 0.3 | 0.5198 | 0.5213 | 0.6386 |
| Plastic | 1 | 0.5062 | 0.5079 | 0.5211 |
| Metal | 0.05 | 0.5000 | 0.5011 | 0.6925 |
| Metal | 0.3 | 0.4979 | 0.4984 | 0.6036 |
| Metal | 1 | 0.2661 | 0.2901 | 0.3961 |

Doubling the grid moves none of them by more than 4e-6. The issue's Final column for plastic is within 0.13% of them and
its grey metal within 0.05%. The whole lobes as the design writes them, integrated over light directions instead, agree
within 0.01% at roughness 0.3 and 1, and a white part reads 1 within the same.

## Assumed surfaces

Beyond what the issue and the base name:

1. **The planted albedo.** Under `deep-gpu run --planted published_bare_lobes`, `material_albedo` answers as without it,
   but its `raster` follows the formula of the issue's Published column.
2. **The rows.** Each new row is asked and answers as the lane's coat, sheen and iridescence rows do at the base:
   `samples` and `size` in the suite, twins of its own that fail, and in the record `truth.frames`, `truth.masks.sphere`,
   `truth.failing`, `truth.regions.sphere.linear {raster, traced}` and `truth.albedo [{roughness, view, shipped}]`, with
   `shipped` the raster side at the part's own `roughness`.
3. **The documents.** Each holds one `ball@1`, whose `material@1` states only the fields `lobesOf` of
   `tests/acceptance/1396/helpers.ts` reads, with no coat, sheen or film.
4. **The reason.** It names a case as those rows' reasons do: the word `plastic` or `metal`, `roughness` with its number,
   then the angle with a degree sign, as in `roughness 0.3 and 80°`.

## Readings

- **Within 1% (1, 2).** Relative, in each of the three channels: raster against traced, and each side against the
  quadrature.
- **A white part (1).** Color 1 in the same nine cases of each material. The criterion bounds it from above alone.
- **Today's formula (1, 3).** The issue's Published column. The twin is held to all six of its rows that state a color;
  gold's isn't stated.
- **The rows' balls (2).** The plastic is of color 0.5, as the issue says, and the metal has three equal channels and
  roughness 1. The issue gives the plastic ball no roughness and the grey no number, so no test asks for one.
- **The twin on the plastic ball (2).** On a sunlit plastic ball today's formula can stay inside both of criterion 2's
  limits. Simulated on the CPU at roughness 0.6 under a 45° sun, it moves the mean by 0.2% and 1% of the pixels by more
  than 2 in lightness. On the metal ball it moves the mean by about 18%, whatever the sun's height. So criterion 2's twin
  is held on the metal ball, and criterion 3 holds the plastic one by its albedo.
- **The case a reason names (3).** Any case will do if the row's raster albedo there is more than 1% off the quadrature,
  so a reason that names one where both formulas agree doesn't pass.
