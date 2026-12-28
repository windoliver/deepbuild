# #2430 acceptance tests: flipbooks from a clip of the approved still

Blind acceptance tests for windoliver/deepbuild#2430 ("Flipbooks from a clip: a drawing job takes a video model's clip
of the approved still, keys it on a color the design lacks, and puts every frame back where the still stood"), written
at base `b12478e071` from the issue, its four design sections, the base commit and the coordinator's surface brief
alone. No implementation of #2430 was seen.

## What was read

- The issue's body (`gh issue view 2430`) and `node scripts/design-section.mjs --issue 2430`: Blocks for plug-ins that
  do real work, Generation job, Image `image@1`: video frames, and Check input: pixel kinds.
- `AGENTS.md` (Proof) and the coordinator's surface brief for this job (the `motion` param, the request body, the
  placement, the outputs, `made_by.clip`, the refusal reasons and the planted programs' names).
- For surfaces only, at the base: `tests/acceptance/125/jobs/helpers.ts` (`openWorld`, the loopback provider and
  `provider.script`, `job`, `stored`, `file`, `none`, `failsNaming`, `defaultScript`, `meshArgs`), imported read-only;
  `tests/acceptance/2429/` (a drawing suite on the same job); `tests/acceptance/2427/ac7-taste.test.ts` and its README
  (the taste pattern); `tests/acceptance/2373/pixel/helpers.ts` (`drawingWorld`, which installs asset-tools beside
  meshgen for `pixel.grid`); `tests/acceptance/161/helpers.ts` (`encodePng`, `decodePng`, `encodeApng`);
  `tests/acceptance/501/helpers.ts` and `tests/acceptance/125-redraft-ac17a/` (budgets with `judgeLimit`, INCONCLUSIVE
  never a pass); `packages/jobs/meshgen/` (the drawing kind, `check/drawing.mjs`'s `fringe`, the provider's poll and
  download); `packages/jobs/asset-tools/check/pixel.mjs` (`gridHolds`); `crates/deep-codecs` (`encode`, `export.join`
  and the pipe's framing) to make the clips.

## Criteria to tests

IDs are `#2430.` plus the first 8 hex digits of SHA-256 of each checkbox's text (trimmed, whitespace collapsed,
`- [ ] ` dropped).

| AC | ID | Test (file: title start) | Planted twin |
|---|---|---|---|
| AC1 | `#2430.cb3e99fc` | `ac1-placed.test.ts`: `AC1 #2430.cb3e99fc a recorded jump of the 740 × 640 still, asked at scale 0.8 and offset [64, 40] on a 720 px canvas, comes back as 12 frames of 740 × 640 …` | `clip-crops-to-bounds`: `AC1 … planted clip-crops-to-bounds crops each frame to its own opaque bounds, gives frames of another size whose jump stays on the ground, and fails naming the first frame` |
| AC2 | `#2430.2db4f78b` | `ac2-drifting-ground.test.ts`: `AC2 #2430.2db4f78b a recorded clip whose ground drifts from (255, 0, 255) to (202, 80, 177) over 12 frames keys with no opaque pixel of any frame's ground and passes #125's fringe reading on every frame` | `clip-keys-asked`: `AC2 … planted clip-keys-asked keys every frame on the asked #ff00ff, leaves a fringe and fails, naming the frame and the share` |
| AC3 | `#2430.8a12225b` | `ac3-five-refusals.test.ts`: `AC3 #2430.8a12225b growing to 1.5 times the area is refused clip.area at frame 8, a hand at the border clip.edge at frame 7, …` | `clip-readings-skipped` |
| AC4 | `#2430.5790ab30` | `ac4-pixel.test.ts`: `AC4 #2430.5790ab30 a recorded clip of a 48 × 64 still enlarged 8 times at offset [168, 40] stores 10 frames of 48 × 64, every pixel exact to the still's palette with alpha 0 or 255, passing pixel.grid` | `clip-pixel-unread` |
| AC5 | `#2430.643f6a95` | `ac5-sound.test.ts`: `AC5 #2430.643f6a95 a recorded clip with a sound track stores its video alone, …, and a rerun with the same key calls nothing` | `clip-keeps-sound` |
| AC6 | `#2430.45a194d1` | `ac6-budgets.test.ts`: `AC6 #2430.45a194d1 keying and registering a 145-frame 720 px clip takes under 60 s …`; `AC6 … a drawing with no motion reaches its provider within 150 ms of a mesh job's time on the same hub, as at the merge base` | `clip-key-slow`, `drawing-still-slow` (one test each) |
| AC7 | `#2430.664e4eb9` | `ac7-taste.test.ts`: `AC7 #2430.664e4eb9 the check run takes the still and the flipbook played over a light and a dark ground, and the request picture, from the job's own output, and the recorded call …; with none the run is INCONCLUSIVE, never PASS` | none: a taste call |

