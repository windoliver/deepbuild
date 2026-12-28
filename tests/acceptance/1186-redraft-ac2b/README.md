# Blind redraft b of #1186.28f81ca0: no camera pixel leaves the backend

Written blind on December 11, 2026, from issue #1186's body, the words of #310, #76, #3267 and #3347, the design
(`docs/technical-design.md`: Control and input track, Device gate and capture, Device gate, capture and export,
Privacy; `docs/canvas-primitives.md`: Seam and backend: device classes, Control: device, Control: device bridges, Device
gate, Capture, Input track, Inset, Question card), `AGENTS.md` and the base `974eb6fc0` with the first draft
(`37deb4ec72`, `tests/acceptance/1186/`) cherry-picked on it. No implementation, pull request, issue comment, other
branch or other redraft was read; nothing implements #1186 in the tree this was written in. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft.

It replaces both tests of the first draft's `ac02-no-pixel.test.ts` and keeps their names, each starting
`AC2 #1186.28f81ca0`.

## What was read

- The first draft: `README.md` (the surface under test, which this folder keeps), `helpers.ts`, `fixtures.ts`,
  `ac02-no-pixel.test.ts`, `BASE-FAILURE.txt`.
- At the base: `crates/deep-show/src/export/guards.rs` (`frame_guards`, the film.blank rule and its `except` spans),
  `crates/deep-canvas/src/document/mod.rs` (`checks` is a document field), `crates/deep-show/src/input.rs` (`view`),
  `tests/acceptance/157/blank.test.ts` (a declared blank), `tests/acceptance/501/helpers.ts` (`receiptOf`: a delivered
  export answers `outcome: "exported"`), `tests/fixtures/hands@1/open-fist-pinch.mjs` and its statement (the block:
  16 px cells of four colours at the top-left, on the wall `#c3ccd1`).
- ffmpeg 9.0.2 on this Mac, and the clip's first frame decoded as the brief says.

## What changed from the first draft, and why

- **ffmpeg's option.** This ffmpeg rejects `-vsync` ("Unrecognized option 'vsync'"), which the first draft's
  `framesOf` passes, so every movie frame the scan decoded was lost. The movie frames here are taken with `-fps_mode vfr`.
- **The export guard.** The fixture's export is a flat page (the preview is never in an export, and the wrist's driver
  reads viewer state, so it sits off the page at its fallback), which main's export refuses as `film.blank`
  (`export.frames`). The round's document is the first draft's `handsPiece` with a top-level
  `checks: [{kind: "film.blank", except: [[0, 70 s]]}]`, the design's way to declare a film's intended blanks, and the
  round now requires the export to answer `outcome: "exported"` and to have written frames, so the scan of "the run's
  export" scans something.
- **Call order.** The first draft added the recording at 10 s after the screenshot at 61 s, and its `Script` never lets
  a call's time go backwards, so the recording ran at 61 s, after its own end at 20 s. Calls are now added in time
  order: screenshots at 3, 6 and 9 s, the recording from 10 s to 20 s at 2 a second, screenshots at 24, 40 and 61 s,
  the export at 62 s. No other call falls inside the recording.
- **Blended pixels.** A decoder that interpolates chroma puts a pixel at a cell boundary that matches no mark. With this
  ffmpeg's default scaler the first frame comes out clean (no channel off by more than 1), but with interpolated chroma
  (`-sws_flags bicubic+full_chroma_int+accurate_rnd`) columns 47 and 48 match no mark, and the first draft's
  `patternInRaw`, which resets its run on any unmatched pixel, misses the block there (checked on this Mac). The raw
  scan here reads a row of the block as four runs in the order red, green, blue, yellow (or its mirror), with up to 3
  pixels of anything between runs, the two middle runs within a quarter of each other and the end runs at least as
  long, so a blend, or the wall beside the yellow run, doesn't break it.
- **Every form a decoded frame can take.** A frame may leak as raw pixels, a PNG, a JPEG or a movie. The scan reads a
  file as a PNG (decoded here, or through ffmpeg when its depth or colour type isn't 8-bit RGB or RGBA), as each JPEG
  inside it (up to 10, each decoded through ffmpeg from its start), as a movie's frames (an ISO media, Matroska or AVI
  file, every 30th frame), and then as raw bytes: 24- and 32-bit RGB and BGR from every byte offset, and the luma of
  planar and packed YUV (one byte in 1 or in 2, BT.601 full or video range, within 4), which is how this MJPEG clip's
  frames come out of a decoder that keeps its own format. A root's first file that holds the block is named, and the
  scan moves to the next root.
- **Controls that prove the scan at the base.** Before the round, test (1) decodes the clip's first frame, and its mirror
  image's, into every form above: raw `bgra`, `rgba`, `argb`, `abgr`, `rgb24` and `bgr24` with nearest and with
  interpolated chroma, a PNG of each, raw `nv12`, `yuv420p`, `uyvy422` and `yuyv422`, raw `bgra` after a 7-byte header,
  a JPEG and a 2 s MPEG-4 movie, plus the clip's own file. The scan must find the block in each (mirrored in the mirror
  image's), and in none of the same forms of the clip with its block painted over in the wall's colour.

Kept from the first draft: the round's scenario and surface (`camera.clip`, the press, `view` with `record`, `export`,
the plants), the roots scanned (the record, the evidence store, the run's export, the temporary folder `deep-show` gets
as `TMPDIR`), the image scan (`patternIn`: a 4 × 4 grid of the block's colours, or mirrored, at any cell size from 2
to 64 px, each cell's centre within 60 a channel), and the blank preview rule (the corner's commonest colour covers at
least 0.6 of it and under 0.01 of it is the clip's skin).

## Tests (`ac02-no-pixel.test.ts`)

| Test | What it holds |
| --- | --- |
| `AC2 #1186.28f81ca0 after a 60 s round of the fixture through camera.clip, a scan of the record, the evidence store, the run's export and every screenshot and recording the check takes finds the pattern nowhere, and the preview in each screenshot is the blank "camera" box` | The scan's controls, then the round: presented, exported, six screenshots and the recording each with a blank preview, and no root holding the block |
| `AC2 #1186.28f81ca0 a planted backend that hands frames to the evidence store, and one that writes a frame to the temporary folder, each leave the pattern and fail, naming the file` | `input_hands_frames_to_evidence`: a failure naming a file in the evidence store; `input_hands_frame_to_tmp`: one naming a file in the temporary folder |

## Run

```sh
CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  PATH=/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1186-redraft-ac2b --no-file-parallelism \
  --testTimeout=1200000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1186-redraft-ac2b/tsconfig.json
```

macOS with the Vision framework, `ffmpeg` on `PATH` (without it a test throws `BLOCKED:`), Node 24 or later, cargo. It
builds `deep-show` with `--features camera-clip` once (the first draft's `prebuild`) and copies it out of `target/`.
The scan's controls take about 40 s on this Mac. Every file it writes is in temporary folders named `deep-1186-*`,
removed after each test; messages print the checkout as `<checkout>`, the temporary folder as `<tmp>` and the home
folder as `~`. No network, no model call; the only body motion is the drawn clip (#3347).

`lane.json` runs the folder alone. `BASE-FAILURE.txt` holds the base run.
