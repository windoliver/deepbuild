# Blind acceptance tests of #6303: a thin film on a metal, in direct light and in finals

Written blind from issue #6303, the design's Material section
(`node scripts/design-section.mjs docs/canvas-primitives.md#material`), GLOSSARY.md, AGENTS.md, ADR 0001, glTF 2.0's
Appendix B, the KHR_materials_iridescence README and the base: commit `08e7abcc9b` of the branch
`worktree-github-issue-1396-2c5b2d`, on top of main. No implementation of #6303 was read, and nothing here has run on
a GPU: the references and the views were proved on the CPU.

At the base only surfaces and names were read: the READMEs, `helpers.ts` and test files of `tests/acceptance/1396`,
`6279`, `428`, `435` and `435-redraft2-ac16`, `tests/acceptance/178/helpers.ts`, the sample set of
`tests/acceptance/125/probe-redraft-a`, the file reader and ray caster in `tests/acceptance/428/reference.ts`,
`scripts/parity-suite.json` and `.mjs`, `scripts/truth-lane.mjs`, the documents in `parity/truth`, and parts of
`crates/deep-gpu-layer/src` and `crates/deep-canvas-scene3d/src` for the calls' and the camera's fields. No shader, no
table code, none of ADR 0112, 0126 and 0132 and not `parity/truth/albedo.mjs` was opened. A search of
`428/reference.ts` for its exports also printed a few one-line lobe helpers (the GGX distribution, Schlick); the
reference here takes both from Appendix B.

## Criteria, tests and wrong programs

| AC | ID | File | Tests | Wrong program, and what it must read |
| --- | --- | --- | --- | --- |
| 1 | `#6303.4ab9cb54` | `albedo.test.ts` | nine filmed metals: raster and traced within 1% of each other and each within 1% of the f64 quadrature, in every channel | `metal-without-its-film`: the same nine metals sent without `iridescence` fail against that quadrature on both sides, each named by its roughness and angle |
| 2 | `#6303.d478da7a` | `spheres.test.ts` | 24 close-ups of eight spheres within 1% of the CPU reference in every channel of every judged pixel; the sample comes from the pinned set by hash and no tracked file holds its bytes | `sample-without-iridescence`: a copy of the file whose materials lack KHR_materials_iridescence draws the bare metal within 1%, and fails against the filmed reference, naming each of the seven spheres that aren't white |
| 3 | `#6303.945df8b3` | `lane.test.ts` | the row passes at 512² and 4,096 samples on a metal ball; its lit fraction, recomputed from the frames the lane compared, is at least 95%, and its film at 0 changes at least 1% of the ball's pixels in raster and in the traced final | `weight-0`: the row with its film's weight at 0 is refused by the lane in the lobe's name, and changes under 1% on both sides |

