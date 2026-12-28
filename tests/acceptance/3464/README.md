# Acceptance tests for #3464: the decode worker reads a WebM's video track and VP9

Written first, by a job that saw only issue #3464 (body and its one comment, as read on Dec 1, 2026), the design
sections it links (`node scripts/design-section.mjs --issue 3464`), AGENTS.md and the repository at base commit
`e678f7a3c` (origin/main). No implementation exists or was read. The implementer doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Run them

From the checkout's root, Node 24, each file alone:

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/3464/tsconfig.json
DEEP_BIN_DIR="$PWD/target/debug" node node_modules/vitest/vitest.mjs run --root tests/acceptance/3464 --no-file-parallelism probe.test.ts
DEEP_BIN_DIR="$PWD/target/debug" node node_modules/vitest/vitest.mjs run --root tests/acceptance/3464 --no-file-parallelism frames.test.ts
DEEP_BIN_DIR="$PWD/target/debug" node node_modules/vitest/vitest.mjs run --root tests/acceptance/3464 --no-file-parallelism seek.test.ts
DEEP_BIN_DIR="$PWD/target/debug" node node_modules/vitest/vitest.mjs run --root tests/acceptance/3464 --no-file-parallelism bytes.test.ts
```

`probe.test.ts` and `frames.test.ts` need `deep-show`; `seek.test.ts` and `bytes.test.ts` need `deep-show` and
`deep-canvas-render`. With `DEEP_BIN_DIR` unset, #3467's `useBinary` runs `cargo build --locked --bin <name>` first.
ffmpeg and ffprobe (libx264, libvpx, libvpx-vp9 and FFmpeg's own `vp9` decoder) are found as #499's suite finds them;
without them a test is `BLOCKED:`. `lane.json` runs the folder alone: two files draw on the GPU and every file
decodes on the platform's decoder. A `--root` run leaves `tests/acceptance/3464/node_modules/.vite`; remove it.

## The surface under test

Every call is one that exists at the base; nothing here adds a call, a binary or a request field.

- **`deep-show run`** (as #498's and #3467's suites drive it): `media_import` is the probe, `media_decode` the
  decode, `media_decode` with `frames: [k, …]` the decode of those frames from the key frame before each, naming each
  frame's planes (`planes`, the SHA-256 of its I420 planes). The scenario's `planted` reaches the decode worker.
- **`deep-canvas-render session`** (#3467's surface, unchanged): a 640 × 360 board whose one image@1 item plays the
  WebM, each step at a frame's time. Its `players.rec` block's `decodes` rows (`frame`, `samples`), `shown` rows and
  `frame_bytes.worker` are #3467's. The issue's comment notes the live view takes a store file for a movie only when
  it is an MP4 and its worker parses MP4 alone; criteria 3 and 6 reach the WebM there.

### Planted programs (this job's names; the implementer builds them)

| `planted` | Where | Criterion | The wrong program |
|---|---|---|---|
| `webm_times_from_frame_rate` | `deep-show run`, the worker | 2 | The shipped WebM reader, but each frame's time is its index over the track's frame rate, from the first block's time, not its block's own timestamp |
| `seek_decodes_from_start` | `deep-canvas-render session` | 3 | The shipped live worker, but a request in a WebM decodes from frame 0 through the frame asked for; `samples` is what it decoded |
| `platform_lacks_vp9` | `deep-show run`, the worker | 5 | The shipped worker started as if the platform had no VP9 decoder: it probes as shipped and refuses every VP9 decode naming `vp9` |

An unknown `planted` answers `bad_input` at the base, so each planted test fails there at that assertion. None can be
a twin: each varies code that only the work adds, and a twin is laid over files this job can't see.

## Criteria to tests

| Criterion | Test | Asserts | Wrong program it fails on |
|---|---|---|---|
| 1 `#3464.e7bae42f` | `probe.test.ts` first | `fixtures/journey.webm`, pinned by SHA-256, probes with one video stream: every field the base's probe gives an H.264 MP4's video stream (read at run time from an MP4 ffmpeg makes), `codec` `"vp9"`, `size` ffprobe's, and `pts` one time per packet ffprobe's demuxer reads, each equal to ffprobe's pts × time base as an exact rational | The merge base: the probe is refused `unreadable`; the message prints the reply |
| 2 `#3464.1d3bb241` | `frames.test.ts` first | Frames 0, 93 and 10 drawn by mulberry32 seed 3,464,002 from 1 to 92: each `frames:` decode's `planes` equals the SHA-256 of that frame's file from a decode of every frame (no `frames`) and of FFmpeg's own `vp9` decoder's frame (rawvideo yuv420p, `-fps_mode passthrough`) | The merge base: refused `unreadable` |
| 2 | `frames.test.ts` second | On a 30-frame VP9 WebM made with frames 11 on shifted two frames later (`setts`), the probe's times equal ffprobe's; with `webm_times_from_frame_rate` the same check fails naming a frame | The planted reader; at the base, `unreadable` |
| 3 `#3464.f70b3d9c` | `seek.test.ts` first | A 60 s VP9 WebM (900 frames at 15 fps, `-g 150 -keyint_min 150`): a session whose one step is frame k at or after 59.5 s shows frame k first, and the `samples` of every request through k's sum to k − key + 1, key the last key frame at or before k by ffprobe | The merge base: `session` answers `asset_undecodable` for the WebM item |
| 3 | `seek.test.ts` second | The same with `seek_decodes_from_start`: the check fails naming k + 1 frames decoded | The planted seek; at the base, `bad_input` |
| 4 `#3464.31e611d3` | `probe.test.ts` second | A VP8 WebM is refused, not `unreadable`, and the refusal names `vp8`; the journey WebM with its TrackEntry's 8-byte size set to 2^40 − 1 (byte 279) is refused and the refusal names `TrackEntry` (or its ID `ae`); `fixtures/opus.webm`'s `media_import` `asset` and `media_decode` `decoded` (its `worker` set to null), as JSON text, and the SHA-256 of its samples equal `fixtures/opus-reply.json`, the base's | The merge base: the VP8 WebM is refused `unreadable` |
| 5 `#3464.f47eca77` | `probe.test.ts` third | With `platform_lacks_vp9`, the journey WebM probes as criterion 1 asks, a decode is refused naming `vp9`, and the gate every decode criterion uses reads that refusal as `BLOCKED` | At the base, `bad_input` |
| 6 `#3464.920dc102` | `bytes.test.ts` | The journey WebM in a 640 × 360 box, a session step at each frame's time: frames 0 to 93 each shown once in order, and `frame_bytes.worker` at least one 640 × 360 frame (345,600 bytes) and under 8,000,000 | The merge base: `session` answers `asset_undecodable` for the WebM item |

