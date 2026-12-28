# #435 AC16: lobe textures in six Khronos samples, held to a CPU reference

A blind redraft of AC16's test (see `REDRAFT.md`), written from issue #435, its design sections and the base commit
`f982cff48a` only. No implementation of #435 was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to another blind redraft.

## What was read

- Issue #435 (`gh issue view 435 --repo windoliver/deepbuild`): scope, the 24 criteria, the Proof line, the owner's
  comment.
- `AGENTS.md`; the job brief (its surface contract for the `probe` call, `view3d` with `imports: true`, the planted
  programs, the run commands).
- The design: `node scripts/design-section.mjs --issue 435` (What holds a document to its rules; Material: texture
  maps); in `docs/canvas-primitives.md`: Material, Material: texture maps (whole, its Cost line included), Asset, Asset:
  meshes, Asset: skinned playback, Operator output (the lobe outputs), Check input: asset kinds.
- For surfaces only, at the base: `tests/acceptance/428/helpers.ts` and `reference.ts` (imported read only),
  `428/redraft-ac1/` (its README and REDRAFT for form), `1984-redraft-a/` and `2044/` (for `lane.json`, `twins.json`
  and README form).

## Criterion

| AC | ID | Criterion | Test |
|---|---|---|---|
| AC16 | `#435.f0f1df8d` | The Khronos samples IridescenceLamp, AnisotropyBarnLamp, SpecularTest, AttenuationTest, TransmissionTest and SheenChair, fetched by hash on first use, import with an empty `dropped` and render within 1% of a CPU reference that samples the same textures, at 20 sampled pixels each on one machine. A planted importer that still drops a lobe texture fails, naming the material and the texture | `ac16.test.ts` |

The ID is the first 8 hex digits of SHA-256 of the checkbox's text, trimmed, whitespace collapsed, `- [ ] ` dropped.

Tests (`ac16.test.ts`):

1. `AC16 #435.f0f1df8d IridescenceLamp, AnisotropyBarnLamp, SpecularTest, AttenuationTest, TransmissionTest and SheenChair, fetched by hash on first use, import with an empty dropped and render within 1% of a CPU reference that samples the same textures at 20 sampled pixels each`:
   the six `.glb` files are fetched by SHA-256 into `~/.cache/deepbuild-acceptance/khronos/` (never committed) and
   handed to one `deep-gpu run`: a `probe` call over all six, whose every entry must be admitted with `dropped: []`,
   then one `view3d` per sample (`imports: true`, targets `linear` and `ids`). In each frame, 20 pixels are picked in a
   seeded order among those whose 2 px neighbourhood shows the asset in the `ids` target and that `reference.ts` can
   hold exactly; each channel must be within 1% of the reference (1% of 0.02 where the reference is under 0.02).
2. `AC16 #435.f0f1df8d a planted importer that drops each material's first lobe texture fails, naming the material and the texture`:
   the same run under `--planted drops_lobe_texture`; for every material in the six files that holds exactly one lobe
   texture, a failure must name that material (index and name) and that texture (`<extension>/<key>`).

Twin: `drops_lobe_texture` (`twins.json`).

## The six samples

