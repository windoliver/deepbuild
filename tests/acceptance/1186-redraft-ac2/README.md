# Blind redraft of #1186's AC2: no camera pixel leaves the backend

Written blind on December 11, 2026, for criterion 2 (`#1186.28f81ca0`) of #1186, by a job that saw the issue's body,
the design, the base commit `974eb6fc0` and the first draft `tests/acceptance/1186/` (cherry-picked onto it, tests
only), and nothing that implements #1186: no other branch, commit, pull request, worktree, issue comment or session,
and no other redraft folder. It replaces `../1186/ac02-no-pixel.test.ts`, both of its tests. The implementing agent
doesn't edit this folder (AGENTS.md, Proof).

## The disputes, each a fact of the base

- **ffmpeg 9.0.2 has no `-vsync`.** It answers `Unrecognized option 'vsync'`; its option is `-fps_mode`. The first
  draft's `framesOf` passes `-vsync vfr`, so its scan's own control (the clip's first frame and its mirror image's)
  throws on every program, and inside its `patternInFile` the same call throws and is swallowed, so the scan never read
  a movie's frames.
- **The export refuses a flat film.** `crates/deep-show/src/export/guards.rs`'s `frame_guards` refuses a film whose
  frames are black or flat (one luma window of 3 code values holds 98% of their pixels) with
  `{"outcome":"failed","code":"export.frames","issues":[{"check":"film.blank",…}]}`, unless the document's own
  `checks` holds `{"kind": "film.blank", "except": [[from, to], …]}` over them. The first draft's fixture is a flat
  grey page; its wrist mark is drawn off the page in an export, since a viewer control's value is session state and
  never reaches one. So its export is refused on every program.
- **A decoded frame can blend the block's cell edges.** A raw frame decoded from the clip with its chroma
  interpolated (`ffmpeg -sws_flags bicubic+full_chroma_int+accurate_rnd … -f rawvideo -pix_fmt bgra` or `rgb24`) reads,
  along the block's top row, 16 pixels of mark 0, 16 of mark 1, 15 of mark 2, 2 matching no mark, then 15 of mark 3.
  The first draft's `patternInRaw` starts over at any pixel that matches no mark, so it returns null for such a frame:
  a backend whose decoder interpolates chroma and writes a raw frame to the temporary folder would go unseen. (Raised
  by the coordinator after the first commit of this folder, from ffmpeg's default decode. On this Mac's ffmpeg 9.0.2
  the default decode gives clean 16-pixel cells, which the first draft's scan does find; the chroma-interpolated
  decode gives the blend.)

## What was read