`twins.json` maps each criterion to its wrong program. Each one changes the input, so none is planted in a shader. The
tests that send the wrong programs of AC 1 and AC 2 should pass at the base too, since it draws the bare metal as the
design has it. The two that hold the filmed metal fail there, and so do both of AC 3, whose row the base doesn't have.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 RUSTC_WRAPPER= CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/6303 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6303/tsconfig.json
```

`albedo.test.ts` starts `deep-gpu run` twice with nine calls each, `spheres.test.ts` twice with 24 and 8 views of
32 x 32, and `lane.test.ts` runs the lane twice from one store. A run with no build grant reads `INCONCLUSIVE:` and a
lane that answers BLOCKED reads `BLOCKED:`; neither is a pass.

## The quadrature

`film-reference.ts` integrates the single scatter over half vectors in f64: GGX with α = roughness², the
height-correlated Smith term, and the extension's Fresnel of a film in air over the metal's color. The film's part is
multiplied by the design's published term, 1 + F0 × (1 ÷ E₁(n·v) − 1), with F0 the film's reflectance at normal
incidence; the bare part, which a weight under 1 leaves, takes the design's metal formula.

| Roughness | 0°, R G B | 45°, R G B | 80°, R G B |
| --- | --- | --- | --- |
| 0.05 | 0.3411 0.4951 0.3803 | 0.2701 0.3405 0.4998 | 0.9816 0.6631 0.1434 |
| 0.3 | 0.3281 0.4886 0.3870 | 0.2779 0.3427 0.4875 | 0.8210 0.5152 0.1849 |
| 1 | 0.1499 0.2944 0.2524 | 0.1702 0.2869 0.2772 | 0.2870 0.3177 0.3436 |

Doubling the grid moves none of them by more than 2e-6. A second integral, over light directions and with the Smith term
in its other form, agrees within 0.003% at roughness 0.3 and 1, for the film and for a film of weight 0, which gives the
design's bare metal. Taking the film away moves each of the nine by at least 38% in some channel.

## The close-ups

| Sphere | Color | Film ior | Thickness, nm |
| --- | --- | --- | --- |
| Sphere298 | 0 | 1.67 | 700 |
| Sphere203 | 0.167 | 1 | 500 |
| Sphere261 | 0.333 | 1.33 | 600 |
| Sphere122 | 0.5 | 1.5 | 300 |
| Sphere82 | 0.667 | 1.83 | 200 |
| Sphere188 | 0.833 | 2 | 400 |
| Sphere8 | 0.167 | 1.17 | 100 |
| Sphere192 | 1 | 1.5 | 400 |

They hold each of the file's seven colors, seven film iors and seven thicknesses. The sun shines along −z and an
orthographic camera looks at the point where the normal stands halfway between the sun and the eye, 20°, 50° or 65° from
both, so every view sits on the highlight and the angle carries the film's change of color.

- **Footprint:** a pixel is 4e-5 m wide across the view, so at 65° it covers 9.5e-5 m of a sphere of radius 1 m. The
  Material section gives no size for specular antialiasing, so this one comes from the lobe's width: over one pixel the
  interpolated normal's squared turn is at most 1.1e-8, which is 0.011% of the lobe's α² of 1e-4, so a filter that
  widens α² by that much moves the peak by 0.011%.
- **Pixels:** the outer 2 of 32 aren't judged, which leaves 784 a view: 18,816 in the filmed test, 6,272 in the copy's.
- **What a pixel is held to:** its value over the white lobe's, D × V × n·l × illuminance at the file's normal
  interpolated there, against what the filmed metal reflects at that angle, with 1% of the larger of that and 0.02. The
  views lie inside one triangle each (every barycentric weight is over 0.2), and the sphere is the nearest of the file's
  617,406 triangles.
- **The wrong program:** without its film every judged pixel is at least 5.4% off in some channel, and at least 33% at
  50°, the angle the copy is drawn at. A render 0.9% off passes every view and one 1.1% off fails every view.
- **White:** a metal of color 1 reflects everything with a film or without one, so Sphere192 is held to its value but
  can't tell the wrong program apart.

## Readings

- **The film's Fresnel is read at v·h.** The design puts it in place of the specular lobe's Fresnel and reads that
  Fresnel "at the half angle"; the extension says only "the viewing angle". Reading it at n·v instead moves the nine
  albedos by up to 0.14% at roughness 0.05, 27% at 0.3 and 167% at 1, so AC 1 fails a program that does.
- **The film keeps its own published term.** Giving it the metal's instead moves the albedos by up to 0.8% at roughness
  0.3 and 19% at 1.
- **F0 is kept under 1 in either of two ways.** The extension adds 0.0001 to the base's F0 in a section marked
  non-normative. On the black sphere that moves the film by up to 3.6% against only capping F0, and by at most 0.12% on
  the others, so a view passes when all its pixels are within 1% under one of the two. The nine albedos move by at most
  0.06%.
- **No upper clamp on the film's Fresnel.** It passes 1 only near grazing. A clamp moves the nine albedos by at most
  0.02% and none of the held spheres that aren't white.
- **Eight spheres stand for the file's 343**, one or more for each value of each property.

## Assumed surfaces

- `scripts/parity-suite.json` holds the row `parity/truth/anodized.scene` with `"lobe": "anodized"`, `samples` 4096 and
  `size` 512 in the shape of the other lobe rows: its `document` holds one `ball@1` whose material is metallic 1 under
  `iridescence`, and it has a twin that fails, since the suite reads a row without one as INVALID.
- Its reply carries `truth.frames`, `truth.masks` and `truth.ablation {raster, traced}` as the base's lobe rows do, and
  the reason the lane gives for refusing it names `anodized`, as the base's reasons name their lobe.

Everything else is the base's own: `material_albedo` with `iridescence` beside `metallic`, `view3d` on a scene asset,
and the ID target's names, `asset#<node name>`.