glTF-Sample-Assets at `edc7c9e67c639d230715049ee31f9a96a6babbbe` (428's pinned commit), each `glTF-Binary/<name>.glb`:

| Sample | Bytes | SHA-256 | License | Light | Judged materials (lobe textures) |
|---|---|---|---|---|---|
| IridescenceLamp | 4,083,912 | `17cfdc79ec9e38fadb28db159734c5f9592ca423977b546e5057e350ba29ff13` | CC-BY-4.0 | none, white backdrop | 1 (iridescence thickness) |
| AnisotropyBarnLamp | 7,833,440 | `0e728826c30bd6f3a18a0911db9f5f9ddc2dafa8e20bf9c3312c9625d1e32a24` | CC-BY-4.0 | sun behind the camera | 0 (anisotropy, clearcoat normal) |
| SpecularTest | 223,376 | `cf789c68c3ab4b74877da3c5992c612c213f9c901ed4fafbf9be362f434e48d9` | CC-BY-4.0 | white furnace | 6 (specular), 12 and 18 (specular color) |
| AttenuationTest | 57,532 | `7ca161b7f8a9e4b2ac1f7f75816b5848bb31f3b4c226c4cb731b487c8809b756` | CC-BY-4.0 | none, white backdrop | 6 (thickness) |
| TransmissionTest | 1,473,792 | `dd9732dae5517f8605ad4324d78b077b969c3e8357c056280d0a4e4b67797d15` | CC0-1.0 | none, white backdrop | 1 and 9 (transmission) |
| SheenChair | 4,125,648 | `f0af2a2b102d28d540236306ae19f8fb36842df76bd38cf76f063f9bd2853399` | CC0-1.0 | sun behind the camera | 0 (none: its sheen is factors) |

SpecularTest, AttenuationTest and SheenChair carry 428's pins; the other three were fetched once at that commit and
hashed here.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree's own target> \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/435/materials-redraft-ac16 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`deep-gpu` is built once per file inside the run (428's `useGpu`). Off macOS the tests read INCONCLUSIVE; without the
network and an empty cache they read BLOCKED, naming the file.

## Files

| File | Holds |
|---|---|
| `ac16.test.ts` | the two tests |
| `helpers.ts` | fetching by hash, `deep-gpu run` with any planted name, the probe's `dropped` read, each sample's document, the pixel pick and the 1% comparison |
| `samples.ts` | the six pins, licenses, views, lights, backdrops and judged materials |
| `reference.ts` | the CPU reference with textures, built on `../../428/reference.ts` (see below) |

## Surfaces invented here (beyond the brief)

- A whole-scene `mesh.asset@1` (`params: {sha256, node: {scene: 0}}`), the orthographic `camera@1`, `sky@1` (dark and
  the white furnace), `light.sun@1`, `mark.box@1` backdrops and `view3d` with `assets`, `licenses` and `targets` are
  428's, used as 428 used them.
- A probe entry's `dropped` item names its material by `material: <index>`, as the brief gives; the failure text names
  that index and the file's material name.
- The `ids` target's pick for a pixel of the sample is `asset` or starts with `asset#`; the test doesn't depend on the
  sub-address's form.
- `deep-gpu run --planted drops_lobe_texture` is the brief's; its dropped entry's `input` is `<extension>/<key>`.

## The CPU reference

`reference.ts` reuses 428's ray tracer, glTF reader, PNG reader and lobes (`brdfCos`, `iridescence`, GGX, Beer-Lambert)
and adds what AC16 needs: every texture a judged material samples (core slots and every `*Texture` key of its
extensions, `KHR_texture_transform` with rotation, either UV set), read by role (base color, emission, sheen color and
specular color from sRGB, the rest as stored), and applied as glTF's extensions define: metallic-roughness (G, B),
specular strength (A), specular color, sheen color and roughness (A), iridescence (R) and its thickness (G, between
minimum and maximum), anisotropy (RG direction turned by the rotation, B strength), transmission (R), thickness (G,
scaled with the node), clearcoat (R), its roughness (G) and its normal map over the base, with the base attenuated by
the coat's Fresnel. Three lights:

- `sun`: one π lx sun behind the orthographic camera, so the light, the view and the half vector coincide and every
  Fresnel convention agrees; opaque pixels only.
- `none`: no light and an unlit white backdrop: a transmissive pixel is transmission × (1 − metallic) × (1 − F) ×
  base × attenuation × the copy, with F the dielectric's or, mixed by weight, the thin film's (rgb_mix: 1 − max F);
  an opaque pixel is 0. Smooth transmission only, and the copy must be flat where it's read.
- `furnace`: radiance 1 everywhere: a black, smooth, non-metal pixel facing the view (n·v ≥ 0.99) reflects specular ×
  F0 × specular color.

A pixel is held only where the reference is exact for any program built to the design: inside its node by 2 px, one
triangle under the whole pixel, every shaded texture magnified, each lobe texture's texels within 2 of the sample
point moving the reference by under 0.25%, the lobe wider than the pixel, and (with a normal map, a coat normal or
anisotropy) the two tangent-frame conventions agreeing within 0.25%.
