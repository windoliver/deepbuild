# Blind redraft of #422's criterion 5, second half: direct light within 1% of a CPU reference

Written blind from issue #422, the design (`docs/canvas-primitives.md`: Material, printed with
`node scripts/design-section.mjs docs/canvas-primitives.md#material`), glTF 2.0's Appendix B, AGENTS.md, GLOSSARY.md,
ADR 0001 and the base, commit d52bc23a39 of the branch worktree-github-issue-1396-2c5b2d, on top of main. No shader,
no implementation and no earlier test of this criterion was read.

From other suites only what builds, draws, reads frames and casts rays is imported: `useGpu` (178), the document, frame
and object-ID helpers (422) and the vectors and pinhole camera (428). Their lobe functions are not used here.

## Criterion, tests and planted twin

`#422.8976921a`: "A white-furnace fixture's materials never reflect more energy than they receive, and match a CPU BRDF
reference within 1% on the same machine". This folder holds the second half. The furnace half has its own test.

| Test in `direct-light.test.ts` | What it judges |
| --- | --- |
| the four materials match | every judged pixel and channel of 20 flat panels, within 1% of the reference |
| `--planted uncompensated_lobe` | the same check fails and names `colored_metal` and `part_metal` |

One sun of π lx lights a dielectric (roughness 0.5), a colored dielectric (0.8), a colored metal (0.9) and a part metal
(metallic 0.6, roughness 0.95), each on five flat `mark.box@1` panels turned from n·v 0.99 to 0.34. A flat panel's
normal doesn't change over a pixel, so specular antialiasing widens nothing. A failure names the panel, which starts
with its material.

A pixel is judged when it lies at least 2 px inside its panel's outline in the object-ID target and one triangle covers
all of it. The CPU finds 244,068 of them, from 4,869 to 17,424 a panel. A panel with fewer than 90% of its pixels
drawn fails by name. No reference channel is under 0.04.

## The reference (`reference.ts`)

Each piece follows a sentence of the design's Material section:

| Piece | Sentence |
| --- | --- |
| `splitAlbedo`, `albedoOf` | "a specular lobe's directional albedo at a cosine μ and the part's roughness, E(μ) = F0 × A(μ) + F90 × B(μ), with Ē its cosine-weighted mean over the hemisphere, and E₁ = A + B for a white lobe" |
| `dielectricDiffuse` | "base ÷ π × (1 − E(n·v)) × (1 − E(n·l)) ÷ (1 − Ē)" |
| `dielectricSpecular` | "A dielectric's specular is its single scatter" |
| `metalSpecular` | "× (1 + Fₘ × (1 − E₁(n·v)) ÷ E(n·v)), with Fₘ = F̄² × Ē₁ ÷ (1 − F̄ × (1 − Ē₁)) and F̄ = F0 + (1 − F0) ÷ 21" |
| `reflected` | the metal and the dielectric mixed by metallic after each is shaded (issue #422; glTF 2.0, Appendix B) |

`ggx` is glTF 2.0's GGX lobe with height-correlated visibility, α = roughness². A and B come from a 512 × 64 quadrature
over the half vector.

Checked on the CPU before delivery: a white dielectric, a white metal and a white part metal send back 1.000 of what
they receive at every angle and roughness tried; E₁ at α = 1 facing the view is 1 − ln 2; doubling the grid each way
moves A and B by at most 0.3% of E₁. Without what the lobe adds back, the colored metal is 10% to 56% off and the part
metal 5% to 22% off on every panel, and the dielectrics don't change. With the terms the design had before (1 − F on
the diffuse, 1 + F0 × (1 ÷ E − 1) on the specular) each of the four materials is more than 2% off on some panel, so a
program that still draws those fails the first test for every material.

`match.ts` and `reference.ts` are also used by `tests/acceptance/428-redraft2-ac1/`.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 RUSTC_WRAPPER= CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/422-redraft-ac5 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/422-redraft-ac5/tsconfig.json
```

The file builds `deep-gpu` with the test seam under `scripts/lease`. With no build grant it reads `INCONCLUSIVE:`, which
is not a pass. The author ran neither test: no build was made for this folder.

## Assumed surfaces

None beyond the base's: `deep-gpu run` with a `view3d` call, its `linear` and `ids` targets, a look with tone map none,
`mark.box@1`, `material@1`, `light.sun@1`, `sky@1` and `--planted uncompensated_lobe`.
