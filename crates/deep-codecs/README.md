# deep-codecs

## What it is for

The decode worker and the encode tool (#498; canvas primitives: Decode worker, Export: encode job). The decode worker is the trusted ring's host for the codecs seam: every probe, decode and proxy runs in it, a process of its own that enters a sandbox with no network and no camera or microphone before it reads a file, holds files to its caps, and refuses a file that points elsewhere (a playlist, a movie's external data reference) without opening it. It never encodes. The encode tool is another process, which runs the platform's encoder and names itself in an export's record.

A binary that links the crate starts each helper as a copy of itself with the argument `decode-worker` or `encode-tool` and hands that process to `serve`; `Helper` is the side that starts one and asks it jobs.

## Where new code goes

- `src/lib.rs`: caps, the planted wrong programs, probing, decoding, proxies, the encode job and its MP4 muxer, `serve` and `Helper`.
- `src/pipe.rs`: the helpers' framing, a JSON line then the raw bytes it names, and `Helper::feed`, `hear` and `take` (#157); `send` and `hear_within`, an encode job's open asked without waiting and heard later (#518).
- `src/stream.rs`: the decode worker's `stream` op: a delivery's boxes, edits, times and sound, then each frame's luma or BGRA in presentation order (#157).
- `src/mp4.rs`: the ISO base media file format: sample tables, edit lists read as FFmpeg reads them, sample entries, color boxes, data references, and a file's top-level boxes read without its samples. A sample, chunk or run count that its box's bytes or the file's bytes can't back sizes no table: the movie keeps the box, the count and what the bytes back, and a probe or a stream of it is refused `count_unbacked`; the live view's worker ends on it, printing the refusal (#2044).
- `src/color.rs`: the H.264 SPS's video signal, the written rule for untagged color, RGB conversion by the probe's matrix and range, the export's fixed-point NV12 and the colour probe pattern.
- `src/wav.rs`: our own WAVE reader.
- `src/audio.rs`: our own audio decoders (#503): a file's container by its first bytes, one track of packets, each
  listed codec's decoder (PCM, MP3, AAC-LC and HE-AAC, ALAC, FLAC, Opus, Vorbis), the encoder's delay and padding
  trimmed as FFmpeg trims them, integer samples to f32 as sample ÷ 2^(depth − 1), and the `unsupported_codec`
  refusal naming any other codec as ffprobe names it. MP4 audio is read by `mp4.rs` and decoded here, whole or
  streamed.
- `src/sound.rs`: a sound file as a web player holds it (#294): WAV and AIFF PCM as their own bytes, FLAC as integers at
  its depth, Opus as floats, and nothing else; the decode worker's `decode` with `held: true` answers its shape and
  bytes without writing it, and the player's sound module decodes with the same code.
- `src/flac.rs`: our own FLAC decoder, every FLAC file's: STREAMINFO and frames, samples in i64 so a 32-bit
  stream's 33-bit side channel is exact, and a score stem's loop points from its Vorbis comment (#154).
- `src/chunks.rs`: AIFF, AIFF-C and CAF by their chunks; ASF only to name its codec. `src/ogg.rs`: Ogg's pages, a
  chain's links and the granules Vorbis and Opus end by. `src/mkv.rs`: Matroska and WebM's first audio track and its
  DiscardPadding; their first video track (#3464) as a movie of that one track, each frame at its block's own
  timestamp and key by its block, VP9 alone decoded and any other video codec refused naming it, and an element whose
  size runs past its parent's end refused `size_past_end`, naming it, before anything is sized from it; a
  sound-only file reads as its sound, as before.
- `src/vp9.rs`: a VP9 key frame's uncompressed header, read for the `vpcC` box VideoToolbox opens a VP9 session with
  (#3464), since a WebM's VP9 track needn't carry one. VP9, like AV1, decodes through the platform's supplemental
  decoder where it has one; elsewhere a VP9 decode is refused `unsupported_codec`, naming `vp9`.
- `src/mov.rs`: the header-first MP4 and QuickTime writer for exports: video, float PCM or AAC, timecode (#501); `head` before streamed samples, `moov` after a part's (#157).
- `src/surface.rs`: an export's ring of GPU surface slots handed once to an encode tool's process: on macOS, IOSurfaces in one Mach message through a name the export checks in, then read or written in place (#518).
- `src/export.rs`: the encode tool's export jobs: `export.part`, `export.join`, `export.png` (#501), their frames from files or over the pipe (#157).
- `src/catalog.rs`: the `catalog` job (#194), a catalog's table files packed into table.layout@1 by `deep-catalog`, the one job that names no single path.
- `src/apple.rs`: the macOS backend: VideoToolbox decode, AudioToolbox AAC encode, the sandbox.
- `src/apple/encoder.rs`: the streaming VideoToolbox encoder (H.264, HEVC, ProRes 4444) fed a frame at a time from its own pool (#157).
- `src/apple/decoder.rs`: the stream op's asynchronous VideoToolbox decoder, pictures in the decoder's own format (#157).
- Another platform's backend goes in its own file beside `apple.rs`, chosen by `cfg`.
- Tests: the acceptance tests in tests/acceptance/498/decode drive the crate through `deep-show run`.

## What it may import

serde_json, sha2 and image; libc on macOS. Platform frameworks are linked by name and called through their C interfaces. Of DeepBuild's crates it links three: `deep-canvas-cells`, whose emulator converts a terminal recording at import (#1967), `deep-catalog`, the data module's catalog probe and the CSV reader the table probe shares (#194), and `deep-hdr`, the HDR decoder its probe, decode and environment transcode run (#1635); no other: the canvas, the media module and the app reach it only through a helper process.

The audio decoders (#503) are pure Rust, so the web player can build the same ones for wasm32: symphonia (only its
MP3, Vorbis and ALAC decoders), rusty_aac (AAC-LC and HE-AAC v1 and v2) and opuscule (Opus, a port of the reference
decoder's float form with no code written for one processor, built without std so its math runs through the pure-Rust
libm, which also scales Opus's output gain, so the decode worker and the web player give the same samples, #294);
FLAC is our own (`src/flac.rs`). The containers are read here. No platform decoder reads a listed audio
format.

## Deviations

- A Matroska or WebM file with a video track reads as that track alone (#3464): its sound, if any, isn't read, and
  one whose video is in a codec other than VP9 is refused naming it, where the merge base read its sound.
- HEVC's own colour description (its SPS VUI) isn't read; an HEVC stream's color comes from its `colr` box, else the untagged rule.
- A proxy is raw I420 frames after a one-line header, every frame whole, so the worker makes one without an encoder.
- Audio (#503): a file with video keeps an audio stream in an unlisted codec in its probe, marked `refused`, and
  its decode refuses that stream alone; a file with no video is refused whole. Opus of more than two channels
  (channel mapping family 1) isn't decoded. CAF's ALAC keeps the packet table's valid frames, where FFmpeg also
  drops the last packet's remainder a second time. MP3 inside a WAVE file is refused naming `mp3`. An MP3 file's
  frames end at the first bytes that aren't one (FFmpeg resyncs past them). Vorbis inverse coupling reads a magnitude
  of +0.0 as positive, as FFmpeg's arm64 (NEON) kernel does and the specification's `M > 0` doesn't; an
  FFmpeg-encoded stereo stream reaches it (`vendor/symphonia-codec-vorbis`).
- H.264 and HEVC sessions run in real time: otherwise the hardware encoder's bytes change with the load other sessions put on it, and equal frames would not give equal parts.
