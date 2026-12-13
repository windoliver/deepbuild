# Acceptance tests for #3967: 10-bit PQ and HLG video out and in

Written first, by a job that saw only issue #3967 (its body as read on Dec 9, 2026), the design sections it links
(`node scripts/design-section.mjs --issue 3967`: GPU surface: HDR output, Export, Cut or deferred), its oracle page
(`doneright/oracles/issues/3967.md`: upstream sequencer render and container-box tests, none ported), AGENTS.md and
the repository at base commit `f982cff48a` ("Merge pull request #5180"). No implementation was read. The implementer
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- At the base: `tests/acceptance/1635` (the `exr` export of a 3D scene through `deep-show run`, its readback, the
  decode worker's `rgba32f`), `tests/acceptance/3465` (10-bit HEVC fixtures made by ffmpeg/libx265 at test time,
  `media_decode`, BLOCKED reasons, `DEEP_BIN_DIR` / `DEEP_BASE_BIN_DIR`), `tests/acceptance/501` (the `export` call,
  its scenario, `present`, the receipt, `outcome`), `tests/acceptance/418` (the emissive dot scene this ramp is built
  like), `crates/deep-show/src/export/fidelity.rs` (`color_probe`, `tags_issues`, `read_delivery`),
  `crates/deep-show/src/export/exr.rs` (`not_3d`), `crates/deep-show/src/export.rs` (`parse`: `video.color` is not read
  at the base), `crates/deep-codecs/src/lib.rs` (`decode`: a video decodes to I420, or BGRA with `format: "bgra"`),
  `crates/deep-codecs/src/color.rs`, `crates/deep-show/src/media.rs` (`worker_planted`), `crates/deep-show/src/start_args.rs`
  (an unknown `--planted` name) and `scripts/proof-change.mjs` (`criterionId`).
- Helpers are reused by import, unchanged: #499's ffmpeg finder and runner and `blocked`, #3467's `useBinary` and
  `useTemp`, #501's `scenario`, `present` and `DOC`.

## The surface under test

- **The export** is `deep-show run`'s `{"call": "export", "doc", "out", "frame_rate": [30, 1], "range": [0, 141120000],
  "video": {"codec": "hevc", "color", "bit_depth"}}` (six frames, the range in flicks) after `deep show` of the ramp
  document (#501's scenario). A
  delivery answers `outcome: "exported"` with `receipt.frame_hashes` and writes one MP4 at `out`. A tag mismatch answers
  `{outcome: "failed", code: "export.color_tag_mismatch", expected: {primaries, transfer, matrix}, actual: {…}}` with
  ISO/IEC 23091-2 numbers and leaves nothing at `out`.
- **The decode** is `deep-show run`'s `{"call": "media_decode", "path", "out", "format": "rgba32f", "frames": [0]}`:
  its `decoded.streams[]` video stream has `size: [w, h]` and `frames[0].file`, a file under `out` of little-endian f32
  RGBA, rows top-down, scene-linear in linear BT.709 primaries with 1.0 = 203 cd/m².
- **The independent reader** is ffprobe and ffmpeg (found as #499's suite finds them): ffprobe's `color_primaries`,
  `color_transfer`, `color_space` and `color_range` read the MP4's `colr nclx` box (where the box and the bitstream's
  VUI differ, ffprobe 9 reports the box), its stream `side_data_list` reads the `mdcv` and `clli` boxes, and ffmpeg
  decodes frame 0 to `yuv420p10le` (no conversion for a Main 10 stream) for the code values.
- **Planted programs** are `deep-show run --planted <name>`, as at the base. An unknown name answers
  `{"ok": false, "code": "bad_input"}`, and the test fails there, naming the planted program.

| `--planted` | Where | Criterion | The wrong program |
| --- | --- | --- | --- |
| `hdr_tags_bt709` | the encode job | 1 (through 4) | writes nclx 1-1-1 onto a PQ stream whose samples stay PQ |
| `hdr_video_clamps` | the decode worker | 2 (through 4) | clamps scene-linear values at 1.0 |

## Fixtures

Made at test time, never committed (`helpers.ts`).

- **The ramp** (`rampScene`): a 512 × 256 3D document, an orthographic camera 8 m wide (64 px a metre), a sky with no
  ambient light, and 32 boxes 0.75 m square (48 px) in an 8 × 4 grid of 64 px cells, patch k (row-major from the top
  left) of a black material with emission 1 and `emission_strength` (1,000 × k ÷ 31) ÷ 203, so its scene-linear value
  is k ÷ 31 of 1,000 cd/m² at 203 cd/m² to 1.0: from 0 to 1,000 cd/m². Behind them a black box fills the frame
  (without it the frame's empty pixels read 1.0, the paper, in the base's `exr` export). Six frames at 30 fps. Its
  scene-linear values were read once at the base through the `exr` export's readback: every patch interior within
  0.003 of its value, the frame's mean of each pixel's largest component 281.16 cd/m².
- **The input videos** (`hdrVideo`): 128 × 64, six frames at 30 fps, 10-bit 4:2:0 written sample by sample in the test:
  the left half at 203 cd/m² and the right half at 1,000 cd/m², gray (Cb = Cr = 512), Y′ = round(64 + 876·E′) with E′
  by ST 2084 (573 and 723) or by BT.2100 HLG for a 1,000 cd/m² display (721 and 940). ffmpeg encodes them losslessly
  with libx265, tagged BT.2020 / PQ or HLG / BT.2020 non-constant luminance / limited range in the VUI and the `colr`
  box. Each is checked with ffprobe (HEVC, `yuv420p10le`, the four tags) and ffmpeg's decode of frame 0 must equal the
  samples given; any miss is `BLOCKED:`.

## Criteria to tests

IDs are the first 8 hex digits of the SHA-256 of each criterion's text, trimmed with white space collapsed
(`scripts/proof-change.mjs`); each test title starts with `AC<n> #3967.<id>`.

