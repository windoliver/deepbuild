# Acceptance tests for #5704: a proxy missing frames is refused, a size change gives a whole proxy or a refusal

Written first, from issue #5704 (its Background, Scope and three numbered criteria), `docs/technical-design.md`
(Dogfooding; Asset: "records its maker, license and proxies") and base commit `5e1a085e7e`, by a job that saw no
implementation. No other branch, worktree or PR was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft (design: Dogfooding).

## The surface under test

The issue reads its clips "through `deep-show run`" with `media_proxy` and `media_decode`, and criterion 3 names the raw
proxy bytes, which only the decode worker's `proxy` job writes (`deep-show run` keeps the encoded MP4 instead). So:

- `deep-show run`, one scenario line `{evidence, calls}`, with `media_decode {path, out, format: "yuv"}` and
  `media_proxy {path, gop: 10, scale: 0.5}`, as the base has them (#498, #499). A refusal is the reply's `refused`
  object; a kept proxy is the reply's `proxy.sha256`, a file of the evidence store at `<sha[0:2]>/<sha[2:]>`.
- `deep-show decode-worker`, one job line `{op: "proxy", path, out, gop: 10, scale: 0.5}` on stdin; the raw proxy is the
  file it writes at `out` when its reply holds `proxy`.

## Criteria to tests

| ID | Test | What it holds | Fails at the base |
|---|---|---|---|
| 1 `#5704.282b7309` | `proxy-refused.test.ts` (1) | The H.264 clip (58 frames, 320 × 240 then 160 × 120): `media_decode` refuses it naming `sample N`; `media_proxy` of it is then refused with `media_decode`'s refusal code, its refusal names `sample N`, the reply names no `proxy`, and the evidence store holds no MP4 and no raw proxy | The base keeps a proxy (some of the 58 frames) and reports no error: "media_proxy of the H.264 clip is refused … got {proxy: {sha256 …}}" |
| 2 `#5704.40fa1e01` | `size-change.test.ts` (2) | Each AV1 clip (24 frames, 12 at one size then 12 at the other) that `media_decode` decodes whole at both sizes on this machine: `media_proxy` gives either a refusal whose text names the size (`/size/i`), nothing kept, or a kept proxy with all 24 frames at one size, each at its source frame's time (within 1 ms) and each showing its own source frame (the nearest source frame by mean Y′ is the same index) | 320 × 240 then 160 × 90: the base refuses as `undecodable`, "the decoder failed on the file" (no "size"). 160 × 90 then 320 × 240, where it decodes whole (Linux, rav1d): the base keeps 14 frames cut at 160 × 120 from a body of 80 × 44 and 160 × 120 frames |
| 3 `#5704.3ad7f6d8` | `base-bytes.test.ts` (1) | Every clip in `crates/deep-codecs/src` (`hevc12_fixture.mp4`, `vp9_10_fixture.mp4`) whose raw proxy `base-proxies.json` records for this platform gives the same bytes (SHA-256) from the decode worker's `proxy` job | Passes at the base by design; fails on the twin `rounds-wide-down` |

## Readings where the issue leaves a choice

1. **"Naming the first sample that didn't decode"** is the sample `media_decode` names for the same clip ("sample N
   didn't decode", the base's own words), as Scope says "naming the sample, as a decode is". The test doesn't fix N:
   it is whatever the platform's decoder fails on first. "Refused" is the reply's `refused`, with `media_decode`'s code.
2. **"Nothing is kept"**: the reply names no `proxy`, and no file of the run's evidence store is an MP4 (`ftyp` at byte
   4) or a raw proxy (`{"proxy":` first).
3. **"A clip that decodes at both sizes"**: `media_decode` of it on this machine gives every frame, each of its source
   frame's I420 size. A clip it doesn't decode so is skipped there, not judged.
4. **"Every frame at its source time"**: the kept proxy, read by ffprobe, holds as many frames as the source, all at one
   size, frame k within 1 ms of source frame k; and frame k shows source frame k. Each fixture frame is a flat Y′ level of
   its own (40 + 7k), so the test reads each picture's mean Y′ (ffmpeg, Y plane only, no range conversion).