`twins.json` maps each ID to its planted programs, chosen by `openWorld({plant})` (the hub's `DEEP_HUB_PLANT`, passed
to the tool).

## The fixtures (`helpers.ts`)

- **The still**: 740 × 640 RGBA, transparent but for a standing figure: a head 100 × 100 at (320, 140) in
  `(226, 188, 150)` with two 10 px eyes in `(44, 46, 58)`, a body 160 × 220 at (290, 240) in `(52, 96, 176)`, and two
  legs 60 × 180 at x 300 and 380 from y 460 to the still's bottom edge in `(44, 46, 58)`. None of its colours leans to
  any key, so the key is `#ff00ff`. Placed at scale 0.8 and offset [64, 40] its opaque area is 42,752 px in
  (296, 152)–(424, 552) of the 720 px canvas.
- **A clip** is a list of 720 × 720 frames drawn from the still's shapes at each frame's pose on a flat ground (magenta
  unless named), sampled at pixel centres, then made into an MP4 by `target/debug/deep-show encode-tool`: one `encode`
  job of I420 frames (BT.709 limited range, 24 frames a second: H.264 here, AV1 off macOS), and for AC5 an
  `export.join` of that file with 0.5 s of a 440 Hz float PCM tone as its sound track. The provider answers a draw
  whose prompt names a clip with that clip as the one file `clip`.
- The pixel still (AC4): 48 × 64 in the six colours `#101418 #e58a4e #2e4f86 #2b2f3a #e8e6df #6b2d2a`, a head, hair,
  two one-pixel eyes, a body and two legs ringed by a one-pixel `#101418` outline, the legs on its bottom row.

## What each test holds

- **AC1**: the jump clip, 12 frames, the figure raised by 0, 0, 12, 30, 42, 48, 42, 30, 12, 0, 0, 0 canvas px. One
  `POST /v1/draw` asks `size: [720, 720]`, `key: "#ff00ff"` and the job's `motion`, and its `image` is a 720 × 720 PNG
  whose pixels other than the flat key lie within 1 px of (296, 152)–(424, 552). The run is done; every frame's and the
  record's `made_by.clip.transform` is `{scale: 0.8, offset: [64, 40]}`; frame.0's and the record's `made_by.clip`
  names the stored `clip` output's hash as `asset` and `#ff00ff` as `key`; `readings.first_frame` is 0.9 or more; the
  flipbook holds 12 frames, each 740 × 640; frame.0's opaque area (alpha 128 or more) overlaps the still's by 0.9 or
  more (intersection over union) and its anchor, the bottom centre of its opaque bounds, is within 1 px of the still's
  (370, 640); and frame.5, the top of the jump, stands 60 px (48 / 0.8) above its own bottom edge, within 1 px. Under
  `clip-crops-to-bounds` the run must fail naming `frame.0` at another size than 740 × 640 and frame.5 standing under
  10 px above its ground.