| AC | ID | File | Asserts | Fails on |
| --- | --- | --- | --- | --- |
| 1 | `#3967.438c8d71` | `ac1-hdr-export.test.ts` | the ramp as `bt2020_pq`: delivered; ffprobe reads HEVC Main 10, `yuv420p10le`, bt2020 / smpte2084 / bt2020nc / tv (9-16-9); `mdcv` BT.2020 primaries, D65, 1,000 and 0.001 cd/m²; `clli` MaxCLL 1,000 (±1) and MaxFALL 281.25 (±2); each of the 32 patches' Y′, Cb, Cr (mean of its middle 16 × 16 luma, 8 × 8 chroma) within ±2 of round(64 + 876·PQ(L/10,000)), 512, 512. The same as `bt2020_hlg`: arib-std-b67 (9-18-9), the codes by HLG | the merge base: the export is 8-bit BT.709 (1-1-1) |
| 2 | `#3967.33faacfc` | `ac2-hdr-decode.test.ts` | the PQ and the HLG video each decoded as `rgba32f`: every R, G and B in the 1,000 cd/m² band's interior above 1.0 | the merge base: the file holds 8-bit I420, not f32 RGBA |
| 3 | `#3967.5164c65c` | `ac3-sdr-base.test.ts` | the ramp as `{codec: "hevc", color: "bt709"}` by this build and by the merge base's: equal `receipt.frame_hashes`, equal ffmpeg `framemd5` of every decoded frame, equal ffprobe codec, profile, pixel format, size, color tags and side data | a change to the SDR path; it passes at the base by construction (README: Readings) |
| 4 | `#3967.cf4fe788` | `ac4-planted.test.ts` | `hdr_tags_bt709`: the `bt2020_pq` export answers `failed`, `export.color_tag_mismatch`, `expected` 9-16-9, `actual` 1-1-1, nothing at `out`, so criterion 1's judgment fails. `hdr_video_clamps`: the PQ and HLG videos decode, and criterion 2's judgment fails naming the 1,000 cd/m² band | the merge base: both names answer `bad_input` |

## How to run

From the checkout's root, Node 24, each file alone, under the throttle:

```sh
npm ci
node node_modules/typescript/bin/tsc -p tests/acceptance/3967/tsconfig.json
DEEP_BIN_DIR=<this tree's target/debug> NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3967 --no-file-parallelism --testTimeout=3600000 ac1-hdr-export.test.ts
DEEP_BIN_DIR=<…> NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3967 --no-file-parallelism --testTimeout=3600000 ac2-hdr-decode.test.ts
DEEP_BIN_DIR=<…> DEEP_BASE_BIN_DIR=<the merge base's target/debug> NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3967 --no-file-parallelism --testTimeout=3600000 ac3-sdr-base.test.ts
DEEP_BIN_DIR=<…> NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3967 --no-file-parallelism --testTimeout=3600000 ac4-planted.test.ts
```

