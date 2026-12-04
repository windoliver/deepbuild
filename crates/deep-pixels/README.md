# deep-pixels

## What it is for

The one place the workspace decodes, encodes and holds pictures (issue #4370): image@0.25's buffers, PNG and JPEG decoders, PNG encoder, orientation and the few image operations the crates use, ported onto png and zune-jpeg alone so every decode keeps image@0.25's pixels. The `image` feature converts to and from the gpui crate's own picture types and encodes a JPEG through it.

## Where new code goes

`src/buffer.rs` the pixel buffers, `src/dynamic.rs` a decoded picture and its casts, `src/reader.rs` the format guess, limits and decoder, `src/codecs/` the PNG and JPEG codecs, `src/imageops.rs` crops, turns and overlays, `src/gpui.rs` the gpui conversions.

## What it may import

bytemuck, png, zune-core and zune-jpeg; image@0.25 only behind the `image` feature, in `src/gpui.rs`. No workspace crate.

## Deviations

Ported from image-rs/image 0.25.10 under Apache-2.0; the notice is in `src/lib.rs`.
