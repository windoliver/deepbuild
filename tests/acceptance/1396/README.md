# Blind acceptance tests of #1396: real-time light held to our own path tracer

Written blind from issue #1396, the closed issues it depends on (#178, #460, #475), the design sections it links
(`node scripts/design-section.mjs --issue 1396 --all`: technical design, The canvas parity suite; canvas primitives,
Export: path-traced finals, Material, Material: subsurface and Determinism class), GLOSSARY.md, AGENTS.md, ADR 0001 and
the base commit `658b8cd641`. No implementation of #1396 was read.

At the base only surfaces and names were read: `scripts/parity-suite.mjs` and its `.json`, `scripts/parity-runner.mjs`,
`scripts/oracle-lane.mjs`, `scripts/parity-scan.mjs`, `crates/deep-oracle`'s command line, `deep-gpu run`'s arguments,
calls, test adapters and fingerprint (`crates/deep-gpu-layer/src`: `main`, `calls`, `seam`, `golden`, `compare`,
`view3d_args`, `finals`; `crates/deep-gpu/src/seam.rs`), render.noise's fields (`crates/deep-canvas-loop/src/noise.rs`)
and the suites 178, 178-redraft-b, 458, 459, 460 and 476, with one search for a name each in 475 and 481. No expected
value comes from any of them. For criterion 8 no shader and no other suite's lobe reference was opened: the quadrature
comes from the design and the published texts it names, glTF 2.0's Appendix B and the READMEs of KHR_materials_clearcoat,
KHR_materials_sheen, KHR_materials_iridescence and KHR_materials_specular.

## Criteria, tests and planted twins

| AC | ID | File | Tests | Planted twin, and what it must read |
| --- | --- | --- | --- | --- |
| 1 | `#1396.03ab72cd` | `spheres.test.ts` | the shipped scene passes at 512² and 4,096 samples; its lit fraction and its shadow band's SSIM, recomputed from the frames the lane compared, meet the limits and equal what the lane reports within 0.01 | the twins of criteria 3 and 4 |
| 2 | `#1396.8d796851` | `spheres.test.ts` | the twin alone | `tone_maps_differ`: `INVALID`, naming both tone maps |
| 3 | `#1396.5bc65ae3` | `spheres.test.ts` | the twin alone | `shadow_edge_hardened`: `FAIL`, naming the shadow band, whose SSIM is 0.96 or less while the whole frame's stays above it |
| 4 | `#1396.ae46a757` | `spheres.test.ts` | the twin alone | `lit_pixels_off`: `FAIL`, naming the lit region's fraction, which is under 95% while the mean ΔE2000 is under 2 |
| 5 | `#1396.76b6f70a` | `spheres.test.ts` | the twin alone | `ambient_dropped`: `FAIL`, naming the region, while every final.match row holds |
| 6 | `#1396.9931eadc` | `reference.test.ts` | two seeds under the noise limit; without ray queries `BLOCKED`; on another GPU `INCONCLUSIVE`, naming both | the same row at 64 samples: `INVALID`, naming `render.noise` |
| 7 | `#1396.5b8cb81e` | `spheres.test.ts` | the shipped lane states its unbiased reference and runs | `reference_denoised` and `reference_stopped`: `INVALID`, naming `denoise` and `path.stop`, with nothing drawn in the store |
| 8 | `#1396.8055c80d` | `materials.test.ts` | 27 cases within 1% of the f64 quadrature (`albedo-reference.ts`), none past 1 | `coat_share_twice`: every albedo at 1 or under, and `FAIL`, naming the coat, the base and the angle |
| 9 | `#1396.b89ce898` | `materials.test.ts` | each sphere meets the lit fraction on its own pixels, and its linear mean in raster is within 1% of the traced one | `coat_base_undimmed`: the coated sphere's mean more than 2% up and `FAIL`, naming the coat; the other two `PASS` |
| 10 | `#1396.a152e8d0` | `slab.test.ts` | the final's shares through 2, 6 and 10 mm within 4 combined standard errors of the f64 walk (`walk-reference.ts`), summing to 1 within 0.5% | `radius_in_centimetres`: more than 0.8 of the blue beam through 10 mm and `FAIL`, naming blue |
| 11 | `#1396.121a163e` | `materials.test.ts` | each ablation twin changes at least 1% of its sphere's pixels by ΔE2000 above 2 in both paths | the sheen row with its document's sheen weight at 0: agrees in both paths, equals its twin, and reads `INVALID`, naming the sheen |
| 12 | `#1396.1dc216de` | `taste.test.ts` | the run writes the lane's frames, masks and failing regions; INCONCLUSIVE until `TASTE.json` names exactly those files | a call on other files, or none |

