# Acceptance tests for #2663, criterion 2 (blind redraft b): the proxy's bytes

Written blind from issue #2663 (its second criterion, Scope and Proof, and the audit write-up it links, finding F16), the
design sections it links (Media asset, Relay and Join, Numbers version 0 has to hold) and those they lean on
(Dogfooding, Wrong programs), `AGENTS.md` and ADR 0001, at base `cf269a7496` ("Merge pull request #5673"), by a job that
never saw the implementation. At the base I read only to learn the surface: `crates/deep-codecs/src/lib.rs` (`run`,
`Planted`, `proxy`, `decode`, `video_plan`, `video_frames`), `apple.rs` (`decode_video`), `crates/deep-codecs/Cargo.toml`,
and the suites `1414`, `1996` and `498/decode`. The implementing agent doesn't edit these files; a dispute goes to a blind
redraft (design: Dogfooding).

This is one of two redrafts of criterion 2. The first draft made its size-changing clips as VP9 and as H.264, and this
machine's decode refuses both at the size change, so its tests stopped `BLOCKED` on every program.

## Run them

From the checkout's root, on macOS, with `ffmpeg` built with libsvtav1 on `PATH`:

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH node scripts/throttle.mjs test --wait 60 -- \
  cargo test --locked -p deep-codecs --test acceptance_2663_redraft_ac2b_proxy_bytes
```

The two tests run in one process, each in its own temp folder, removed at the end. deep-codecs and its
dev-dependencies build first; the tests took 0.4 s at the base. Without ffmpeg, or when a clip can't be made or
decoded, a test stops with `BLOCKED:` and why, never a pass. `BASE-FAILURE.txt` holds the run at the base.

## The clips

| Clip | How it's made | Pictures | Codec | Proxy job |
|---|---|---|---|---|
| `hevc12_fixture.mp4` | committed in `crates/deep-codecs/src` | 1 frame, 64×64, 12-bit 4:2:0 | HEVC (`hvc1`) | `scale` 0.5, `gop` 1 |
| `vp9_10_fixture.mp4` | committed in `crates/deep-codecs/src` | 1 frame, 64×64, 10-bit 4:2:0 | VP9 (`vp09`) | `scale` 0.5, `gop` 1 |
| `av1-320x240-then-160x90.mp4` | at test time: two parts, `ffmpeg -f lavfi -i testsrc2=size=<w>x<h>:rate=30:duration=0.4 -c:v libsvtav1 -g 12 -pix_fmt yuv420p part-<w>x<h>.mp4` for 320×240 then 160×90, joined by `ffmpeg -f concat -safe 0 -i parts.txt -c copy` | 24 frames at 30 fps: 12 at 320×240, then 12 at 160×90 | AV1 (`av01`), 8-bit 4:2:0 | `scale` 0.5, `gop` 1 |

- "Every clip in the codecs' fixtures" is the two video clips committed in `crates/deep-codecs/src` at the base (the
  third file there, `flac_fixture.flac`, is sound and has no proxy).
- Both committed clips are one frame (ffprobe counts one each), so the clip of one frame is among them.
- AV1 is the one codec whose size change decodes at both sizes on this machine. At scale 0.5 the merge base writes
  twelve 160×120 frames, then twelve 80×44 ones (45 rounds down to even), and its header's `size` is the last
  picture's, `[80, 44]`.

## The merge base's bytes

The test rebuilds them by the merge base's own proxy rule, applied to the pictures the decode job gives for the same
clip:

- The unplanted decode job, `{"op": "decode", "path", "out"}`, writes each presented frame's I420 planes. It decodes as
  the base's proxy does: the same `video_plan` with edit lists, and the same `video_frames` call with no wide read and
  no kept depth. None of the clips is turned.
- Each picture is scaled as `proxy` does at `cf269a7496`, at its own size: `((w × scale) as usize).max(2) & !1` by the
  same for the height, and per plane, Y then Cb then Cr, the nearest sample `src[(y × sh / dh) × sw + x × sw / dw]`.
- The header line is `{"proxy":1,"gop":1,"scale":0.5,"size":[w,h],"pts":[…]}` and a newline, `size` the last
  picture's scaled size and `pts` the decode job's frame times, then the frames in presentation order.
- A picture's size is the clip's known size whose I420 length matches its planes. A picture of none of them, or a clip
  whose pictures don't decode at each of its sizes in turn, reads `BLOCKED`.

Stored hashes would hold only for the bytes an encoder made once, and the size-changing clip is made at test time; a
rule applied to what the clip decodes to holds for any clip the recipe makes. The guard below shows the rule equals the
base's proxy on these clips. What this oracle can't see is a change to the platform decode that the decode job and the
proxy share, which moves both sides alike.

## What the check reads, and "fails on the last, naming the frame"

The proxy file is split at its first newline. The frames are compared first, in order, each at the merge base's offset
and length, then the header line, then any bytes past the last frame. The first difference is named, as
`<clip>: frame <k> of <n> differs from the merge base's <w>x<h> frame of <len> bytes at body byte <at>, first at its
byte <b>`, or `frame <k> of <n> is missing` where the body ends early.

"The last" is the last clip in the criterion's list, the one whose size changes midway. The planted test asserts that
the check finds exactly one difference, on `av1-320x240-then-160x90.mp4`, and that it names frame 12 of 24: the first
160×90 picture, the first one a proxy sized by the first picture writes at the wrong size.

## Tests

| ID | Criterion | Test (`proxy_bytes.rs`) | What it asserts | At the base |
|---|---|---|---|---|
| `#2663.56a05dc8` | AC2 | `ac2_the_proxys_bytes_equal_the_merge_bases_on_the_codecs_clips_of_one_frame_and_a_clip_whose_size_changes_midway` | the unplanted proxy of each clip above equals the merge base's bytes, header and every frame | passes: a guard |
| `#2663.56a05dc8` | AC2 | `ac2_a_proxy_that_sizes_every_picture_by_the_first_fails_on_the_size_changing_clip_naming_frame_12` | under the planted proxy the same check finds one difference, on the size-changing clip, naming frame 12 of 24 | fails: the plant's name selects nothing at the base, so the base's proxy runs and the check finds no difference |

## Planted program

| Twin | How it's reached | What it is |
|---|---|---|
| `proxy_sizes_by_first` | `deep_codecs::run(job, &Caps::default(), &Planted::one("proxy_sizes_by_first"))` | a proxy that sizes every frame's output by the first picture, so a stream whose size changes midway writes its later frames at the first picture's scaled size. The implementing change builds it; at the base the name selects nothing. |

`twins.json` names it for `#2663.56a05dc8`.
