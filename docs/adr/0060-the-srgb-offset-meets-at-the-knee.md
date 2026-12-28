# 0060: The sRGB offset meets at the knee

Status: accepted (#1997, by the owner's choice to make the curve continuous).

- **The core's sRGB offset is 0.054_999_967_464_509_07, not IEC 61966-2-1's 0.055.** `crates/deep-canvas/src/color.rs`, `SRGB_OFFSET`, read by `srgb_encode` and `srgb_decode`. With 0.055 the power branch at the knee 0.04045 misses the linear branch's 0.04045 / 12.92 by about 3e-8, so the decode jumps there. #1997's first criterion asks decode(0.04045) to equal 0.04045 / 12.92 within 1e-12 from both branches. The offset is the root of `((0.04045 + a) / (1 + a))^2.4 = 0.04045 / 12.92`, so both branches meet at the knee. Every code's decode moves by at most 7.2e-7 of its value. The castle and surfaces fixtures draw the same hashes as with 0.055. The encode uses the same offset, so encode(decode(c)) × 255 still rounds to c for each of the 256 codes.
- **The WGSL copies keep 0.055.** The group, effect and scene3d-render shaders run on the GPU, not in these crates. #1908 gives the curve one owner.
