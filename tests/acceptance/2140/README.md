# Acceptance tests for #2140: five defects in `deep-codecs` and the live view's video player

Written first, from issue #2140 (its scope, its five acceptance criteria, its "What goes wrong today" and its proof
line), the three design sections it links (canvas primitives: Decode worker; Export: encode job; Image `image@1`: video
frames, printed by `node scripts/design-section.mjs --issue 2140`) and base commit `ebd6c3edf`. The job that wrote
them never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes
to a blind redraft of this job (design: Dogfooding).

The issue's line numbers are from the audit branch `20f19f16`. What was read at the base instead:
`crates/deep-codecs/src/lib.rs` (`serve` and its `catch_unwind`, `run`, `over_caps`, `encode`, `bad`),
`mp4.rs` (`elst`, `Track::span`, `presented`, `first_edit`, `scale`), `audio.rs` (`decode`, `mp4_decode`,
`mp4_track`), `apple.rs` (`encode_aac`, `encode_h264`), `live.rs` (`serve_live`);
`crates/deep-marks-render/src/macos.rs` (`videos`, `session`, `render`), `video.rs` (`Player::start`, `Drop for
Player`, `is_video`), `lib.rs` (`main`, the `decode-worker-live` command, `session`'s request);
`crates/deep-show/src/main.rs` (the `decode-worker` and `encode-tool` commands); and the suites
`tests/acceptance/498/decode/`, `499/video/` and `2142/` as conventions.

## Which AAC decoder the base uses

At the base an AAC decode never reaches AudioConverter. `audio::decode` decodes `Codec::Aac` with `rusty_aac`
(pure Rust, `rusty_aac::AacDecoder`). A packet it rejects returns `Err("AAC packet {i}: …")`, which `bad` answers as
`{"refused": {"code": "undecodable", "why": "AAC packet 9: invalid data: …"}}`. AudioConverter appears only in
`apple::encode_aac`, which already checks `AudioConverterFillComplexBuffer`'s status. So the issue's "Today the
reply is a success with about half the samples" does not happen at this base. What happens instead: rusty_aac
accepts some random packets and decodes them as sound, so the decode is a success of full length with a garbage
packet in it. Of the five seeds, seed 4 is accepted that way. FFmpeg's own decoder rejects all five.

So AC2's first test reads "an error naming the converter's status" as an error that names the decoder's failure:
either `AudioConverter…: <status>`, a `status <n>`, or the failing packet (`packet 9` or `packet 10`, as the base
numbers from 0). It fails on any success, short or full. Its second test is the issue's "Every AAC sample of
acceptance 498's decode suite still decodes".

## What each test checks

| Criterion | File, test | Surface | Checks |
|---|---|---|---|
| AC1 no overflow in the worker's sums | `elst-overflow.test.ts`, `a 421-byte movie whose version-1 edit list holds two edits of duration 0x7FFFFFFFFFFFFFFF is probed …` | `deep-show decode-worker`, JSON-line `probe` jobs | A crafted movie (421 bytes, made at test time): one video track whose `elst` is version 1 with two edits of duration 0x7FFFFFFFFFFFFFFF and media time 0, and movie and track timescales both 1000. A `probe` of it, then a `probe` of a good 320 × 240 H.264 movie, in one worker. The worker's stderr has no `attempt to add with overflow` and no `panicked`. The first reply is a probe or a refusal. The second is a probe (the worker stayed up). The worker exits 0. |
| AC1 | `elst-overflow.test.ts`, `the same two edits as empty edits (media time -1) are probed and decoded …` | same, `probe` and `decode` jobs | The same file with both edits empty (media time −1), so `presented` and `first_edit` run `at += span` on them. Checked as above for a `probe` and for a `decode`. |
| AC2 a failed AAC decode is an error | `aac-packet.test.ts`, `an AAC stream of 20 packets whose packet 10 is seeded random bytes …` | `deep-show decode-worker`, `decode` jobs | ffmpeg's AAC encoder makes a 19,456-sample 440 Hz M4A of 20 packets (checked by ffprobe). Packet 10 (index 9) is overwritten in place by seeded random bytes (mulberry32, seeds 1 to 5), and FFmpeg's decoder rejects each file (checked). Every one of the five decodes must be an error naming the failure (above), never a success. |
| AC2 | `aac-packet.test.ts`, `every AAC sample of acceptance 498's decode suite still decodes …` | same | 498's 11 s AAC M4A recipe, and FATE's `mov/aac-2048-priming.mov` and `h264/twofields_packet.mp4` (498's AAC samples, from its cache at their pinned SHA-256), each decode to at least 95% of FFmpeg's own sample count. A FATE sample missing from the cache makes the test INCONCLUSIVE, never a pass. |
| AC3 one raw frame at a time | `encode-memory.test.ts`, `an encode job of 300 I420 frames at 1080p peaks under 200 MB …` | `deep-show encode-tool`, one `encode` job under `/usr/bin/time -l` | 300 I420 frames at 1920 × 1080 (933 MB, each a different gradient, written at test time), one encode job naming all 300. The encode tool's "maximum resident set size" is under 200,000,000 bytes. |
| AC3 | `encode-memory.test.ts`, `the coded file of that job decodes to the frames the base's encode tool gave …` | same | The coded MP4 decoded by ffmpeg to I420 hashes to `fixtures/base-encode.json`'s `decoded_sha256`, recorded twice at the base on the machine it names (both runs equal). On another Mac model or macOS build, whose VideoToolbox may code differently, the test is INCONCLUSIVE. |
| AC4 a video is opened only by a hash | `asset-hash.test.ts`, `a live session whose image item names an absolute path to a real movie …` | `deep-canvas-render session` with `store` | An `image@1` item with `frames` and a box whose `params/asset` is the absolute path of a real 320 × 240 movie outside the store. The answer is refused at `items/v/params/asset`, and no `decode-worker-live` was started. The same movie named by its hash plays, and the watch sees its one worker, so the watch is shown to work. |
| AC5 a failed start waits for its worker | `player-zombie.test.ts`, `two frames asked of a movie whose sample entry is 0 × 0, in an item with no box …` | `deep-canvas-render session` with `store`, i.e. `videos` → `Player::start` | A real movie whose `avc1` sample entry's width and height are zeroed, named by its hash, in an item with no `box`. Two session requests in one render process are each refused `asset_undecodable` at `items/v/params/asset`. Two `decode-worker-live` were started, each at size `0 0`. One second after the second answer, `ps` lists no child of the render process in state `Z`. |

### How a started worker is seen

`Player::start` starts `current_exe() decode-worker-live <path> <w> <h>`. The tests copy `deep-canvas-render`
into a folder of their own and start it. Once it runs, they swap the file at its path for a shell script that appends
its arguments to `workers.log` and then runs the real binary. Every `decode-worker-live` the render process starts
after that is listed, with its path and size, however briefly it lives. The binary's own behavior is unchanged.

## The wrong program each test fails on

- AC1, AC3, AC4, AC5: the base is the wrong program the issue names, and each test fails on it (BASE-FAILURE.txt).
- AC2, first test: the base, on seed 4 (a full-length success). An AudioConverter decode that returns its samples
  so far as `Ok` fails it on every seed whose packet the converter refuses.
- AC2, second test: a fix that refuses good AAC (a decoder that errs on every packet, or one that stops early) fails
  it. It passes at the base, as it must.
- AC3, second test: an encode that reads the frames in any other order fails it. With the frame list reversed, the
  base's decoded hash is `24e5d65f…`, not `a505119f…`.

## Run

macOS with ffmpeg and ffprobe (`brew install ffmpeg`). AC2's second test reads 498's FATE cache
(`~/Library/Caches/deepbuild/fate-suite`, or `DEEP_FATE_SAMPLES`).

```sh
DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 scripts/lease npx vitest run --root tests/acceptance/2140 --no-file-parallelism
```

One file: add its name, for example `npx vitest run --root tests/acceptance/2140 elst-overflow.test.ts`.

## At the base

All five criteria fail at the base, each for the issue's reason (BASE-FAILURE.txt). Six tests fail and two pass.
The two that pass are the "still works" checks: AC2's 498 samples and AC3's decoded frames.

- AC1: both tests fail on `thread 'main' panicked … attempt to add with overflow` (in `Iterator::sum`, `Track::span`).
  `serve`'s `catch_unwind` catches the panic, so the worker answers `undecodable` ("the decoder failed on the
  file") and stays up for the next job. The issue's "a dead decode helper" does not hold at this base, but the panic
  the criterion forbids does.
- AC2: seed 4 is decoded as a success of 19,456 samples, all of them. The other four seeds are refused naming
  `AAC packet 9`.
- AC3: the encode tool's peak resident set is 1,013.7 MB.
- AC4: a `decode-worker-live` was started on the path-named file.
- AC5: two `<defunct>` children of the render process remain, one for each failed start.
