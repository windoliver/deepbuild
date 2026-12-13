# Acceptance tests for #1635: HDR images in and out

Radiance and OpenEXR read by the probe, gain-map JPEG and HDR KTX2 environments, and scene-linear EXR frames out.

Written blind from issue #1635's body, the design sections it links and the base commit `974eb6fc0` ("Merge pull
request #4941"), by a job that saw no implementation; none existed. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #1635's body: title, scope, ten acceptance criteria, proof line. Not its comments.
- `node scripts/design-section.mjs --issue 1635`: canvas primitives, Sky `sky@1`: environment (`environment.from` an
  equirectangular HDR by hash, `sun_from`), Asset job: imports, and Export (`export.target@1`, the `exr` export of
  scene-linear color, depth, normal and ID layers).
- At the base: `crates/deep-codecs/src/lib.rs` (`serve`, `run`, `Caps`, `Planted`, `format`, the `probe`, `decode` and
  `transcode` jobs, `refused`), `src/maps.rs` (`Ready::json`: `format`, `size`, `mips`, `bytes`; `DEEP_CODECS_PLANT`),
  `src/pipe.rs` (one JSON job a line in, `{"reply", "file"}` a line out); `crates/deep-canvas-scene3d/src/hdr.rs`
  (`decode`, `sun`, `luminance`, `clipped`), `src/sky.rs` (`SunFrom`, threshold 10 and angle 0.53 by default),
  `src/scene/air.rs` (how `sun_from` decodes the asset and calls `hdr::sun`), `src/light.rs` (`DECODED_CAP`, 64 MiB);
  `crates/deep-scene3d-render/src/env.rs` (`Equirect`, `Equirect::dir`, `basis`, `sh9`, `source`, `hdr`) and
  `src/lib.rs` (`read_pre_tone`, `read_depth`, `read_normal`, `read_ids`); `crates/deep-show/src/maps.rs` and
  `crates/deep-show/src/export/run.rs` (`unknown_target`); `scripts/proof-change.mjs` (`criterionId`); the suites
  `tests/acceptance/4380`, `447`, `4630`, `501`, `418`, `2516`.

## Surfaces an implementation must provide

The decode worker is driven as its own process: `tool/worker.rs` calls `deep_codecs::serve(DECODE_WORKER, args)`, as
the app's helper starts it, with `--planted <name>` and `--caps <json>` as at the base. Each job is one JSON line on
stdin and each reply one `{"reply": …}` line on stdout.

| Surface | Shape the tests read |
| --- | --- |
| `{"op": "probe", "path"}` on a `.hdr`, `.exr`, gain-map `.jpg` or HDR `.ktx2` | `asset.probe.streams[0]` with `max_luminance` (a number); `asset.dropped` naming each part after the first by its part name; `asset.warnings` naming the missing gain map (`/gain.?map/i`) for a JPEG with a secondary image and no ISO 21496-1 metadata; a refusal is `{refused: {code, …}}` |
| `{"op": "decode", "path", "out", "format": "rgba32f"}` | `decoded.streams[0].size: [w, h]` and `frames[0].file`, a file in `out` of little-endian f32 RGBA, rows top-down, the file's scene-linear values (OpenEXR halves widened exactly) |
| `{"op": "decode", "path", "out"}` (no `format`) | the stored texels: `decoded.streams[0].store: "rgb9e5"`, `bytes` (what the decoded-image cap counts) and `frames[0].file`, a file of little-endian RGB9E5 words (9-bit R, G, B mantissas from bit 0, 5-bit exponent at bit 27, bias 15) |
| The decoded-image cap in the worker | `Caps.max_decoded_bytes`, 64 MiB by default; a file over it is `{refused: {code: "over_cap", cap: "max_decoded_bytes", …}}`, from the header alone |
| `{"op": "transcode", "path", "role": "environment", "bc", "out"}` on an HDR KTX2 | `format` matching `/bc6h/i` with `bc: true` and `/rgba16f/i` with `bc: false`; `mips`; `bytes`, the device bytes (16 B a 4 × 4 block, or 8 B a texel, summed over `mips` levels), equal to the size of `out` |
| A Radiance file with `FORMAT=32-bit_rle_xyze` | refused, the refusal naming `32-bit_rle_xyze` |
| A DWAA chunk whose AC count is past what its channels hold | refused, the refusal naming the chunk (`/chunk/i`), the worker's peak resident memory (`/usr/bin/time -l`) under 64 MiB |

