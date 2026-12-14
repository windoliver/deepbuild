# Acceptance tests for #2663: a proxy holds one picture at a time, a decode hands its picture over, and the relay shares a frame between its recipients

Written first, from issue #2663 (its Scope, its five acceptance criteria, its Proof line and the Nov 9 audit's runtime
write-up it links: F9, F11 and F16), the design sections it links (Media asset, Relay and Join, Numbers version 0 has to
hold), those they lean on (Parallel proof's budget windows, the Wrong programs and Dogfooding rules), AGENTS.md and ADR
0001, at base commit `cf269a74` ("Merge pull request #5673"), which holds `ae97037c24` and only a twin's `lines.json`
past it, by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof);
a dispute goes to a blind redraft of this job (design: Dogfooding).

At the base, read only to learn how the surfaces are driven: `crates/deep-codecs/src/lib.rs` (`run`, `Planted`, `decode`,
`video_plan`, `video_frames`, `proxy`), `apple.rs` (`decode_video`, `on_picture`), `turn.rs`,
`crates/deep-codecs/tests/recording_memory.rs` (a counting global allocator in a test of the crate), the crate's
`Cargo.toml` and its `[[test]]` entries for #1414 and #1996, `tests/acceptance/498/decode/` (fixture recipes),
`crates/deep-relay/src/relay.rs`, `wire.rs`, `macos.rs`, `suite.rs`, `bin/deep-relay.rs`, `tests/acceptance/309/` (the
throwaway certificate recipe), `benchmarks/tasks/0136-media-soak.json`, `scripts/budget-tasks.mjs`,
`scripts/benchmark.mjs` and `tests/acceptance/3502/budgets.test.mjs` (a budget task that names its criterion for the
window).

## Run them

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo test --locked -p deep-codecs --test acceptance_2663_proxy_peak --test acceptance_2663_proxy_bytes --test acceptance_2663_decode_allocs --no-run
scripts/lease cargo test --locked -p deep-relay --test acceptance_2663_relay_frame --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-codecs --test acceptance_2663_proxy_peak --test acceptance_2663_proxy_bytes --test acceptance_2663_decode_allocs
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-relay --test acceptance_2663_relay_frame
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/2663/budget.test.mjs
```

The Rust files are `[[test]]` targets of `deep-codecs` (`proxy_peak.rs`, `proxy_bytes.rs`, `decode_allocs.rs`, which
share `clips.rs`) and of `deep-relay` (`relay_frame.rs`); cargo builds each into a binary of its own, so the allocator
one installs and the resident memory one reads are that file's alone. They need macOS (the codecs decode through
VideoToolbox), ffmpeg with libx264 and libvpx-vp9 (`/opt/homebrew/bin/ffmpeg`, else `ffmpeg` on PATH) to make the clips,
and the `openssl` CLI to make the relay's throwaway certificate. Everything runs on this machine: the relay listens on
127.0.0.1 at a port it picks, and nothing reaches another host. Each file makes and deletes its own folder under the
temporary folder (`<tmp>/deep-acceptance-2663-<tag>-<pid>`). On the merge base `proxy_peak.rs` holds about 6 GB and
`decode_allocs.rs` about 1 GB; on any program they write a 350 MB proxy and 933 MB of decoded frames there, deleted
after. A missing tool, clip or reading fails as `BLOCKED:`, never as a pass.

## Criteria

| ID | Criterion | Test | Fails on |
|---|---|---|---|
| `#2663.aca05ba1` | AC1: a 60 s 1080p30 proxy peaks under 256 MB resident | `proxy_peak.rs`: `ac1_…` | the merge base, naming its peak (it holds every picture: about 5.6 GB) |
| `#2663.56a05dc8` | AC2: the proxy's bytes equal the merge base's for every clip in the codecs' fixtures; a planted proxy that sizes every picture by the first fails on the last, naming the frame | `proxy_bytes.rs`: `ac2_the_proxys_bytes…` (a guard on a machine that decodes a size change; `BLOCKED` on the base run, below) and `ac2_a_planted_proxy…` | `proxy_sizes_by_first`; the merge base fails the second test, which finds no planted proxy to tell apart |
| `#2663.0d6ddc2c` | AC3: a decode of 300 frames at 1080p allocates at most one picture more than its output holds | `decode_allocs.rs`: `ac3_…` | the merge base: 600 pictures for an output of 300 |
| `#2663.e0954011` | AC4: one 64 KB frame to a room of eight allocates one frame's bytes, each player receives the bytes sent; a planted relay that hands one player another room's frame fails, naming the player | `relay_frame.rs`: `ac4_one_64_kb…` and `ac4_a_planted_relay…` (a guard: the plant is at the base) | the merge base: seven frame copies; `forwards_to_other_match` |
| `#2663.d5ea6402` | AC5: `media-soak` peaks no higher and retires no more instructions than on the merge base | `budget.test.mjs` | the merge base: `media-soak` names no criterion |

