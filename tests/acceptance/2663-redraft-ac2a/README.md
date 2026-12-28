# #2663 AC2, blind redraft a (2663-redraft-ac2a)

## The criterion

`#2663.56a05dc8`, AC2 of #2663:

> The proxy's bytes equal the merge base's for every clip in the codecs' fixtures, a clip of one frame and a clip whose size changes midway among them. A planted proxy that sizes every picture by the first fails on the last, naming the frame

The base commit is `cf269a7496d640d7814cb6f777533a3b948c25af`. This folder covers AC2 alone. It is a blind redraft: the first draft's size-changing clips (VP9 in WebM, H.264 joined byte for byte) don't decode on this machine at the size change, so its AC2 tests stopped `BLOCKED` on any program. Nothing of the first draft, the work or any other redraft was read.

## What was read

- Issue #2663 (body; it has no comments), its Scope and Proof, and the audit write-up it links, F16 (`reports/hillclimb-audit-2026-11-09/05-rust-runtime.md`: "a stream whose picture size changes midway would today write frames of different sizes").
- The design sections it links (`node scripts/design-section.mjs --issue 2663`: Media asset, Relay and Join, Numbers version 0 has to hold) and Dogfooding and Wrong programs in `docs/technical-design.md`; `AGENTS.md`; `docs/adr/0001-code-carries-no-comments.md`.
- At the base, for surfaces only: `crates/deep-codecs/src/lib.rs` (`run`, `Planted`, `Caps`, `decode`, `video_plan`, `video_frames`, `proxy`, `time`), `apple.rs` (`decode_video`, `on_picture`, `reduced_to_8_bits`), `turn.rs`, `live.rs`'s and `mp4.rs`'s tests of the committed clips, `crates/deep-codecs/Cargo.toml`, `crates/deep-show/src/media.rs`'s proxy call, and `tests/acceptance/1414/`, `1996/` and `498/decode/` for the shape of a Rust acceptance test and of fixtures made by ffmpeg.

## The tests

Both are in `proxy_bytes.rs`, registered in `crates/deep-codecs/Cargo.toml` as `acceptance_2663_redraft_ac2a_proxy_bytes`. Each prints and fails with `#2663.56a05dc8` in its message.

| Test | Criterion |
| --- | --- |
| `ac2_the_proxys_bytes_equal_the_merge_bases_for_the_codecs_fixtures_and_a_clip_whose_size_changes_midway` | AC2 `#2663.56a05dc8`, its first sentence |
| `ac2_a_planted_proxy_that_sizes_every_picture_by_the_first_fails_on_the_size_changing_clip_naming_frame_12` | AC2 `#2663.56a05dc8`, its planted proxy |

| Planted program | Reached as | What is wrong |
| --- | --- | --- |
| `proxy_sizes_by_first` | `deep_codecs::run(job, &Caps::default(), &Planted::one("proxy_sizes_by_first"))` | the proxy sizes every frame's output by the first picture, so a stream whose size changes midway writes its later frames at the first picture's scaled size |

`twins.json` names it for `#2663.56a05dc8`. At the base the name selects nothing, so the base's proxy runs.

## The clips

Each is proxied by `run` with `{"op": "proxy", "path": <clip>, "out": <file>, "scale": 0.5, "gop": 10}`, in the order below, so the clip whose size changes midway is the last.

| Clip | How it is made | Codec | Frames | Picture sizes | Proxy frame sizes |
| --- | --- | --- | --- | --- | --- |
| `hevc12_fixture.mp4` | committed in `crates/deep-codecs/src/` | HEVC, 12-bit | 1 | 64 × 64 | 32 × 32 |
| `vp9_10_fixture.mp4` | committed in `crates/deep-codecs/src/` | VP9, 10-bit | 1 | 64 × 64 | 32 × 32 |
| `size-change.mp4` | at test time, below | AV1, 8-bit | 24 | 12 of 320 × 240, then 12 of 160 × 90 | 160 × 120, then 80 × 44 |