The environment, through `tool/env.rs` (a binary built against `deep-scene3d-render` and `deep-canvas-scene3d`):

| Surface | Use |
| --- | --- |
| `deep_scene3d_render::env::hdr(&[u8]) -> Option<Equirect>` | as at the base, but reading every format the probe reads (one decoder for every environment); `env sh9 <file>` prints `env::sh9` of it |
| `deep_scene3d_render::env::cube(&[&[u8]; 6]) -> Result<Equirect, String>` | new: faces in the order +x, −x, +y, −y, +z, −z (directions as `Equirect::dir`, +y up); the `Err` names the odd face as `+x`, `-x`, `+y`, `-y`, `+z` or `-z` |
| `deep_canvas_scene3d::hdr::decode(&[u8]) -> Option<([u32; 2], Vec<[f32; 3]>)>` and `hdr::sun(size, &rgb, threshold, rotation)` | the pair `sun_from` runs (`scene/air.rs`), as at the base, the decode reading every format; `env sun <file> 10` prints `toward` and `luminance(sum)` |
| `env::sh9` | as at the base: Ramamoorthi–Hanrahan basis in the order Y00, y, z, x, xy, yz, 3z²−1, xz, x²−y², each times Â_l ÷ π; the tests' CPU projections (`helpers.ts` `shProjectEquirect`, `ac6-cube.test.ts` `cpuCubeProjection`) use the same |

The export, through `deep-show run` (`cargo build --locked --bin deep-show --no-default-features --features full`):
the scenario of `tests/acceptance/501` (`scenario`, `present`, `DOC`), the call
`{call: "export", doc, out: "<dir>/still.exr", range: {still: {t: "0s"}}, size: [256, 256], video: {codec: "exr"}, readback: true}`
answering `outcome: "exported"`, writing exactly `out`, and `readback.layers: {color, depth, normal, id}`, each the
SHA-256 of a file in the evidence store (`<evidence>/<sha[0..2]>/<sha[2..]>`) holding the frame's GPU readback:
`color` f32 RGBA as `read_pre_tone`, `depth` f32 as `read_depth`, `normal` f32 x, y, z as `read_normal`, `id` u32 as
`read_ids`. The EXR holds one part, ZIP or PIZ, with layers `color.{R,G,B,A}` (half), `depth.<one channel>` (32-bit
float), `normal.{X,Y,Z}` (half) and `id.<one channel>` (32-bit unsigned).

Planted wrong programs, each a `Planted` name for the worker's `--planted` and the same name in `DEEP_CODECS_PLANT`
for an in-process decode (`env::hdr`, `hdr::decode`), as `maps.rs` reads it at the base:

| Name | Wrong program |
| --- | --- |
| `hdr_reads_srgb_curve` | the Radiance decoder puts linear values through the sRGB curve |
| `gainmap_ignores_gamma` | the gain-map decoder ignores the metadata's gamma |
| `hdr_stores_8_bytes` | decoded HDR images stored at 8 B a texel |
| `hdr_clamps_to_one` | the HDR loader clamps every value to 1 |
| `dwaa_sizes_from_count` | the DWAA decoder sizes its buffer from the chunk header's count |
| `exr_writes_tone_mapped` (deep-show `--planted`) | the EXR writer writes the tone-mapped color |
| `exr_depth_half` (deep-show `--planted`) | the EXR writer writes depth as half floats |

## Criteria

IDs are the first 8 hex digits of the SHA-256 of each criterion's text, trimmed with white space collapsed
(`scripts/proof-change.mjs`); each test title starts with `AC<n> #1635.<id>`.

