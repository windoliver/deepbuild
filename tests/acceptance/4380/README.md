# Acceptance tests for #4380: a pure-Rust KTX2 transcoder, Linux and Windows codec seams, a SIMD reverb with binary checkpoints

Written blind from issue #4380's body, the design sections it links and the base commit `6db2698b7` ("Merge pull
request #4692"), by a job that saw no implementation; none existed. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

- Issue #4380's body (scope, four acceptance criteria, proof line). Not its comments.
- `node scripts/design-section.mjs --issue 4380`: technical design, The media module; canvas primitives, Decode worker
  and Material: texture maps (a KTX2 map transcoded once in the decode worker, chosen by role: BC7 or ASTC in sRGB for
  color, BC5 or linear ASTC for a normal map, BC4 or linear ASTC for one channel; w × h × 1 B × 1.33 per map in BC7,
  BC5 or ASTC 4×4, 0.5 B in BC4).
- At the base: `crates/deep-codecs` (`src/maps.rs`: `ready`, `Role`, `Blocks`, `Ready`, `TRANSCODER`; `src/lib.rs`:
  `run`, `Caps`, `Planted`, the `probe`, `decode` and `encode` jobs, `time` and the planted `probe_rounds_to_flicks`;
  `src/apple.rs`; `Cargo.toml`), `crates/deep-canvas-media/src/reverb.rs` (`State::to_json`, `from_json`,
  `without_tail`, `Reverb::process`) and `src/module.rs`, `Cargo.lock`, `scripts/proof-change.mjs` (`criterionId`),
  and the suites `tests/acceptance/423`, `499`, `498`, `157`, `1040` (how they drive the decode worker, their planted
  twins, the reverb seek and checkpoint tests, the Linux container leg of `503`).

## The surface under test

Each criterion runs on the smallest real surface: three small Rust tools in `tool/`, each built from a manifest the
helpers write under `target/acceptance/4380/<tool>/` (its own workspace and target folder, the tree's `Cargo.lock` as
its starting lock), `cargo build --release`, under `node scripts/throttle.mjs build`.

