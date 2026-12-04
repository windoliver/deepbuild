# 0078: A pure-Rust map transcoder, software AV1 off macOS, and a packed reverb

Status: accepted (#4380).

## Decision

- The decode worker transcodes KTX2 maps with `basisu` 0.1.0, a pure-Rust port of the reference transcoder that
  gives the same bytes for every source and target. It is pinned exactly because `maps.rs` uses three of its public
  modules (`ktx2`, `dispatch` and `uastc::bc3_bc5`), outside its stable surface. With them it splits a UASTC level's
  block rows into one band per core, and inflates Zstandard levels with `ruzstd` at the version that crate uses.
  ETC1S levels go through the crate's own per-level entry, one level per thread. A UASTC normal map that keeps y in
  green goes to BC5 per block from red and green. A map that isn't one 2D image (layers, cube faces or video frames)
  is refused.
- The web player's meshopt C++ took its `operator new` and `delete` from the libc++ the C++ transcoder vendored. On
  wasm32 the 3D renderer now defines those two over Rust's allocator, with the size kept in a 16-byte head.
- Off macOS, the decode worker decodes AV1 with `rav1d` (no assembly features, so it builds without nasm on every
  target), and the encode job encodes AV1 with `rav1e`. Both are pure Rust. The encode job muxes the samples with the
  same writer as the macOS H.264 path, which keeps each frame's own duration, so every time reads back exactly. On
  wasm32 neither is built.
- The reverb runs its sixteen combs four at a time with `wide`'s `f32x4`. Each sample's sum and its feedback use the
  same operations in the same order as the frame-by-frame form, so the output and the state are bit-identical to it.
  A run is at most 128 frames and never longer than the shortest delay line.
- The reverb's state is packed into little-endian bytes: counts, then per line its length, read position, store and
  samples. In the kit's JSON it is a base64 string, so it holds no number arrays and every f32 reads back bit for bit.

## Readings and what falls short

- At 1,024 px, p50 of 7 runs under a load of 70: UASTC to BC7, BC5, BC4 and ASTC 4×4 at 1.62 to 2.12 times the
  reference's speed, ETC1S at 0.48 to 1.34 times (its codebook and Huffman decode run in series inside a level), and
  1.46 times over every case together.
- The reverb's comb stage is near the floor of the four-wide form: 3.2 times the base's scalar reverb, measured under a
  load of 76.
- The packed state is 5.8 times smaller than the JSON it replaces. Lossless packing of the samples (deflate, LZMA,
  byte shuffles) reaches about 7 times, so a bit-exact checkpoint can't be 10 times smaller. The owner lowered #4380's
  target to 5 times on 2026-12-04.