- **AC2**: 12 frames of the standing figure whose ground goes in even steps from (255, 0, 255) to (202, 80, 177). The
  run is done with 12 frames; no stored frame holds an opaque pixel within 60 (RGB distance) of its own frame's ground;
  and `fringe` from `packages/jobs/meshgen/check/drawing.mjs` (#125's reading) finds nothing on the 12 stored frames
  against the key `made_by.clip.key` names. Under `clip-keys-asked` the run must answer `failed` or `refused`, its
  reason naming a frame and a share as a percentage, as #125's fringe failure reads.
- **AC3** (one hub, five runs): each clip has 12 frames on magenta and the still placed as in AC1. Measured on the
  drawn frames: the figure's area goes 1, …, 1, 1.1, 1.2, 1.5 (frame 8), … times the still's; an arm 16 px tall reaches
  x 150 at frame 6 and x 0 at frame 7; a disk of radius 26 (5% of the body) appears 130 px from the body at frame 6; a
  single ellipse of the still's area, overlapping it by 0.39, is drawn from frame 0; and with `loop: true` the figure
  turns 30°, 60° and 90° about its centre over frames 8 to 10, its last frame overlapping its first by 0.23. Each run
  must answer `refused` with a reason starting `clip.area: frame 8`, `clip.edge: frame 7`, `clip.extra: frame 6`,
  `clip.first_frame: frame 0` and `clip.end: frame 11`, with no outputs and no new 740 × 640 PNG in the evidence store.
  Under `clip-readings-skipped` some clip isn't refused with its code.
- **AC4** (asset-tools installed beside meshgen): 10 frames of the pixel still enlarged 8 times at [168, 40], raised one
  cell over frames 3 to 5, asked with `size: [48, 64]` and `pixel: {cell: 8, palette: [the six colours]}`. The run is
  done; every frame's and the record's `made_by.clip.transform` is `{scale: 8, offset: [168, 40]}`; the flipbook holds
  10 frames of 48 × 64; and asset-tools' `gridHolds` over the stored frames, each as its own frame, with the six colours
  and cell 8 finds nothing (every alpha 0 or 255, every colour the palette's, no upscaled or mixed size). Under
  `clip-pixel-unread` it must fail naming `pixel.soft_alpha`, `pixel.off_palette` or `pixel.grid`.
- **AC5**: 12 frames of the standing figure with the PCM tone. The run is done; its outputs are exactly the 12 frames,
  `clip`, `record` and `request`; no file the run added to the evidence store is a WAVE, FLAC, Ogg, MP3, AIFF or CAF
  file or a movie with a `soun` track; the stored `clip` has a `vide` track and no `soun` track; every frame's and the
  record's `made_by.clip.asset` is its hash; and the same request again logs no provider hit and is done with the same
  clip. Under `clip-keeps-sound` it must fail naming a sound track.
- **AC6** (timed, `judgeLimit` on five runs after a warm-up, INCONCLUSIVE off the reference Macs or with under one idle
  core): a 145-frame clip of the jump repeated, each take its own prompt; a reading is the time from the provider
  finishing the clip's download to `deep_job`'s reply, in seconds, against 60; the run must be done with 145 frames.
  `clip-key-slow` must read FAIL. And a drawing with no `motion` (the still as reference, one frame of 740 × 640, the
  provider delivering the still itself): a reading is the median of three alternated pairs of its time from
  `deep_job`'s request to the provider's `POST /v1/draw`, less a mesh job's time to its `POST /v1/text-to-3d` on the
  same hub, none counted under 0, against 150 ms. `drawing-still-slow` must read FAIL.
- **AC7**: from the AC1 jump run, writes `target/evidence/2430/still.png` (the still over a light `(242, 242, 238)`
  and a dark `(28, 30, 34)` ground side by side), `request.png` (the stored request picture), and `flipbook-light.png`
  and `flipbook-dark.png` (the stored frames over each ground as animated PNGs at 24 frames a second). It reads
  INCONCLUSIVE until `TASTE.json` records a call on exactly those hashes.

## The taste call

Attach the four pictures to the PR, show them to the owner, and record the answer as `TASTE.json` beside this README:
`{issue: 2430, criterion: "#2430.664e4eb9", verdict: "looks_right" | "looks_wrong", who, when (ISO 8601),
screenshots: {<name>: <sha256>}, note}`. Pictures of another run leave the test INCONCLUSIVE; `looks_wrong` fails it.

## Surfaces invented beyond the brief

- The anchor is the bottom centre of a frame's opaque bounds (alpha 128 or more); overlap is intersection over union.
- "No opaque key pixel" is read as no opaque pixel within 60 of its frame's own ground colour.
- "Makes no strip" is read as no output beyond the frames, `clip`, `record` and `request`, and no sound file kept.
- The merge-base comparison of AC6's second half: a drawing with no motion is timed against a mesh job on the same hub,
  in alternated pairs to take out what load it can. The merge base's readings under 1-minute loads of 48 to 67 ran from 0 to 214 ms
  (`BASE-FAILURE.txt`), too loose to set a limit by, so 150 ms is a choice: over the base's readings in most runs and
  under the 200 ms that `drawing-still-slow` adds. A timed reading can't prove no work at all: added work under about
  150 ms less the base's own reading passes. The 60 s limit is absolute: the merge base has no clip.
- The clips use the encode tool's `encode` job, as the brief names, and `export.join` to add the sound track, since
  the `encode` job writes none.

## Run them

```
npm ci
scripts/lease npm run build --workspaces
scripts/lease cargo build -p deep-show -p deep-hook -p deep-evidence
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2430 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

`BASE-FAILURE.txt` holds the run at the base.