`DEEP_BIN_DIR` names the folder holding the `deep-show` under test (`scripts/lease cargo build --locked --bin deep-show
--no-default-features --features full`); unset, #3467's `useBinary` runs `cargo build --locked --bin deep-show` first.
`DEEP_BASE_BIN_DIR` names a folder holding the merge base's own `deep-show`, built from the PR's merge base; unset,
`ac3-sdr-base.test.ts` is `BLOCKED:`. ffmpeg and ffprobe with libx265 are found as #499's suite finds them; without
them a test is `BLOCKED:`. `lane.json` runs the folder alone. `BASE-FAILURE.txt` records the run at the base and
`TWINS-RUN.txt` the planted programs' run.

## Readings where the issue leaves a choice

1. **"Exact container tags"** are read by ffprobe from the MP4's `colr nclx` box with the stream's profile and pixel
   format (Main 10, `yuv420p10le`: the "10-bit HEVC" of the criterion and its "never through an 8-bit intermediate").
   For PQ the Scope's `mdcv` and `clli` are part of them: `mdcv` must hold BT.2020's primaries and D65 to one unit of
   0.00002 and `mastering`'s defaults (no `mastering` is sent), 1,000 and 0.001 cd/m²; `clli` must hold the frames'
   MaxCLL, the brightest patch's 1,000 cd/m², within 1 (whole cd/m², however it rounds), and MaxFALL, the frame's mean
   of each pixel's largest component, 32 patches of 48 × 48 px averaging 500 cd/m² over 512 × 256 px, 281.25, within 2
   (rounding and the patches' edge pixels).
2. **"Decodes back within ±2 10-bit code values across 32 sampled patches"** is the independent reader's decode of
   frame 0 against the codes the issue's mapping gives each patch's luminance: Y′ = round(64 + 876·E′), Cb = Cr = 512
   (the patches are gray, and gray stays gray through BT.709 → BT.2020 and BT.2020's matrix). A patch's reading is the
   mean of its middle 16 × 16 luma samples and 8 × 8 of each chroma plane, away from its edges and the 4:2:0 chroma
   that straddles them; each of Y′, Cb and Cr must be within ±2. HLG's E′ is BT.2100's inverse OOTF for a 1,000 cd/m²
   display, black 0 (for gray, E = (L ÷ 1,000)^(1/1.2)), then the HLG OETF; 203 cd/m² comes to 721.
3. **"Into a scene-linear document"** is the decode a document takes a video through: `media_decode` with
   `format: "rgba32f"`. "Preserves highlights above paper white (> 1.0)" is read on every pixel of the 1,000 cd/m²
   band's interior, all three channels, with no tolerance beyond the issue's `> 1.0`; a 203 cd/m² band beside it is in
   the message for a reader, not asserted.
4. **"Byte-identical frames and tags to the merge base"** runs the same export call through the merge base's own
   binary (`DEEP_BASE_BIN_DIR`), not recorded values: the frames are the receipt's BLAKE3 frame hashes (the frames the
   export drew) and ffmpeg's MD5 of each decoded frame (the frames the file holds); the tags are ffprobe's. The call
   sends `color: "bt709"` to both; the merge base ignores the field, which is its default. HEVC is the codec, since the
   HDR colors take HEVC. At the base, with both folders the same build, this test passes; it guards against a change
   and has no twin.
5. **Criterion 4's "fails criterion 1 with `export.color_tag_mismatch`"** is read on the product: the planted encode
   job's export is refused with that code naming 9-16-9 and 1-1-1, and nothing is left at `out`; criterion 1's own
   judgment then fails on it. "Fails criterion 2" is read the same way: the planted worker decodes (it isn't refused),
   and its values fail criterion 2's judgment naming the highlight band.

## What these tests don't cover

`display_p3` (named in the Fields, in no criterion), `bit_depth` refusals at check, `not_3d` for an HDR export of a 2D
document, a `mastering` other than its defaults, status-color exactness beyond the SDR frames' equality, the design
line in docs/canvas-primitives.md (a diff review), and the live HDR surface.
