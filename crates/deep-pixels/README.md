# deep-pixels

## What it is for

The one place the workspace decodes, encodes and holds pictures (issue #4370): image@0.25's buffers, PNG and JPEG decoders, PNG and baseline JPEG encoders, orientation and the few image operations the crates use, ported onto png and zune-jpeg alone so every decode and encode keeps image@0.25's bytes. Crates key it as `image` (#4454). The `shell` feature converts to and from deep-shell's image frames, and from its screenshots.

## Where new code goes

`src/buffer.rs` the pixel buffers, `src/dynamic.rs` a decoded picture and its casts, `src/reader.rs` the format guess, limits and decoder, `src/codecs/` the PNG and JPEG codecs, `src/imageops.rs` crops, turns and overlays, `src/shell.rs` the deep-shell conversions.

## What it may import

bytemuck, png, zune-core and zune-jpeg; deep-shell only behind the `shell` feature, in `src/shell.rs`. No other workspace crate.

## Deviations

Ported from image-rs/image 0.25.10 under Apache-2.0; the notice is in `src/lib.rs`. The JPEG encoder's forward DCT is image's translation of IJG libjpeg 9a's jfdctint.c and carries IJG's notice in `src/codecs/jpeg/transform.rs`.