Rust test names carry the criterion as `ac<n>_` and each message its ID (`const ID`); this table maps them.

## Planted programs

| Name | Criterion | Its wrong behaviour | How a test reaches it |
|---|---|---|---|
| `proxy_sizes_by_first` | AC2 | A proxy that sizes every frame's output by the first picture, as a body sized once from the first picture would: a stream whose size changes midway writes its later frames at the first picture's scaled size. The implementer adds it beside the codecs' other plants | `deep_codecs::run(job, &Caps::default(), &Planted::one("proxy_sizes_by_first"))`, the decode worker's `--planted proxy_sizes_by_first` |
| `forwards_to_other_match` | AC4 | The base's planted relay: it forwards one frame to another match's seated copies too | `deep_relay::relay::serve(listener, tls, Planted::named("forwards_to_other_match"), settings)`, the same plant as `deep-relay --planted forwards_to_other_match` |
| the merge base | AC1, AC3, AC4's count | It holds every decoded picture before a proxy scales one; it clones each picture a decode writes; it copies a frame once per recipient | the base build |

`twins.json` maps the two planted names to their criteria.

## Readings where the issue left a choice

- **AC1's clip and process.** 60 s of ffmpeg's `testsrc2` at 1920×1080 and 30 fps (1,800 frames), H.264 by libx264
  (`veryfast`, yuv420p, 1,000 kbit/s held by `-maxrate` and a 2,000 kbit buffer, the preset's B-frames), made at test
  time. Proxied at scale 0.25 with gop 1: 480×270 frames of 194,400 B, 349,920,000 B in all, so a proxy that held its
  body, or the copy of it behind the header (F11), would pass 256 MB too: the Scope's "writes one picture at a time".
  The process is the test's own, a binary with this one test, which runs the job through `deep_codecs::run` as the
  decode worker's `serve` does; its peak resident memory is `getrusage(RUSAGE_SELF).ru_maxrss` read after the job (bytes
  on macOS). ffmpeg, which makes the clip, is a child and isn't counted. 256 MB is read as 256 MiB (268,435,456 B). The
  test also checks the proxy holds 1,800 frames of 480×270, so a proxy that writes nothing can't pass.
