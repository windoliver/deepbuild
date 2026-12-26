# Blind redraft of #435's AC16: six Khronos samples held to a CPU reference

A second redraft of one criterion, `#435.f0f1df8d` (AC16), written blind because the design now states one formula for a
bare part's direct light and the earlier drafts' references took another. It was written from issue #435, the design
(`node scripts/design-section.mjs docs/canvas-primitives.md#material`, Material: texture maps, Asset: meshes), AGENTS.md,
GLOSSARY.md, ADR 0001, the published texts the design names (glTF 2.0's sections on meshes, textures and normal textures,
its Appendix B, and the READMEs of the KHR_materials extensions these samples use) and commit d52bc23a39 of the branch
worktree-github-issue-1396-2c5b2d, on top of main.

Brought up to the design at commit f4c0b9ff05, which by then says how a stretched highlight reads the DFG table. That
step read issue #6306 and `tests/acceptance/428-redraft-6306/`, the blind draft written for it, whose `stretchOf` and
`cosineOnRoundLobe` it imports, and `tests/acceptance/422-redraft-ac5/reference.ts`, and nothing of the implementation.

At the base, `tests/acceptance/428/` and `tests/acceptance/435/materials-redraft-ac16/` were read for their `helpers.ts`,
`reference.ts` and `samples.ts`, which this suite imports, `crates/deep-canvas-scene3d/src/gltf/walk.rs` and `probe.rs`
for what `dropped` lists and what the twin drops, and `crates/deep-gpu-layer/src/textures.rs`,
`crates/deep-canvas-scene3d/src/light/chains.rs` and `crates/deep-codecs/src/maps.rs` for how a document's maps are
counted against its image cap. Not read: the criterion's earlier tests, any shader of
`crates/deep-scene3d-render`, ADR 0112, ADR 0126, `parity/truth/`, other branches and pull requests.

## Criterion, tests and twin

| AC | ID | File | Tests | Planted twin |
| --- | --- | --- | --- | --- |
| 16 | `#435.f0f1df8d` | `ac16.test.ts` | the six samples import with an empty `dropped`, and 20 pixels of each are within 1% of the CPU reference in every channel; the planted importer fails | `drops_lobe_texture` (`deep-gpu run --planted`): every sample is still judged, every material with a lobe texture fails, and a failure names it and the texture |

## Samples

Views, licenses and SHA-256s come from `../435/materials-redraft-ac16/samples.ts`, but for the barn lamp's view, which
`samples.ts` widens to reach its collar; a sample is fetched on first use into `~/.cache/deepbuild-acceptance/khronos/`.
The 20 pixels are shared evenly between a sample's judged materials, and at most half of a material's are darker than
0.02.

| Sample | Light | Judged materials | What it holds |
| --- | --- | --- | --- |
| IridescenceLamp | none, a white unlit backdrop behind | 1 | light let through a film whose thickness is a texture |
| AnisotropyBarnLamp | a sun of π lx from the camera | 0 | the stretched metal and dielectric lobes under a coat, by their anisotropy and coat normal textures |
| SpecularTest | a white furnace | 6, 12, 18 | specular and specular color textures on black smooth dielectrics |
| AttenuationTest | none, a white unlit backdrop behind | 6 | absorption by a thickness texture |
| TransmissionTest | none, a white unlit backdrop behind | 1, 9 | a transmission texture, on glass and on a part-metal mask |
| SheenChair | a sun of π lx from the camera | 0 | sheen over the dielectric lobe |

### The barn lamp is drawn from a copy

`view3d` refuses the published AnisotropyBarnLamp with `over_budget`. The design counts each map whole, at its image's
size and in its format ("w × h × 4 B × 1.33 per decoded map"), against the document's 64 MiB, and a PNG decodes to
RGBA8; `textures.rs` adds up the same whole chains and reads no view, so coarser pixels don't lower the count. The file's four 2,048 px PNGs are read as five maps, since its normal map is the coat's too: 5 ×
22,369,620 = 111,848,100 B, where the cap is 67,108,864 B.

So `halved.ts` writes a copy in the test's own folder whose four images are 2 × 2 box means of the published ones, as the
design's encode job shrinks a map to a `max_size`. The copy takes 5 × 5,592,404 = 27,962,020 B. Its nodes, meshes,
materials, textures and samplers are the published file's, and the reference samples the copy's images. `dropped` is
read from the published file. The other five samples are drawn as published: IridescenceLamp takes 67,108,860 B, and the
rest at most 25,165,812 B.

