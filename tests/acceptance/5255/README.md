# Acceptance tests for #5255: a PQ or HLG sky video drawn in 3D as linear radiance

Written first, by a job that saw only issue #5255 (its body as read on Dec 21, 2026), the design sections it links
(`node scripts/design-section.mjs --issue 5255`: Asset, Sky `sky@1`, Export: HDR video), AGENTS.md and the repository
at base commit `b46c5d447e` ("Merge pull request #6181"). No implementation was read. The implementer doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- At the base: `tests/acceptance/3967` (the HDR `export` through `deep-show run`, ffprobe and ffmpeg as the independent
  reader, `--planted`, `DEEP_BIN_DIR` / `DEEP_BASE_BIN_DIR`, its 10-bit HEVC inputs made by libx265 at test time),
  `tests/acceptance/3465` (`unsupported_transfer` at check), `tests/acceptance/1635` (the `exr` export of a 3D scene and
  its pinned OpenEXR reader), `tests/acceptance/503` (a `sky@1` `background: {video: {asset, frames}}`, a
  `mark.point@1` `from: {video}` and the evidence store), `crates/deep-canvas-scene3d/src/sky.rs` (the video
  background's fields), `crates/deep-canvas-scene3d/src/cloud.rs` (a point set's `from.video` fields),
  `crates/deep-show/src/video.rs` (`transfer_issues`, `item_videos`: at the base only strips and `image@1` frames are
  refused), `crates/deep-show/src/hub.rs` (`deep show` runs the transfer check) and
  `crates/deep-show/tests/patch_video_transfer.rs` (the refusal's shape).
- Helpers are reused by import, unchanged: #499's ffmpeg runner and `blocked`, #3467's `useBinary` and `useTemp`,
  #501's `scenario`, `present`, `putEvidence`, `DOC` and `LICENSE`, #1635's `readExr` and `halves`, #3967's `runShow`,
  `ffprobeVideo`, `tenBitFrame0`, `pqSignal`, `lumaCode` and `SIZE`.

## The surface under test

- **The export** is `deep-show run`'s `{"call": "export", "doc", "out", "frame_rate": [30, 1], "range", "size": [512, 256],
  "video"}` after `deep show` of the sky scene, as #3967's suite calls it: `video` is `{codec: "hevc", color:
  "bt2020_pq", bit_depth: 10}` (six frames), `{codec: "hevc", color: "bt709"}` (six frames) or `{codec: "exr"}` (a
  still at 0.1 s).
- **The check** is `deep show` of a whole document: a refusal answers `outcome: "refused"` with `issues[]` of
  `{code, severity, ids, …}`; a document that checks answers `outcome: "presented"`.
- **The independent readers** are ffprobe and ffmpeg (found as #499's suite finds them) for the MP4s, and #1635's pinned
  OpenEXR 3.4.4 for the EXR.
- **The planted program** is `deep-show run --planted hdr_sky_uploads_srgb8`: the backdrop uploads the PQ sky frame as
  8-bit sRGB. An unknown name answers `{"ok": false, "code": "bad_input"}`, and the test fails there, naming it.

## Fixtures

Made at test time, never committed (`helpers.ts`).

- **The sky scene** (`skyScene`): a 512 × 256 3D document, a perspective camera at the origin looking along −Z (60°),
  and the sky `sky` with no ambient light whose background is the video, `frames: {start: "0s", in: 0, rate: [1, 1]}`.
  Nothing else is in it, so every pixel is the sky's; the centre half of the frame (256 × 128) is judged.
- **The flat HDR videos** (`flatHdrVideo`): 128 × 64, six frames at 30 fps, every luma sample ST 2084's code for
  1,000 cd/m² (723) for PQ, or BT.2100 HLG's for 1,000 cd/m² on a 1,000 cd/m² display (940), chroma 512; libx265
  lossless, tagged BT.2020 / PQ or HLG / BT.2020 NCL / limited in the VUI and the `colr` box, checked by ffprobe and by
  ffmpeg's decode of frame 0 (`BLOCKED:` on a miss).
- **The 8-bit sky video** (`sdrHalvesVideo`): 128 × 64, six frames at 30 fps, libx264 High at qp 4, tagged BT.709,
  frames 0 to 2 bright (Y′ 200) on the left half and dark (Y′ 40) on the right, frames 3 to 5 the other way round.

## Criteria to tests

IDs are the first 8 hex digits of the SHA-256 of each criterion's text, trimmed with white space collapsed
(`scripts/proof-change.mjs`); each test title starts with `AC<n> #5255.<id>`.