| AC | ID | File | Tests | Planted twin |
| --- | --- | --- | --- | --- |
| 1 | `#1635.bcaddb95` | `ac1-radiance.test.ts` | 64 × 32 run-length file: 0.001, 0.18, 1, 1,000 within 1/256; flat twin the same bytes; a header past 4 KiB parses; XYZE refused naming `32-bit_rle_xyze` | `hdr_reads_srgb_curve` fails naming `bands-rle.hdr` |
| 2 | `#1635.10372f8b` | `ac2-openexr.test.ts` | NONE, RLE, ZIPS, ZIP, PIZ bit for bit against the written halves; B44 and DWAA bit for bit against OpenEXR 3.4.4's decode; tiled equal to scanline; a three-part file's first part, `dropped` naming `extra1` and `extra2` | none named; the reference decoder's output is the check |
| 3 | `#1635.7d5ae295` | `ac3-gain-map.test.ts` | base 0.5 under 3 stops at full headroom decodes to 4.0 within 1%; stripped metadata: admitted, max luminance ≤ 1, a warning naming the gain map | `gainmap_ignores_gamma` fails naming `gainmap.jpg` |
| 4 | `#1635.52962b27` | `ac4-ktx2.test.ts` | `sky.ktx2` within the encoder's stated error (plus one half-float step) of `sky.exr`; transcoded to BC6H and RGBA16F, counted at 1 B and 8 B a texel (reference Mac) | none named |
| 5 | `#1635.398c2472` | `ac5-rgb9e5.test.ts` | RGB9E5 within 2⁻⁹ of each texel's largest channel; 4,096 × 2,048 admitted at 33,554,432 B, 4,608 × 2,304 at 42,467,328 B | `hdr_stores_8_bytes` refused `over_cap`, failing naming `env-4608x2304.hdr` |
| 6 | `#1635.520e74e4` | `ac6-cube.test.ts` | the colored cube's nine coefficients within 1% of a CPU projection (512² texels a face, exact texel solid angles); its 1,024 × 512 equirectangular twin within 1% of the cube's; a 32 px `+y` face refused naming `+y` | none named |
| 7 | `#1635.624abe21` | `ac7-sun-sky.test.ts` | each of `sky.hdr`, `sky.exr`, `sky.jpg`, `sky.ktx2`: L00 within 1% of a CPU integral of the worker's decode, `sun_from` within 0.5° of the disc; a 0.53° disc of 50,000 at elevation 30° on a sky of 1 (4,096 × 2,048): illuminance within 1% of 50,000 × its solid angle, direction within 0.1° | `hdr_clamps_to_one` fails naming `sky.hdr` |
| 8 | `#1635.a3190958` | `ac8-fuzz.test.ts` | every fixture admitted unmutated, then 10,000 seeded cases each (seed 1,635,000 + the fixture's index; half truncations, half 1–8 bit flips) through one worker, each admitted or refused with a code, the worker answering and exiting 0 after; a 65,536 × 65,536 Radiance header refused `over_cap` at `max_decoded_bytes`, peak memory under 64 MiB | none named |
| 9 | `#1635.b61db971` | `ac9-exr-export.test.ts` | an `exr` still of a scene with a sphere of emission 16 (418's `dot`, larger, with a box behind it), read by OpenEXR 3.4.4: color within 2⁻¹¹ of the readback and 16 at the patch, depth 32-bit float bit for bit, normal within half rounding, ID equal (reference Mac) | `exr_writes_tone_mapped` fails naming layer `color`; `exr_depth_half` fails naming layer `depth` |
| 10 | `#1635.dcea06e4` | `ac10-dwaa-bounds.test.ts` | `dwaa-crafted.exr` refused naming the chunk, the worker exiting 0 with peak memory under 64 MiB | `dwaa_sizes_from_count` fails naming `dwaa-crafted.exr` |

Deviations to know:

- AC8 names "the decode worker and the app still running". The test holds the worker process to every case and to a
  last answer after them; the host is the test's own process, not the app. The app's side of a worker crash is
  outside what this suite drives.
- AC10's file is 1,454 bytes, about 1.4 KiB: the smallest DWAA file the pinned writer compresses (a smaller one is
  stored raw, with no DWA header to craft).
- AC4's stated error is the fixture encoder's own: the largest relative error of its BC6H blocks against the source
  halves, 0.217, met at the disc's edge where one block spans 1 and 1,000. The test holds every texel to it plus one
  half-float step.
- AC6's "within 1%" is read per coefficient as 1% of the larger of that coefficient and the channel's L00, since a
  coefficient that is zero by symmetry has no relative error.

## Fixtures and how they were made

`fixtures/` was made at the base by `tool/fixtures.py` (`python -I tool/fixtures.py fixtures`) in a Python 3.12 made
by `uv` with `OpenEXR==3.4.4` (the OpenEXR C++ library's own binding), `numpy==2.2.6` and `pillow==11.3.0`:

- `bands-<none|rle|zips|zip|piz|b44|dwaa>.exr`, `bands-tiled.exr` (ZIP, 16 × 16 tiles), `bands-multipart.exr` (parts
  `beauty`, `extra1` ×2, `extra2` ×3): the 64 × 32 image of four 16-column bands at 0.001, 0.18, 1 and 1,000 as half RGB.
- `gainmap.jpg`: a 16 × 16 base of sRGB 188 (linear 0.5029), quality 100, and a 16 × 16 gray map of 143, joined by an
  MPF APP2, each image carrying an ISO 21496-1 APP2 (`urn:iso:std:iso:ts:21496:-1`), the map's holding base headroom
  0, alternate headroom 4, gain-map min 0, max 4 stops, gamma 2, offsets 0; so the pixel is
  0.5029 × 2^(4 × (143/255)^(1/2)) = 4.010 at full headroom, and 2.381 with gamma ignored.
  `gainmap-stripped.jpg` is the same file without the two ISO 21496-1 segments.
- `sky.json`: the test sky, 512 × 256, radiance 1 with a disc of radius 2.5° and radiance 1,000 at azimuth 40°,
  elevation 35° (directions as `Equirect::dir`), each pixel's disc share from 4 × 4 subsamples; `sky.hdr` (run-length
  Radiance), `sky.exr` (half, ZIP), `sky.jpg` (gain map: base 188 everywhere, the map log2-encoded between the sky's
  and the disc's stops, gamma 1), `sky.ktx2` (KTX2, `VK_FORMAT_BC6H_UFLOAT_BLOCK`, one level, BC6H mode 11 blocks
  encoded from `sky.exr`'s halves by `bc6h_mode11`); `sky.ktx2.json` states that encoder's error.
- `dwaa-crafted.exr` / `.json`: a 32 × 16 smooth half RGB image written DWAA, its one chunk's AC count field (the
  ninth 64-bit field of the DWA header) rewritten from 388 to 2⁴⁰, past the 1,536 values its channels hold.

Made at test time by `helpers.ts` `radiance` (run-length or flat, deterministic: the same bytes every run): the
AC1 Radiance files, the AC5 4,096 × 2,048 and 4,608 × 2,304 files, the AC6 faces and equirectangular twin, the AC7
key-sun sky and the AC8 65,536² header.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH node node_modules/vitest/vitest.mjs run --root tests/acceptance/1635 --testTimeout=7200000
```

Each file builds the Rust tool it needs once, through `scripts/throttle.mjs build`, in its own workspace and target
folder under `target/acceptance/1635/` (`worker`, `env`, and `show-target` for deep-show). The reference reader's
Python is made by `uv` in `target/acceptance/1635/py` on first use (`uv venv --python 3.12`, then the pins above);
without `uv` or the network the file is `BLOCKED`. `ac4`'s transcode test and `ac9` run only on a reference Mac
(Mac15,7, Mac15,12, Mac17,10, Mac18,1) and are `INCONCLUSIVE` elsewhere.

`BASE-FAILURE.txt` records the run at the base.