- **AC2's clips.** "The codecs' fixtures" are the video clips the codecs crate holds, `crates/deep-codecs/src/
  hevc12_fixture.mp4` (12-bit HEVC) and `vp9_10_fixture.mp4` (10-bit VP9), each a clip of one frame at 64×64, and three
  made at test time from `testsrc2`: `b-frames.mp4` (1 s, 30 frames, 320×240, libx264 `veryfast` with its B-frames and the
  edit list ffmpeg writes for them, 300 kbit/s); and four clips whose size changes midway, each 12 frames at one size
  then 12 at the other, 0.4 s apiece, at 160×90 and 320×240: `grows-midway.webm` and `shrinks-midway.webm`
  (libvpx-vp9, each part from a key frame, `-g 12`, no alt-ref, joined by ffmpeg's concat demuxer without
  re-encoding, so the second part's key frame carries the new size), and `grows-midway.mp4` and `shrinks-midway.mp4`
  (libx264 Annex B parts with no B-frames, joined byte for byte so the second part's SPS and PPS travel in band, muxed
  to MP4 without re-encoding). Every proxy is at scale 0.3 with gop 1, a scale whose products truncate (90 × 0.3 is
  26.999…). At least one of the four must decode here at both its sizes, or both tests are `BLOCKED`: on the base
  run the two growing clips did not (the decode job refused each at its change, "sample 12 didn't decode"); the
  shrinking ones were added after that run and are unrun at the base. A size-changing clip the decode job refuses
  that way is noted and left out, since its merge-base bytes can't be rebuilt from a decode here. A clip this
  machine's decode refuses as `unsupported_codec` (VP9 where the platform lacks its decoder) is one the merge base's
  proxy refuses with the same reply, before either job runs: the proxy must answer that same reply and write no file.
- **AC2's merge-base bytes.** Rebuilt by the test, per clip, from the decode job's own pictures of the same file (the
  merge base's proxy decodes with the same call and the same frame plan as its decode, `video_plan` with edits and no
  limit): each picture's size by its I420 length among the clip's recipe sizes; scaled to (⌊w × scale⌋ ≥ 2, even) by
  ⌊h × scale⌋ the same way, each plane by nearest sample (source column x × sw ÷ dw, row y × sh ÷ dh, in integers); then
  the header `{"proxy":1,"gop":1,"scale":0.3,"size":<the last frame's>,"pts":<the decode's frame times>}`, a newline
  and the frames. A failure names the clip, the header if it differs, and the first and last frame that differ, each
  with its source picture's size. A clip the decode job can't decode otherwise is `BLOCKED`. The planted test passes
  when, on each clip that decodes at both its sizes, the check names a frame from a picture at its second size.
- **AC3's clip and count.** 10 s of `testsrc2` at 1920×1080 and 30 fps (300 frames), H.264 as AC1's, about 1.25 MB, under
  one picture, so the file's own read is no picture-sized block. A counting global allocator in the test's binary
  counts every allocation (a reallocation included) of at least one picture's 3,110,400 B (1.5 × 1920 × 1080) on any
  thread while `deep_codecs::run` runs the decode job, since VideoToolbox may hand a picture over on a thread of its own;
  the pixel buffers the OS allocates aren't Rust's and aren't counted. What the output holds is the frame files' bytes
  over one picture: 300. The test passes at 301 or fewer, and checks the 300 frames are written, each one picture.
- **AC4's room, frame and count.** relay@1 seats at most eight copies a match, so "forwarded to eight players" is a match
  of eight whose player 0 sends one 65,536-byte frame (relay@1's largest, `wire::FRAME_BYTES`) and whose other seven
  receive it. A match of two sits beside it, its players sending nothing. The relay runs
  in the test's process, `deep_relay::relay::serve` on a thread the test marks, and its whole loop (reads, `forward`,
  writes) runs on that thread. The copies are `deep_relay::macos::Connection`s over TLS with a throwaway authority and
  certificate for 127.0.0.1 made by `openssl`, as `tests/acceptance/309` makes them. A counting allocator counts each
  allocation of at least one frame's 65,536 B made on the relay's thread alone. Warm-up: the first frame goes uncounted,
  as each connection's WebSocket write buffer grows to hold a frame then; the count covers the second frame, from its
  send until each of the seven holds it. At most one passes: the frame as it is read. On the base run the count is
  seven, one copy a recipient, the read itself reusing the buffer the first frame warmed: the issue's "seven more"
  read as seven beyond the frame as read. A TLS record is at most 16 KiB
  and its overhead, so the bytes each recipient's TLS session encrypts on any program never reach the count. Each of
  the seven must hold exactly the two frames sent, byte for byte, player 0 none, and the other match's players none; a
  failure names the player.
- **AC5's comparison.** `media-soak`'s peak and instructions retired against the merge base are the budget window's
  (docs/parallel-proof.md, section 12a, judged by `scripts/benchmark.mjs`'s `judgeTask`: 20 alternated rounds a side,
  peak bytes against the merge base's at the task's margin, instructions retired by the paired sign-flip tests at 2%),
  and the window proves a criterion its task names. The test holds the task to naming `#2663.d5ea6402` in its
  `criteria` and keeping the merge base's command, margin and limits, with `validateBudgets` passing against the merge
  base's budgets. "No higher" is read as the window's comparison at the task's frozen margin of 0.5.

## Not here

- No lane file: nothing here is timed, and each binary reads only its own process's memory and allocations.
- The base run's readings, AC1 to AC5, are in `BASE-FAILURE.txt`.