- Issue #1186's body and #3267's body; `AGENTS.md`.
- The design: technical design, Privacy; canvas primitives, Input track and Control: device bridges.
- At the base, for call shapes only: `crates/deep-show/src/export/guards.rs` (`frame_guards`),
  `crates/deep-canvas-media/src/export_checks.rs` (`blank_runs`: a frame whose time lies in a declared span is never
  blank), `crates/deep-show/src/export.rs` (`at`, `parse`: spans in flicks or time literals),
  `crates/deep-show/src/export/run.rs` (an export's replies: `exported` with a receipt, else `failed`, `refused`,
  `stopped` or `blocked`), `crates/deep-canvas/src/document/mod.rs` (`checks` is a top-level document key);
  `tests/acceptance/157/blank.test.ts` and `helpers.ts` (the same declaration over a film's whole span),
  `tests/acceptance/207/ac05-viewer.test.ts` (a `png_seq` export into a folder the export makes); the clip
  `tests/fixtures/hands@1/open-fist-pinch.mov` (MJPEG, 1280 × 720, 30 fps, 600 frames) and its statement (`drawn`).
- The first draft: its README, `helpers.ts`, `fixtures.ts` and `ac02-no-pixel.test.ts`.
- `ffmpeg -version` on this Mac: 9.0.2. A probe outside the checkout decoded the clip's first frame, its mirror
  image's and an MPEG-4 movie of its first second with `-fps_mode vfr -pix_fmt rgb24`, and found the block in each
  (at (0, 0), mirrored at (1222, 0), and at (0, 0)). A second probe read the clip's first frame as raw BGRA and RGB24:
  decoded by default its cells are clean 16-pixel runs; decoded with `-sws_flags
  bicubic+full_chroma_int+accurate_rnd` they hold 1 or 2 blended pixels at each edge, where a plain-JS copy of the
  first draft's raw scan finds nothing and a copy of this folder's finds the row; neither finds anything in 3 MB of
  random bytes.

## What changed from the first draft, and why

- **Its own frame extraction.** `framesDecoded` runs `ffmpeg -i <file> -vf select=not(mod(n\,<every>)) -fps_mode vfr
  -pix_fmt rgb24` into PNGs the first draft's `decodePng` reads (8-bit RGB). It decodes the clip's and its mirror
  image's first frames, every JPEG found inside a file, a movie's frames (every 30th), and any PNG `decodePng` can't
  read. The scan (`scanFor`, `patternInFile`) is written here because the first draft's calls `framesOf` inside it; it
  keeps that scan's image rule unchanged: a file holds the pattern when, as a PNG, a JPEG inside it, or a movie's
  frames, the 4 × 4 grid of the block's four colours (or its mirror) shows at a cell size from 2 to 64 px
  (`patternIn`, the PNG decoder and `mirrorClip` imported from `../1186/helpers.ts`).
- **Its own raw-pixel scan.** `rowOfTheBlockIn` reads a file's bytes as 24- or 32-bit RGB or BGR pixels at every byte
  offset and finds a row of the block: a run of at least 12 pixels of each of the four marks in order, 0, 1, 2, 3
  (each within 60 of its colour on each channel, the first draft's tolerance), with at most 3 pixels between one run
  and the next. It replaces the first draft's `patternInRaw`, which allowed no pixel between runs.
- **A file the scan can't read is not clean.** A movie or a PNG ffmpeg can't decode is a failure that names the file
  ("the scan can't decode …"); the first draft took it as holding nothing. A byte run that only looks like a JPEG and
  doesn't decode is still skipped, as before.
- **The scan's control reaches movie frames and raw frames.** Besides the clip's first frame, its mirror image's and
  the clip's own file, the scan must find the block in the decoded frames of an MPEG-4 movie of the clip's first
  second, which holds no JPEG, and a row of it in the clip's first frame decoded with its chroma interpolated as raw
  BGRA (as 32-bit BGR at its byte offset) and as raw RGB24 (as 24-bit RGB). The two raw frames hold blended pixels at
  the cells' edges, so the first draft's raw scan fails these controls. Each path is shown working before it is
  trusted to find nothing.
- **The export is a film the guard takes.** The round presents the first draft's fixture with one addition,
  `checks: [{kind: "film.blank", except: [[0, 49392000000]]}]`: the whole 70 s span, in flicks, is a flat page by
  design. Nothing the scan reads changes: the frames are the same, and the guard only stops refusing them. The export
  (`png_seq` at 1 frame a second, at 62 s) must answer `outcome: "exported"` and its folder must hold PNG frames; the
  first draft took any reply with no `code`, which a stopped export also gives, and its scan could then read an empty
  folder. The folder is left for the export to make, as #207's suite does.
- **The calls go in time order.** The first draft added the recording call (at 10 s, to 20 s) after the screenshots at
  12, 20, 40 and 61 s; its `Script` gives each call a time at least one flick after the one before, so the recording
  ran at 61 s with `to` 20 s, which no right program answers with pictures. Here: screenshots at 5 and 8 s, the
  recording from 10 s to 20 s at 2 a second, screenshots at 20.5, 40 and 61 s, the export at 62 s. The camera's
  press is at 1 s, so the clip plays from 1 s to 21 s: three of the five screenshots and the whole recording fall while
  it plays, two after.
- **Everything else is the first draft's.** The scenario (the camera `camera.clip` on the clip, `state` as the
  record's folder, `TMPDIR` a temporary folder of its own), the four places scanned (the record, the evidence store,
  the run's export, the temporary folder), the blank-box reading of each screenshot and recording frame (the corner
  (320, 150, 160, 90) of the page: its commonest colour covers at least 0.6 of it, and under 0.01 of it is the clip's
  skin), the two plants and what each must give: a failure line that starts `<the evidence store | the temporary
  folder>: the file `, which only a found pattern gives.

## The surface under test

The first draft's (`../1186/README.md`, The surface under test): the cargo feature `camera-clip`, the scenario's
`devices` entry with `backend: "camera.clip"`, the press with `aim: {camera: <control>}`, the viewer control's
`preview`, `view` and `view` with `record: {to, fps}`, the scenario's `state` folder, and the start plants
`input_hands_frames_to_evidence` and `input_hands_frame_to_tmp` reached by `deep-show run --planted <name>`. New
here: only the document's `checks` entry, a field the base already reads.

## Run

```sh
CARGO_TARGET_DIR=target CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  PATH=/opt/homebrew/opt/rustup/bin:$HOME/.cargo/bin:$PATH \
  node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1186-redraft-ac2 --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1186-redraft-ac2/tsconfig.json
```

macOS with the Vision framework, `ffmpeg` on `PATH` (without it a test throws `BLOCKED:`), Node 24, cargo. The file
builds `deep-show` once with `cargo build --locked -p deep-show --bin deep-show --features camera-clip` and #544's
assembler, as the first draft's helpers do, into the checkout's `target/`. Evidence stores, state folders, the
temporary folder `deep-show` gets as `TMPDIR`, the mirror image, the MPEG-4 movie, the raw frames and decoded frames
are temporary
folders named `deep-1186-*`, removed after each test; messages print the checkout as `<checkout>`, the temporary
folder as `<tmp>` and the home folder as `~`. It runs alone (`lane.json`): it shares cargo's builds of `deep-show`,
the hand-pose detector over the clip and ffmpeg. **Body motion:** every frame comes from the clip, whose statement says
`drawn`; nobody is recorded, and no real camera is read.

## Criterion to tests

| ID | File (tests) | What it holds |
|---|---|---|
| AC2 `#1186.28f81ca0` | `ac02-no-pixel.test.ts` (2) | (1) The scan finds the block in the clip's first frame, mirrored in its mirror image's, in the clip's file, in a movie's decoded frames, and a row of it in raw BGRA and RGB24 frames with blended cell edges; after the 62 s round the export is taken with frames in its folder, the scan finds the pattern in no file of the record, the evidence store, the export or the temporary folder and can read each, every screenshot holds a picture, and every screenshot's and recording frame's preview is the blank box. (2) Each leaking plant: a hit naming a file in the evidence store, or in the temporary folder |

## The base run

`BASE-FAILURE.txt`: the one run of this folder at the base, through the throttle, with its outcome.