| Tool | Depends on | What an implementation must keep or provide |
| --- | --- | --- |
| `tool/maps.rs` | `deep-codecs` (this tree), `basisu_c_sys =0.9.1` with `extra` and `encoder` (the C++ reference transcoder, a test-only dependency of the tool, never of the tree), `texture2ddecoder =0.1.2` (block decoder) | `deep_codecs::maps::ready(data, Role, cutoff, Blocks, gamma) -> Result<Ready, String>`, `Role::read`, `Blocks::{Bc, Astc, None}`, `Ready { format, size, mips, data, .. }` and `Ready::bytes()`, as at the base. Planted transcoders chosen by the environment variable `DEEP_CODECS_PLANT`: `transcoder_drops_mips` and `transcoder_swaps_normal_channels`. |
| `tool/reverb.rs` (+ `tool/base_reverb.rs`, the base's `reverb.rs` with its comments taken out, the speed and size baseline) | `deep-canvas-media`, `deep-canvas`, `serde_json` | `deep_canvas_media::reverb::{Reverb, Spec, State}` as at the base (`Reverb::new(spec, rate)`, `process(&mut [f32])`, `pub state`, `State: Clone`, `State::without_tail`, `State::to_json`, `State::from_json`), plus `State::to_bytes(&self) -> Vec<u8>` and `State::from_bytes(&[u8]) -> Option<State>`. |
| `tool/codec.rs` | `deep-codecs` | `deep_codecs::{run, Caps, Planted}` as at the base: one job per stdin line, one reply per stdout line. The probe's `asset.decoder.name` names the backend (VA-API, Vulkan Video, Media Foundation or rav1d); `decode` writes `{decoded: {streams: [{type: "video", frames: [{pts: [n, d], file}]}]}}` with I420 `.yuv` frames; `encode` takes `{frames, pts, timescale, size, out}` and answers `{encoder, sha256}` or `{error}`. |

## Criteria

| Criterion | ID | Tests | Planted twin / wrong program |
| --- | --- | --- | --- |
| AC1 `basisu_c_sys` and its `cc` build gone from `Cargo.lock` | `#4380.e3cfe177` | `lockfile.test.ts`: no package `basisu_c_sys` and no `basisu_wasm_libcxx` (its wasm libc++ vendor) in `Cargo.lock`; no package of deep-codecs's closure in `Cargo.lock` that depends on `cc` and is the transcoder's (named like `basis`); no `basisu_c_sys` line in `crates/deep-codecs/Cargo.toml`. A pure-Rust transcoder crate of any name, with no `cc`, passes. (Redrafted blind at the coordinator's dispute: the first draft failed any package named like `basis` and any `basisu` manifest line, broader than the criterion.) | the base commit's `Cargo.lock` and manifest (read with `git show 6db2698b7:…`) fail the same check, naming `basisu_c_sys` |
| AC2 pure-Rust KTX2 transcoder: valid chains, PSNR ≥ 40 dB, ≥ 1.5× speed, ASTC 4×4 VRAM cut | `#4380.350422fe` | `ktx2.test.ts`: 6 fixtures (UASTC and ETC1S; color sRGB, normal map, one channel; 128 px with full mips) through `ready` to `bc7-rgba-unorm-srgb`, `bc5-rg-unorm`, `bc4-r-unorm`, `astc-4x4-unorm-srgb`, `astc-4x4-unorm`; each chain's level count and byte length whole; each level decoded (`texture2ddecoder`) and held to ≥ 40 dB PSNR against the base's decode of the same file to the same format through the C++ reference transcoder (RGBA for color, RG for a normal map, R for one channel); the ASTC color chain at most half the RGBA8 chain's bytes. Speed: p50 of 7 runs on 1,024 px maps, every case, our sum against the reference's, ≥ 1.5× | `DEEP_CODECS_PLANT=transcoder_drops_mips` fails naming a dropped mip level; `DEEP_CODECS_PLANT=transcoder_swaps_normal_channels` fails a normal map under 40 dB |
| AC3 Linux and Windows decode/encode through VA-API / Media Foundation or rav1d, exact PTS, no FFmpeg | `#4380.b2f69318` | `codecs.test.ts`: in a local `rust` image of the toolchain's channel under Docker, `tool/codec.rs` decodes `fixtures/av1-64.mp4` (AV1, 12 frames, timescale 1009, so times aren't whole flicks) with every frame's `pts` equal to the container's as an exact rational and the decoder named; the decoded frames encode and decode back at the same times; on Windows the same through Media Foundation or rav1d; `Cargo.lock` names no FFmpeg binding and the Linux build links no `libav*` | the decode worker's planted `probe_rounds_to_flicks` fails the same decode, frame by frame |
| AC4 ≥ 4× p50 reverb, checkpoint ≥ 10× smaller and ≥ 20× faster, bit-exact, no JSON number arrays | `#4380.b430fd10` | `reverb.test.ts`: 600 s of 48 kHz stereo (8 s noise bursts every 20 s) through `Reverb::process` in 1,024-frame blocks against the base's scalar reverb, 5 runs each: p50 ≥ 4×, every run bit-identical, within 1e-3 relative RMS of the scalar output. A checkpoint at 10 s: `to_bytes`/`from_bytes` and `to_json`/`from_json` each play on 5 s bit for bit as playing straight through, `to_json` holds no array of numbers, and `to_bytes` is ≥ 10× smaller and saving and restoring each ≥ 20× faster (p50 of 21) than the base's JSON | a restore from `without_tail()`'s bytes fails, naming the first sample that differs from playing straight through |

Readings: the PSNR per level, the transcode and reverb timings and the checkpoint sizes are printed with the machine's
load (`os.loadavg`). Timings are best effort under load: one reading, no timed grant.

Deviation to know: the issue says ASTC 4×4 cuts VRAM "by ~50%" against RGBA8; the format is 1 B a texel against 4 B,
a 75% cut. The test holds the cut to at least 50% and prints the reading.

## Fixtures and how they were made

- `fixtures/{uastc,etc1s}-{color,normal,single}.ktx2`: made at the base commit by
  `tool/maps.rs fixture <codec> <role> 128 <ktx2>`, built against the base tree, with the C++ reference transcoder
  0.9.1's encoder (quality 75, effort 2, mips generated clamped; UASTC with Zstandard supercompression; color in sRGB,
  the others linear) from the test images `image()` draws (a normal map's x and y are different waves, so a swap shows).
- `fixtures/<codec>-<role>-<bc|astc>.reference.rgba.gz`: the reference decodes, made at the base commit: the base
  tree's `maps::ready` (which transcodes through the C++ reference transcoder; for a normal map whose y is in green it
  decodes through it and packs BC5 itself, as the base does) to each case's format, every level decoded by
  `tool/maps.rs decode` with `texture2ddecoder`, RGBA8 largest level first, gzipped. Held against themselves at the
  base every level reads infinite PSNR. A first draft compared against the reference's RGBA32 decode instead; the
  reference's own BC and ASTC transcodes read 25 to 39 dB on some small levels that way, so it was the wrong reference.
  The fixtures stay valid after the dependency leaves the tree: the comparison reads them; only the speed test needs
  the C++ reference transcoder again, through the tool's own dependency.
- `fixtures/av1-64.mp4` and `av1-64.json`: the command and the times are in the JSON (read back with ffprobe).

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH node node_modules/vitest/vitest.mjs run --root tests/acceptance/4380 --testTimeout=3600000
```

The tools fetch `basisu_c_sys 0.9.1` and `texture2ddecoder 0.1.2` from crates.io on first build (a build that can't is
`BLOCKED`). The Linux leg needs Docker with a local `rust` image of the toolchain's channel in Docker's own architecture
(`docker pull rust:<channel>-slim-bookworm`; the suite pulls nothing and never emulates another architecture), and
keeps its build in `target/acceptance/4380/linux/`. The Windows leg runs only on
Windows and is `BLOCKED` elsewhere. A Linux encode that fails in a container with no `/dev/dri` render node is
`BLOCKED`, naming it.

`BASE-FAILURE.txt` records the run at the base.
