# Blind redraft of #428's criterion 1, first clause: three Khronos samples within 1% of a CPU reference

Written blind from issue #428, the design (`docs/canvas-primitives.md`: Material and Asset: meshes), glTF 2.0's Appendix
B, the READMEs of KHR_materials_sheen, KHR_materials_anisotropy, KHR_materials_specular, KHR_materials_ior and
KHR_materials_diffuse_transmission, AGENTS.md, GLOSSARY.md, ADR 0001 and the base, commit d52bc23a39 of the branch
worktree-github-issue-1396-2c5b2d, on top of main. No shader and no earlier test of this criterion was read. Of the
implementation only the import report was read, to see that it lists every material of a file.

Imported from other suites: `useGpu` (178); fetching a sample by hash, documents, frames, object IDs and the import
report (428's helpers); reading a glTF file, casting rays, sampling textures and the frame of a file's own tangents
(428's `reference.ts`), with its sheen and anisotropy lobes, checked against the two extensions' texts. The lobes under
them are those of `tests/acceptance/422-redraft-ac5/reference.ts`, written from the design.

## Criterion and tests

`#428.df10ac08`, first clause: "The Khronos samples SheenChair, AnisotropyStrengthTest and DiffuseTransmissionTest,
fetched by hash on first use and never committed, import with their sheen, anisotropy and diffuse transmission and
render within 1% of a CPU reference of the same lobes on the same machine". Its other clauses have their own tests, and
the clause names no planted program.

| Test in `khronos-samples.test.ts` | What it judges |
| --- | --- |
| the samples import and match | the import's sheen, anisotropy and translucency fields equal the file's; every judged pixel is within 1% |
| a picture without the lobes | on the CPU alone: at the same pixels, leaving out the sheen, the stretched highlight or the light let through misses the reference of every material |

The design changed the diffuse under these lobes, so a program that still draws the older terms misses about two thirds
of the chair's channels, by up to 3.2%, and five of the six lit planes, by up to 1.6%.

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

Left out: roughness 0 and 1/6, whose lobe is narrower than a pixel on a sphere; strength 0 and roughness 1, where the
stretched lobe is the round one; the planes whose amount is 0, or 1 on their lit side; and the planes whose amount or
color comes from a texture.

## The reference (`samples.ts`)

- The lobes under the sheen and beside the light let through are the bare part's: the design's dielectric and metal, with
  E read at the part's own roughness. The stretched lobe takes the round lobe's place.
- Sheen: "adds a soft lobe that rises toward grazing angles and lowers the base lobes by what it reflects", with
  KHR_materials_sheen's distribution, visibility and albedo scaling.
- Anisotropy: "stretches the specular lobe along the part's tangent, turned by rotation", with KHR_materials_anisotropy's
  distribution and visibility.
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
stretched lobe never sends back more than it receives, and at strength 0 it is the round lobe; the frame for a normal map
agrees with the bitangents that AnisotropyStrengthTest ships on all 97,216 of its triangles (smallest cosine 0.998).

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 RUSTC_WRAPPER= CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/428-redraft2-ac1 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/428-redraft2-ac1/tsconfig.json
```

The samples are fetched by SHA-256 into `~/.cache/deepbuild-acceptance/khronos/` on first use, and the test fails if a
committed file holds their bytes. The file builds `deep-gpu` with the test seam under `scripts/lease`; with no build
grant it reads `INCONCLUSIVE:`, which is not a pass. The author ran neither test: no build was made for this folder.

## Assumed surfaces

None beyond the base's: `deep-gpu run` with `view3d` calls, their `linear` and `ids` targets and `imports` report,
`mesh.asset@1`, `camera@1`, `light.sun@1` and `sky@1`.