The codecs' fixtures are the two `.mp4` clips under `crates/deep-codecs/src/`. Each is a clip of one frame, so the criterion's clip of one frame is among them twice.

The clip whose size changes midway is made in the test's own temporary folder by `/opt/homebrew/bin/ffmpeg` (or `/usr/local/bin/ffmpeg`, else `ffmpeg` on `PATH`): each part `ffmpeg -f lavfi -i testsrc2=size=<w>x<h>:rate=30:duration=0.4 -c:v libsvtav1 -g 12 -pix_fmt yuv420p part-<k>.mp4`, 320 × 240 then 160 × 90, joined by the concat demuxer with `-c copy` into `size-change.mp4`. It is AV1 because AV1 is the one codec whose size change this machine's decode reads at both sizes: H.264, HEVC, VP9 and MPEG-4 part 2 are refused at the change, and ProRes 4444 keeps the first size throughout. ffmpeg only makes the clip; it never stands in for the code under test. Without ffmpeg or libsvtav1 both tests stop `BLOCKED:`, naming ffmpeg's answer.

## How the merge base's bytes are got

The merge base's proxy (`proxy` in `crates/deep-codecs/src/lib.rs` at the base) is a pure function of the decoded pictures, the scale and the GOP: a head line, `{"proxy":1,"gop":<gop>,"scale":<scale>,"size":[w,h],"pts":[[t,timescale],…]}` and a newline, with `size` the last frame's scaled size, then for each presented frame in order its I420 planes scaled by nearest sample, `w = max(2, ⌊width × scale⌋)` rounded down to even (height alike), each output sample `src[(y × sh / dh) × sw + x × sw / dw]` per plane. The test applies that function, written out from the base, to the pictures the decode job writes for the same clip (`{"op": "decode", "path": <clip>, "out": <folder>}`, I420), which are the pictures the base's proxy reads: both come from the same plan of presented frames and `video_frames` with the same options, and none of the clips is turned. The decode's frame times give the head's `pts`.

Each decoded picture must hold exactly the I420 bytes of the clip's picture size at that frame (6,144 B for 64 × 64; 115,200 B for 320 × 240; 21,600 B for 160 × 90). A decode that refuses a clip, gives another count of frames, or gives a picture of another size, as a decode that never changes size would, leaves the merge base's bytes unknown: the test stops `BLOCKED:`, naming the clip and the frame, never passes.

## How the proxy is judged

The proxy file is read whole and split at its first newline. Its body is compared with the merge base's frame by frame, at the merge base's offsets, and the first frame that differs or is missing fails the clip, naming the frame by its index in presentation order from 0, its count, its time and its picture and scaled sizes. Then the body's length, then the head line. A proxy job that writes no file fails too.

"Fails on the last, naming the frame" is read as: the planted proxy gives the merge base's bytes on the two one-frame fixtures, where the first picture is the only one, and fails on the last clip, the one whose size changes midway, with the failure naming `frame 12 of 24`, the first 160 × 90 picture, where the planted proxy's bytes first leave the merge base's. Its frames 0 to 11 match, and from frame 12 it writes 160 × 120 frames where the merge base writes 80 × 44.

## How to run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-codecs --test acceptance_2663_redraft_ac2a_proxy_bytes --no-run
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-codecs --test acceptance_2663_redraft_ac2a_proxy_bytes -- --nocapture
```

It needs macOS for a passing run (the decode is VideoToolbox's) and ffmpeg with libsvtav1. It writes only to its own temporary folders, deleted after each test, reads no clock and no network, and needs no person.

## The base run

`BASE-FAILURE.txt` is one run at the base under a test grant. The first test passes there and is a guard: at the base the proxy under test is the merge base's, so the run shows that the bytes the test builds are the base proxy's own, on all three clips. The planted test fails there, as it must, since the base has no `proxy_sizes_by_first` and its proxy gives the merge base's bytes on every clip. The planted program itself has not run: it doesn't exist at the base.
