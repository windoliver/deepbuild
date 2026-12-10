# deep-hdr

## What it is for

The one decoder every HDR image is read through (issue #1635): Radiance (RGBE, flat or run-length), OpenEXR (scanline or tiled, NONE through DWAB, the first part of a multipart file), gain-map JPEG (ISO 21496-1) and HDR KTX2 (BC6H or half floats) into scene-linear RGB. The decode worker probes, decodes and transcodes with it; the renderer reads every environment with it, and a six-face cube into one equirectangular image; the canvas reads a sky with it for `sun_from`. It refuses what it can't read by a named code, checks the decoded-image cap (counted at RGB9E5's 4 B a texel) before it allocates, and holds the RGB9E5 store.

## Where new code goes

`src/lib.rs` the format guess, limits, cap and planted names; one file per format: `src/radiance.rs`, `src/openexr.rs` (with the DWA chunk guard), `src/gainmap.rs`, `src/ktx2.rs` and its BC6H block decoder `src/bc6h.rs`; `src/cube.rs` six faces into an equirectangular image; `src/store.rs` RGB9E5.

## What it may import

deep-canvas (its sRGB curve and pinned ops), exr, half, serde_json, zune-core and zune-jpeg. No other workspace crate.

## Deviations

- `src/gainmap.rs` decodes its JPEGs with zune-jpeg directly rather than through deep-pixels: the canvas reads skies through this crate, and deep-pixels would bring png and its inflate crates into the canvas's audited closure for nothing a gain map needs.
- `src/openexr.rs` refuses DWAA and DWAB when the canvas reads (`Limits::exact`): exr's inverse DCT and transfer curve run on each machine's float math, which the canvas lint forbids. The probe and the renderer read them.
- `src/bc6h.rs` carries the endpoint bit layouts of texture2ddecoder 0.1.2 under MIT or Apache-2.0; the notice is at its top.
