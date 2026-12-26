# Blind redraft of #428's criterion 1, first two clauses: three Khronos samples and the roughness 1 column

Written blind from issue #428, the design (`docs/canvas-primitives.md`: Material and Asset: meshes), glTF 2.0's Appendix
B, the READMEs of KHR_materials_sheen, KHR_materials_anisotropy, KHR_materials_specular, KHR_materials_ior and
KHR_materials_diffuse_transmission, AGENTS.md, GLOSSARY.md, ADR 0001 and the base, commit d52bc23a39 of the branch
worktree-github-issue-1396-2c5b2d, on top of main. No shader and no earlier test of this criterion was read. Of the
implementation only the import report was read, to see that it lists every material of a file.

Brought up to the design at commit f4c0b9ff05, which by then says how a stretched highlight reads the DFG table. That
step read issue #6306 and `tests/acceptance/428-redraft-6306/`, the blind draft written for it, and nothing of the
implementation.

Imported from other suites: `useGpu` (178); fetching a sample by hash, documents, frames, object IDs and the import
report (428's helpers); reading a glTF file, casting rays, sampling textures and the frame of a file's own tangents
(428's `reference.ts`), with its sheen and anisotropy lobes, checked against the two extensions' texts. The lobes under
them are those of `tests/acceptance/422-redraft-ac5/reference.ts`, and a stretched part's those of
`tests/acceptance/435-redraft2-ac16/lobes.ts`, which reads the same table; all are written from the design.

## Criterion and tests

`#428.df10ac08`, first two clauses: "The Khronos samples SheenChair, AnisotropyStrengthTest and DiffuseTransmissionTest,
fetched by hash on first use and never committed, import with their sheen, anisotropy and diffuse transmission and
render within 1% of a CPU reference of the same lobes on the same machine; in AnisotropyStrengthTest the roughness 1
column equals its strength 0 sphere within 1 code value". Its other clauses have their own tests, and these two name no
planted program.

| Test in `khronos-samples.test.ts` | What it judges |
| --- | --- |
| the samples import and match | the import's sheen, anisotropy and translucency fields equal the file's; every judged pixel is within 1% |
| the roughness 1 column | materials 43 to 48, seen straight on under one sun, equal the strength 0 sphere below them (material 42) in the final target, pixel by pixel, within 1 code value |
| a picture without the lobes | on the CPU alone: at the same pixels, leaving out the sheen, the stretched highlight or the light let through misses the reference of every material |

The design changed the diffuse under these lobes, so a program that still draws the older terms misses about two thirds
of the chair's channels, by up to 3.2%, and five of the six lit planes, by up to 1.6%.

This folder first read E for a stretched highlight at the part's own roughness, as if it were round. A program that still
does draws the spheres too dark. Its largest error at the judged pixels, on the CPU:

| Strength | Roughness 1/3 | 1/2 | 2/3 | 5/6 |
| --- | --- | --- | --- | --- |
| 1 | not judged | −45.1% | −38.5% | −23.6% |
| 5/6 | −30.3% | −30.9% | −27.4% | −16.8% |
| 2/3 | −19.1% | −18.8% | −17.5% | −10.9% |
| 1/2 | −11.8% | −10.4% | −9.7% | −6.2% |
| 1/3 | −6.5% | −4.7% | −4.2% | −2.8% |
| 1/6 | not judged | −1.2% | −1.0% | −0.7% |

So it fails on 21 of the 22 spheres; material 36 (roughness 5/6, strength 1/6) can't tell the two apart. The chair's and
the planes' reference didn't change. On the CPU, a lobe squeezed across the grain by an aspect ratio of
√(1 − 0.9 × strength) misses the roughness 1 column by 20 to 182 code values.

| Sample | View | Light | Materials | Pixels judged |
| --- | --- | --- | --- | --- |
| SheenChair | the backrest from the front | a sun of π lx behind the camera | 0, the velvet | 1,335 |
| SheenChair | the seat, 60° up from the front | a sun of π lx behind the camera | 0 | 705 |
| AnisotropyStrengthTest | roughness 1/2, 2/3 and 5/6 | a sun of π lx, off the camera's axis | 22 to 27, 29 to 34, 36 to 41 | 207 to 244 each |
| AnisotropyStrengthTest | roughness 1/3, closer | the same | 16 to 19 | 478 to 648 each |
| DiffuseTransmissionTest | the side away from the light | the file's own, 1 lx toward +Z | 1 to 4, 6 to 9 | 163 to 245 each |
| DiffuseTransmissionTest | the side toward the light | the file's own | 1 to 3, 6 to 8 | 104 to 180 each |

The counts come from casting the rays on the CPU over a lattice of every 5th, 8th or 12th pixel. Fewer than 90% of a
material's pixels drawn fails by name.

Left out: roughness 0 and 1/6, whose lobe is narrower than a pixel on a sphere; strength 0, where the
stretched lobe is the round one, and roughness 1, which the column holds; the planes whose amount is 0, or 1 on their
lit side; and the planes whose amount or color comes from a texture.

## The reference (`samples.ts`)

- The lobes under the sheen and beside the light let through are the bare part's: the design's dielectric and metal, with
  E read at the part's own roughness.
- Sheen: "adds a soft lobe that rises toward grazing angles and lowers the base lobes by what it reflects", with
  KHR_materials_sheen's distribution, visibility and albedo scaling.
- Anisotropy: "stretches the specular lobe along the part's tangent, turned by rotation", with KHR_materials_anisotropy's
  distribution and visibility. E follows the design from "So it reads the table, toward the view and toward each light, as
  the round lobe that loses about as much" to "and A is E₁ − B": `stretchedDfg` in `435-redraft2-ac16/lobes.ts`, the one
  copy both folders use.
- Light let through: "by amount and color, with no blur", times "1 − the Fresnel's strongest channel at the half angle",
  taken with the light mirrored to the viewer's side. The reflected diffuse keeps 1 − amount
  (KHR_materials_diffuse_transmission).

- A normal map's frame, for a file without tangents such as the chair: T along the position's derivative by u, B =
  ±(N × T) pointing up the image, toward decreasing v. glTF 2.0 reads green as Y and puts texture coordinate (0, 0) at
  the image's upper-left corner (3.9.3 and Textures), and the design has "+y toward the image's top edge as on a
  material's normal map". For such a file 428's `frameOf` points B down the image, so only its normal is taken. The first
  version of this folder used that frame and missed the chair alone, by up to 33%.

A pixel is judged only where the texts leave one answer:

- one triangle covers all of it, and its node reaches 2 px past it;
- n·l × n·v is 0.25 or more: there no visibility term passes the 1 that the published code clamps it to;
- its textures are magnified;
- no other part lies between the light and it, or the points 10 cm above and below it;
- its value moves by at most 0.3% between the two usual tangent frames, a normal map's z read or rebuilt, the sheen's two
  albedo scalings, and a lobe widened by half the squared change of the normal over a pixel.

Channels whose reference is under 0.02 are skipped.

Checked on the CPU before delivery: a white dielectric under a white sheen sends back 1.000 of what it receives when
scaled by the view alone and less when scaled by both; the sheen's albedo agrees with a finer grid to 0.00002; a
stretched lobe's single scatter never sends back more than it receives; at strength 0 and at roughness 1 the stretched
lobe is the round one, and reads the table as it does; the frame for a normal map agrees with the bitangents that
AnisotropyStrengthTest ships on all 97,216 of its triangles (smallest cosine 0.998). The design's rule for a stretched
lobe is an approximation: with the light it gives back, a white metal sends back 0.94 to 1.02 of what it receives where
n·v is 0.3 or more.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 RUSTC_WRAPPER= CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/428-redraft2-ac1 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/428-redraft2-ac1/tsconfig.json
```

The samples are fetched by SHA-256 into `~/.cache/deepbuild-acceptance/khronos/` on first use, and the test fails if a
committed file holds their bytes. The file builds `deep-gpu` with the test seam under `scripts/lease`; with no build
grant it reads `INCONCLUSIVE:`, which is not a pass. The author ran none of the tests: no build was made for this folder.

## Assumed surfaces

None beyond the base's: `deep-gpu run` with `view3d` calls, their `final`, `linear` and `ids` targets and `imports`
report, `mesh.asset@1`, `camera@1`, `light.sun@1` and `sky@1`.