**BLOCKED, never PASS.** Before any decode is judged (criteria 2, 3, 6), a decode refused naming `vp9` makes the
test `BLOCKED:` (`decodedFrames`, `vp9Decodes`); the live view also blocks off macOS (#3467's `render`).

## Fixtures

- `journey.webm` (82,183 bytes, SHA-256 `ddfb0899…07f4ca`): recorded by `packages/checks-journey/runtime/driver.mjs`
  at the base, unchanged, with `DEEP_JOURNEY_JOB` naming `journey-job.json` (kept here), against #37's fixture app
  (`tests/acceptance/37/fixtures/app/server.mjs`, `build.json` `{"flags": ["clock-footer"]}`, `web=47364`), with
  Playwright 1.64.1 as `package-lock.json` pins it (Chromium revision 1248). Recorded on the Linux box `spark`:
  Playwright's Chromium dies at launch on this Mac (bootstrap_check_in denied). Its four steps passed. FFmpeg 7.1
  reads 1280 × 720 VP9, 94 frames at 15 fps, time base 1/1000, one key frame (frame 0), no audio.
- `opus.webm`: 1 s of a 440 Hz sine, 48 kHz mono, libopus 32 kb/s, by FFmpeg 7.1. Kept, as a re-encode needn't give
  the same bytes.
- `opus-reply.json`: what the base's `deep-show` answered for it, written by this job from a run of the second test's
  calls on the base build.
- Made at test time, in a temporary folder: the 60 s, uneven, VP8 and H.264 files (`helpers.ts`), and the edited
  TrackEntry, each read back by ffprobe where a test leans on its shape.

## Readings where the issue leaves a choice

1. "The fields an MP4's video stream has": the keys of the base probe's video stream for an H.264 MP4, read at run
   time; the WebM's stream must hold each. Values are asserted only where the criterion names them.
2. "Frame count and each frame's time … FFmpeg's own demuxer": ffprobe's video packets, sorted by pts; the probe's
   `pts` list, compared as exact rationals.
3. "A decode from the file's start" is `media_decode` with no `frames`; "decode" of the 12 frames is `frames:`.
4. "Counted by the test": #3467's `samples`, summed by the test over every request up to the seek's frame.
5. "Naming the element": a string in the refusal that is `TrackEntry` (any case, as a substring) or `ae` / `0xae`.
6. "The reply the merge base gives, byte for byte": the probe's `asset`, the decode's `decoded` without the worker's
   PID, and the samples' bytes by hash; the PID differs on every run.
7. "8 MB" is 8,000,000 bytes, as #3467 reads it; "in the worker" is `frame_bytes.worker` alone.

## Not asserted

The Scope's key-frame list in the probe, the `vpcC` the reader builds, Strip and track's design line, and #2044's
bounds beyond the one element criterion 4 names. The comment's panel check ("for you to take or leave").

## BASE-FAILURE.txt

Each file's run on the base build, home folders written as `~`: all eight tests fail at their own assertions, none
BLOCKED. As a check of the documents only (not kept), the same `bytes.test.ts` document and judge with the journey
video transcoded to H.264 MP4 passed on the base: 94 frames shown in order, `frame_bytes` `{app: 691200, worker:
345600}`; a one-step seek there gave `decodes` `[{frame: 80, samples: 28}, {frame: 81, samples: 1}]`. In the 60 s
fixture the seek's frame is 893 (59,533 ms) and the key frame before it 750, so the count is 144; from the start, 894.