`twins.json` maps each criterion to its planted programs. Criteria 6, 11 and 12 have none by name: their wrong programs
are a changed row, a changed document and a missing call.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 RUSTC_WRAPPER= CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/1396 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1396/tsconfig.json
```

The first run that finds the lane builds `deep-gpu` (with the test seam) and `deep-oracle` under `scripts/lease`, once a
file, into `CARGO_TARGET_DIR`. A file's runs share one store, so a final is traced once a file. A run with no build
grant reads `INCONCLUSIVE:`, and a lane that answers BLOCKED reads `BLOCKED:`; neither is a pass. `BASE-FAILURE.txt` is
the run at the base.

## Assumed surfaces

**The lane.** `scripts/parity-suite.json` gains `lanes.truth`, with a `runner` as the other lanes have, and five rows of
`"lanes": ["truth"]`: `parity/truth/spheres.scene`, `parity/truth/coat.scene`, `parity/truth/sheen.scene`,
`parity/truth/iridescence.scene` and `parity/truth/slab.scene`. Each has a `document`, a path from the repository's root
or an absolute one, and twins that fail. The first four state `"samples": 4096, "size": 512`, and the three materials
name their lobe: `"lobe": "coat" | "sheen" | "iridescence"`.

`node scripts/parity-suite.mjs run truth` takes `--suite`, `--store`, `--commit` and `--planted` as the other lanes do.
The tests give it a suite file of their own that holds the shipped `lanes.truth` and the shipped rows they need, with
`twins: []` where only the planted run counts, `samples: 64` for criterion 6 and another `document` for criterion 11.
All the lane draws or keeps goes under `--store`. A later run with the same store reads a kept final, whatever its
`--commit`, and leaves the files an earlier row names as they were.

A run with `--planted` judges each row's own request under that program and each twin's request under the twin's own, so
a row the program doesn't touch still passes. The suite holds a row's twin to `FAIL`, so a program that reads `INVALID`
is reached by `--planted` alone and is no row's twin.

`lanes.truth.adapters`, which the shipped suite leaves out, is a file of test adapters that the lane hands to `deep-gpu
run --adapters`. The kept reference carries the adapter it was traced on.

**The documents.** `spheres` holds at least two `ball@1` items (a final refuses `mark.sphere@1`), a plane, one light, a
`light.sun@1`, and a `sky@1` whose `ambient_top` equals its `ambient_low` and is above 0. Each material document holds
one `ball@1` of `radius` 0.25 and one light, a `light.sun@1`. The ball's `material` names a `material@1` item that states
numbers, only in `base_color`, `metallic`, `roughness`, `specular_level`, `specular_color`, `ior`, `coat`,
`coat_roughness`, `sheen` and `iridescence`, with the named lobe at 1 and the other two at 0. The coat's base is
`base_color` 0.5, `metallic` 0 and `specular_level` 0, the sheen's has `metallic` 1 and the film's `metallic` 0. The
sun's 45° and the black surroundings are the issue's and no test reads them.

**The verdicts.** A run the lane refuses reads `INVALID`, as #460's `not_square` does, and its `reason` names what is
wrong: the tone map and both sides' values of `tone_map`; `render.noise`; `denoise`; `path.stop`; the lobe that changes
nothing. A comparison that fails reads `FAIL`, and its `reason` names the region (`lit`, `shadow_band`), the word
`fraction` for a pass fraction, the material, the layers and the angle in degrees (`coat`, `base`, `80°`), or the
channel (`blue`). Without ray queries it reads `BLOCKED`, naming ray queries. Where the run's adapter isn't the one the
kept reference was traced on, it reads `INCONCLUSIVE`, naming both adapters.

**The row.** A `truth` row of the record carries the runner's `truth` object, as an oracle row carries `oracle`. A row
that fails, or is refused for a lobe that changes nothing, was drawn, so it carries the object as a passing row does. The
tests read these fields and no others:

| Field | Rows | Meaning |
| --- | --- | --- |
| `truth.reference {samples, denoise, stop, roulette}` | spheres | the reference's receipt: `4096`, `"none"`, `"none"`, `"unbiased"` |
| `truth.noise {variance, max}` | spheres | render.noise's measure between two seeds' tone-mapped references, and the fixture's limit |
| `truth.match [{iou, ev}]` | spheres | final.match's rows for the compared raster frame |
| `truth.regions.lit.fraction`, `truth.regions.shadow_band.ssim` | spheres | the share of the lit pixels under ΔE2000 2, and the SSIM pooled on the band |
| `truth.regions.sphere.linear {raster, traced}` | materials | the sphere's mean `[r, g, b]` in linear light before the tone map |
| `truth.frames {raster, traced}` | spheres, materials | the two tone-mapped frames the lane compared, 8-bit PNGs of 512 × 512, absolute or under the store |
| `truth.masks {lit, shadow_band}` or `{sphere}` | spheres, materials | each region as a PNG of the same size, white inside |
| `truth.failing` | spheres, materials | a PNG that marks the failing pixels |
| `truth.albedo [{roughness, view, shipped}]` | materials | the shipped evaluation's directional albedo `[r, g, b]`, one entry for each roughness 0.05, 0.3 and 1 and view 0, 45 and 80 |
| `truth.ablation {raster, traced}` | materials | the share of the sphere's pixels the ablation changes by ΔE2000 above 2 in each path |
| `truth.slab [{thickness, channel, paths, reflected, transmitted}]` | slab | one entry for each thickness 0.002, 0.006 and 0.01 m and each of `"red"`, `"green"` and `"blue"`; a side is `{share, error}`, its standard error |

**The planted programs**, each reached by `--planted <name>`:

| Name | Program |
| --- | --- |
| `tone_maps_differ` | the traced side goes through another `tone_map` than raster |
| `shadow_edge_hardened` | the raster frame's shadow edge is hard |
| `lit_pixels_off` | 6% of the raster frame's lit pixels are off by ΔE2000 8; on a material row, 6% of the sphere's, so it can be the twin of the sheen's and the film's rows |
| `ambient_dropped` | the raster shader drops the ambient and raises the sun until the mean luminance is within 1/3 EV |
| `reference_denoised` | the lane asks for its reference with `denoise: oidn` |
| `reference_stopped` | the lane asks for its reference with `path.stop` |
| `coat_share_twice` | the shipped evaluation takes the coat's share from the base twice |
| `coat_base_undimmed` | the raster coat leaves the base undimmed |
| `radius_in_centimetres` | the final's walk reads `radius` in centimetres, so each mean free path is 100 times longer |

## Readings

- **Lit fraction (1, 4, 9).** The share of a region's pixels under ΔE2000 2, by `deep-oracle delta-e2000` on the two
  tone-mapped frames (sRGB, D65). On a material row the region is the whole sphere. Criterion 4's mean passes under the
  same number, a mean ΔE2000 of 2.
- **SSIM (1, 3).** Wang and others 2004: an 11 × 11 Gaussian window of σ 1.5, K1 0.01, K2 0.03, on encoded Rec. 709 luma
  in 0 to 1, its map averaged over a region. Criterion 3 names no measure for its whole-frame pool, so it is this same
  one over every pixel with the same limit, 0.96: the pool that would hide the edge.
- **Another machine (6).** Another adapter than the one that traced the reference the store keeps. A run there doesn't
  trace its own and pass.
- **Before rendering (7).** A new store holds no PNG, raw frame or final after the refused run.
- **Roughness (8).** The named lobe's own: `coat_roughness`, `sheen.roughness`, and `roughness` for the film, which
  replaces the specular lobe's Fresnel. A diffuse base has no roughness for the coat's cases to vary.
- **The published layering (8).** GGX with α = roughness² and the height-correlated Smith term; Schlick at v·h; the
  specular lobe times 1 + F0 × (1 ÷ E − 1), as the design has it, the coat's lobe left as published. The coat mixes over
  the base by coat × (0.04 + 0.96 × (1 − n·v)⁵). The sheen is the Charlie lobe with its own visibility term. The base
  under it is scaled by 1 − max(color) × E(n·v), of the README's two forms the one the design's words give: the sheen
  "lowers the base lobes by what it reflects". The film replaces the specular lobe's Fresnel where that Fresnel is read,
  at v·h, which is why the design counts its cost per light, and the diffuse base keeps 1 − its largest channel.
- **The walk (10).** The beam enters along the normal and isn't refracted, steps are exponential with mean `radius` in
  each channel, scattering is isotropic and loses nothing (color white), and a path ends where it first leaves the slab.
  The issue's own number fits: e^(−0.01 ÷ 0.07) = 0.87 of the blue beam goes straight through 10 mm at 7 cm. The final's
  own standard error may be at most 0.002 of the beam, so a loose one can't pass it: a path that draws one channel's step
  for all three weighs at most 3, and 10⁶ of those give at most 0.0015.
- **No picture is judged (1 to 11).** The tests recompute numbers from the frames the lane compared. Only criterion 12
  shows anyone a picture.

`TASTE.json` is `{issue: 1396, criterion: "#1396.1dc216de", verdict: "looks_right" | "looks_wrong", who, when,
screenshots: {<file>: <sha256>}}`, as #476's.