This is the one place where the suite draws something other than the file the criterion names.

## The reference

`lobes.ts` takes the direct-light formula from the design's Material section: E(μ) = F0 × A(μ) + F90 × B(μ) by
quadrature, a dielectric's single scatter over a diffuse of base ÷ π × (1 − E(n·v)) × (1 − E(n·l)) ÷ (1 − Ē) in each
channel, and a metal's specular × (1 + Fₘ × (1 − E₁(n·v)) ÷ E(n·v)). Sheen and coat are layered over those lobes as
KHR_materials_sheen and KHR_materials_clearcoat say, and the stretched lobe is KHR_materials_anisotropy's. The sheen,
stretched, film and absorption functions are imported from `../428/reference.ts`, checked against each extension's text.

A stretched lobe reads the table as the design says from "So it reads the table, toward the view and toward each light, as
the round lobe that loses about as much" to "and A is E₁ − B": E₁ at roughness √αe and at the cosine on that round lobe, B
at the direction's own cosine and at its own roughness. `stretchedDfg` is the one copy of that rule, and
`../428-redraft2-ac1/` uses it too. Only the barn lamp has such a lobe, and its coat lies over it as before. It takes
the table from `splitAlbedo` in `../422-redraft-ac5/reference.ts`, whose E₁ is within 0.2% of a far finer grid
at a cosine of 0.25 or more. The quadrature here is up to 0.65% off there, and still serves every round lobe.

This folder first read E at the part's own roughness, whatever its anisotropy. At the 20 pixels of the lamp that a CPU copy
of the pick takes, that is up to 16.9% too dark, and more than 1% at 17 of them. Over 1,500 pixels it is up to 29% off on
the lamp's metal and up to 1.7% on its dielectric. The other five samples' references didn't change.

`geometry.ts` derives two steps itself, since `../428/reference.ts` gets them wrong for these files:

- **A normal in world space.** glTF's normal is "a unit XYZ vector perpendicular to the surface", and the inverse
  transpose of its node's global transform keeps it so. The imported step applies the inverse, which turns a rotated
  node's normals the wrong way: up to 6° on TransmissionTest's judged nodes, which are turned 177° about y.
- **A normal map's frame in a file without TANGENT.** The design puts a normal map's +y "toward the image's top edge",
  and glTF puts uv (0, 0) at the image's upper-left corner. So the tangent runs along ∂position ÷ ∂u and the bitangent,
  ±N × T, toward decreasing v. The imported frame points it toward increasing v, which laid SheenChair's map upside
  down. With TANGENT the bitangent is the cross product of normal and tangent times W, as glTF says.

`reference.ts` traces the sample's own triangles and samples its own textures. It judges a pixel only where the value is
exact for any correct renderer:

- 2 px inside the part's outline, one triangle under the whole pixel, no texture minified, metallic at 0 or 1, and n·v at
  0.5 or more (0.99 in the furnace); under the sun, a channel of 0.02 or more;
- none of these moves the value by more than a quarter of the 1%: a lobe texture's lowest or highest texel within 3
  texels, squared alpha widened by the normal's change over the pixel, a normal map laid in the part's tangent frame or in
  one from uv0's gradients, its z read or rebuilt, and the grain laid in the plane of the vertex normal or of the
  mapped one;
- glass at roughness 0.1 or less, with nothing but the backdrop within 8 px of where the ray leaves it.

Readings: the 1% is of the reference, or of 0.02 where the reference is darker, as in the earlier redraft; a stretched
lobe's Ē is read whole at roughness √αe, where the design puts E₁'s mean without naming B's (B's own mean over the
hemisphere would move the lamp's dielectric by at most 0.18%, so no pixel is left out for it); the grain follows the
file's tangents where it has them; light let through glass keeps 1 − the Fresnel's, or the film's, strongest channel at n·v.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 RUSTC_WRAPPER= CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/435-redraft2-ac16 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/435-redraft2-ac16/tsconfig.json
```

The suite builds `deep-gpu` once under `scripts/lease` and draws on macOS's Metal device; elsewhere it reads
`INCONCLUSIVE`. Each sample is drawn by a `deep-gpu run` of its own and logs its pixels per material and the worst
difference. A sample that is refused, can't be read or gives fewer than 20 pixels is listed as unjudged and the rest are
judged all the same, so a failing test names every sample's problem at once.

## Assumed surfaces

None beyond the base's: `deep-gpu run` with `probe` and `view3d` (targets `linear` and `ids`), and
`--planted drops_lobe_texture`.