| AC | ID | File | Asserts | Fails on |
| --- | --- | --- | --- | --- |
| 1 | `#5255.0f392991` | `ac1-pq-sky.test.ts` | the PQ sky scene as `bt2020_pq`: delivered, ffprobe reads `smpte2084` and `yuv420p10le`, and frame 0's centre luma averages within ±2 of 723; as `exr`: every centre pixel's R, G and B within 1% of 1000 ÷ 203 | the merge base: the sky draws as 8-bit sRGB or not at all |
| 2 | `#5255.506ce4d4` | `ac2-sdr-sky-base.test.ts` | the 8-bit sky scene as `{codec: "hevc", color: "bt709"}` by this build and by the merge base's: equal `receipt.frame_hashes` and equal ffmpeg `framemd5` of every decoded frame | a change to the 8-bit sky; it passes at the base by construction |
| 3 | `#5255.9bc1e4b2` | `ac3-planted.test.ts` | `hdr_sky_uploads_srgb8`: criterion 1's judgment of the `bt2020_pq` export fails, its message naming the sky `sky` | the merge base: the name answers `bad_input` |
| 4 | `#5255.81992b44` | `ac4-refusal.test.ts` | for a PQ and an HLG video: the sky scene is presented with no `unsupported_transfer`; a `mark.point@1` from the video (a showpiece) is refused with an `unsupported_transfer` error naming `points` and the transfer; a film with the video as a strip and as `image@1` frames is refused with one naming each of `strip` and `picture` | the merge base: the point set is not refused |

## How to run

On the Mac (VideoToolbox HEVC, Metal), from the checkout's root, Node 24, each file alone, under the throttle:

```sh
npm ci
node node_modules/typescript/bin/tsc -p tests/acceptance/5255/tsconfig.json
DEEP_BIN_DIR=<this tree's target/debug> NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5255 --no-file-parallelism --testTimeout=3600000 ac1-pq-sky.test.ts
DEEP_BIN_DIR=<…> DEEP_BASE_BIN_DIR=<the merge base's target/debug> NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5255 --no-file-parallelism --testTimeout=3600000 ac2-sdr-sky-base.test.ts
DEEP_BIN_DIR=<…> NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5255 --no-file-parallelism --testTimeout=3600000 ac3-planted.test.ts
DEEP_BIN_DIR=<…> NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5255 --no-file-parallelism --testTimeout=3600000 ac4-refusal.test.ts
```

`DEEP_BIN_DIR` names the folder holding the `deep-show` under test (`scripts/lease cargo build --locked --bin deep-show
--no-default-features --features full`); unset, #3467's `useBinary` runs `cargo build --locked --bin deep-show` first.
`DEEP_BASE_BIN_DIR` names the merge base's own `deep-show`; unset, `ac2-sdr-sky-base.test.ts` is `BLOCKED:`. ffmpeg and
ffprobe with libx264 and libx265, and `uv` for #1635's OpenEXR reader, are needed; without them a test is `BLOCKED:`.
`lane.json` runs the folder alone. `BASE-FAILURE.txt` records the run at the base.

## Readings where the issue leaves a choice

1. **"The sky's pixels"** are the centre half of a frame that holds nothing but the sky. For the PQ export they are the
   mean of frame 0's luma there, within ±2 of 723 (a flat field: one number), with the transfer, primaries and range
   ffprobe reads in the message; "exports as `bt2020_pq`" is the delivery and ffprobe's `smpte2084` on a 10-bit stream
   (#3967 proves the rest of the tags). For the EXR, each centre pixel's R, G and B must be within 1% of 4.926; 723
   decodes to 1,004 cd/m², 0.4% off.
2. **"Draws byte for byte as on the merge base"** runs the same export call through the merge base's own binary: the
   receipt's frame hashes (what the export drew) and ffmpeg's MD5 of each decoded frame (what the file holds). The
   issue's suggested control is recorded, not judged: the test prints the luma means of a left and a right strip of the
   export's frames 0 and 5, here and on the merge base, so a sky that draws no video on both shows as equal sides.
3. **"Fails the first criterion, naming the sky"** is criterion 1's own judgment on the planted export: its failure
   names the sky `sky`. The sky's id names it; the planted name is this job's choice, `hdr_sky_uploads_srgb8`.
4. **"Point sets stay refused"** is read as at the base's strips and frames: refused at check by `deep show` with an
   `unsupported_transfer` error whose `ids` hold the item and whose text holds the transfer. The point set is in a
   showpiece so the class's point budget doesn't refuse it first. "Lifted for a `sky@1` background" is the sky scene
   presented with no `unsupported_transfer` issue. PQ and HLG are both checked.

## What these tests don't cover

The live panel (the issue's control asks for it beside the export), an HLG sky's export values (the criteria give PQ's),
2D documents, and the design line in docs/canvas-primitives.md (a diff review).