5. **"Naming the size change"**: the refusal's text holds the word `size`.
6. **"Every clip in `crates/deep-codecs/src`"**: its video files (`.mp4`, `.m4v`, `.mov`, `.mkv`, `.webm`) at the merge
   base; `flac_fixture.flac` holds no picture. A clip the change adds there has no merge-base bytes and isn't judged.
7. **The merge base's raw bytes** are recorded per platform (`process.platform`) in `base-proxies.json`, read at
   `5e1a085e7e`. H.264, HEVC and VP9 decoding is exact by their standards, and the reduction to 8 bits is our code, so
   one Apple silicon reading stands for every Mac. With no reading for its platform the test skips `INCONCLUSIVE`, and
   its note carries this run's reading; that note, from a run at the merge base only, is what gets recorded.

## Platforms

- Criterion 1 runs on macOS only: the issue's reading is the Apple system decoder's; Linux decodes H.264 through
  `ffmpeg-decode`. Elsewhere, or where `media_decode` names no failed sample, it skips `INCONCLUSIVE`.
- Criterion 2 runs wherever `media_decode` decodes a clip at both sizes: on an Apple silicon Mac with AV1 decoding
  (VideoToolbox), the 320 × 240 then 160 × 90 clip (the issue's third row), while the other refuses at sample 12 and
  skips; on Linux (rav1d), likely both.
- Criterion 3 runs where `base-proxies.json` records a clip with bytes: macOS. On Linux the base has no HEVC or VP9
  decoder, so it is expected to record nulls and skip.

## Twin

`rounds-wide-down` (`twins/rounds-wide-down/lines.json`, against `crates/deep-codecs/src/apple.rs` as main holds it):
the Apple decoder's 16-bit planes reduce to 8 bits by truncation instead of rounding. Both clips in
`crates/deep-codecs/src` are wider than 8 bits, so their raw proxy bytes change and criterion 3's test fails naming each.

## Fixtures

Made once with FFmpeg 7.1 (`/usr/local/bin/ffmpeg`, libx264, libaom) and kept in `fixtures/`. `<F>` is
`ffmpeg -hide_banner -v error -y`; the two halves of each clip are concatenated raw streams (`cat a b > ab`).

- `h264-320x240-then-160x120.mp4` (58 frames, 1.93 s, time base 1/15360):
  `<F> -f lavfi -i "nullsrc=s=320x240:r=30,format=yuv420p,geq=lum='40+3*N':cb=128:cr=128" -frames:v 29 -c:v libx264 -bf 0 -g 30 -f h264 h1.h264`,
  the same at `160x120` with `lum='127+3*N'` into `h2.h264`, then
  `<F> -framerate 30 -i h.h264 -c copy -video_track_timescale 15360 h264-320x240-then-160x120.mp4`.
- `av1-320x240-then-160x90.mp4` and `av1-160x90-then-320x240.mp4` (24 frames each, 30 fps, time base 1/15360): each half
  `<F> -f lavfi -i "nullsrc=s=<size>:r=30,format=yuv420p,geq=lum='<first>+7*N':cb=128:cr=128" -frames:v 12 -c:v libaom-av1 -cpu-used 8 -g 12 -f obu <half>.obu`,
  the first half at `first` 40 and the second at 124, then `<F> -framerate 30 -i <clip>.obu -c copy -video_track_timescale 15360 <clip>.mp4`.

ffprobe reads every frame's size: 29 × 320 × 240 then 29 × 160 × 120; 12 × 320 × 240 then 12 × 160 × 90; 12 × 160 ×
90 then 12 × 320 × 240.

## Run them

```sh
npx vitest run --root tests/acceptance/5704 --no-file-parallelism
```

Each file builds `deep-show` with `scripts/lease cargo build --locked --bin deep-show` once, in `beforeAll`. ffmpeg and
ffprobe (on `PATH`, `/opt/homebrew/bin`, `/usr/local/bin`, or `DEEP_FFMPEG`/`DEEP_FFPROBE`) only read clips and proxies;
without them a test fails `BLOCKED:`.
