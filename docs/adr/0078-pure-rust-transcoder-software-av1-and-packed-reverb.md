# 0078: A pure-Rust map transcoder, software AV1 off macOS, and a packed reverb

Status: accepted (#4380).

## Decision

- The decode worker transcodes KTX2 maps with `basisu` 0.1.0, a pure-Rust port of the reference transcoder that
  gives the same bytes for every source and target. It is pinned exactly because `maps.rs` uses four of its public
  modules (`ktx2`, `dispatch`, `uastc::bc3_bc5` and `etc::block`), outside its stable surface. With them it splits a
  UASTC level's block rows into one band per core, and inflates Zstandard levels with `ruzstd` at the version that
  crate uses; each band starts on its own thread as soon as its blocks are inflated, so the serial inflate and the
  transcode overlap.
  ETC1S levels go through the crate's own per-level entry, one level per thread. A normal map that keeps y in green
  goes to BC5 from red and green: per block from UASTC, and from ETC1S through its ETC1 blocks, each channel's four
  values encoded once and their picks spread over the block. `basisu`'s own ETC1S-to-BC4 table reads under 40 dB on
  small levels, so it isn't used. A map that isn't one 2D image (layers, cube faces or video frames) is refused.
- The web player's meshopt C++ took its `operator new` and `delete` from the libc++ the C++ transcoder vendored. On
  wasm32 the 3D renderer now defines those two over Rust's allocator, with the size kept in a 16-byte head.
- Off macOS, the decode worker decodes AV1 with `rav1d` (no assembly features, so it builds without nasm on every
  target), and the encode job encodes AV1 with `rav1e`. Both are pure Rust. The encode job muxes the samples with the
  same writer as the macOS H.264 path, which keeps each frame's own duration, so every time reads back exactly. On
  wasm32 neither is built.
- The reverb runs its sixteen combs four at a time with `wide`'s `f32x4`. Each sample's sum, its feedback and #4399's
  flush use the same operations in the same order as the frame-by-frame form, so the output and the state are
  bit-identical to it, and a packed state with a non-finite sample or store is refused.
  A run is at most 128 frames and never longer than the shortest delay line.
- The reverb's state is packed into little-endian bytes: counts, then per line its length, read position, store and
  samples. In the kit's JSON it is a base64 string, so it holds no number arrays and every f32 reads back bit for bit.

## Readings and what falls short

- At 1,024 px, p50 of 7 runs under a load of 28: UASTC to BC7, BC5, BC4 and ASTC 4×4 at 1.44 to 2.26 times the
  reference's speed, ETC1S at 0.88 to 1.36 times (its Huffman decode runs in series inside a level), and 1.62 times
  over every case together.
- The reverb's comb stage is near the floor of the four-wide form: 3.2 times the base's scalar reverb, measured under a
  load of 76, and 3.1 times by CPU time (0.66 s against 0.21 s for ten minutes). Folding the damping into the feedback
  and running the four allpasses in one pass reached 3.5 times, at the cost of bit-identity with the frame-by-frame
  form, so it isn't kept. What remains is the 4 × 4 transposes between line-major delay lines and lane-per-line
  feedback; removing them needs interleaved loads and stores (`ld4`, `st4`) or wider vectors, which `wide` doesn't
  offer and the canvas lint's ban on `unsafe` and the `arch` module rules out.
- #4399 then flushed every comb store and write under 1e-20 to zero, sample by sample. The four-wide comb keeps that
  flush bit for bit, but it puts an absolute value, a compare and a select inside each lane's feedback chain, and four
  vector chains can't hide that latency the way the scalar form's sixteen chains do: by CPU time the reverb took
  0.54 to 0.64 s for ten minutes against the unflushed base's 0.58 to 0.69 s, about 1.1 times.
- So each block of four frames now runs without the flush and keeps the smallest magnitude it wrote, off the feedback
  chain. Only when that is under 1e-20, and replaying the block shows the flush would change a bit, does the block run
  again from its starting stores with the flush. The output stays bit-identical to the frame-by-frame form, and a
  tail decaying through the flush is tested against it. By CPU time under a load of 272 that reads 2.0 times the base
  (0.38 s against 0.76 s); the same loop with no flush at all reads 3.2 times. The loop is throughput-bound, a
  quarter of its work in the flush check and a quarter in the transposes, so 4 times can't be reached bit-identically:
  the owner lowered #4380's speed target to 1.5 times on 2026-12-04.
- The packed state is 5.8 times smaller than the JSON it replaces. Lossless packing of the samples (deflate, LZMA,
  byte shuffles) reaches about 7 times, so a bit-exact checkpoint can't be 10 times smaller. The owner lowered #4380's
  target to 5 times on 2026-12-04.
