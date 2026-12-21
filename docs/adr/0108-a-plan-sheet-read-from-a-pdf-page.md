# 0108: a plan sheet read from a PDF page

Decisions in `crates/deep-canvas-scene3d/src/building/pdf.rs`, `building/plan.rs` and `spec/building.rs`, from #5882.

- **The reader is the crate's own.** Objects are found by their `n g obj` headers, and the last of a number wins, as an incremental update leaves it. The page tree is walked in order. A page's content streams, Flate without a predictor or plain, run through PDF's vector operators only.
- **What it can't draw is refused.** A page that paints text, images, shadings, patterns or graphics state dictionaries reads as an error naming `image`, never drawn without them. Strings read as null, since nothing drawn reads one. Arrays and dictionaries nested past 32 and non-finite numbers refuse the file.
- **The same bytes, page and dpi give the same raster everywhere.** vello_cpu draws at its fallback level with the f32 pipeline, as `overlay` draws, onto white.
- **The dpi sets only the raster's size.** `page` counts from 1. The sheet's scale still comes from `calibrate`, so a sheet read at 150 or 300 dpi measures the same. A file that isn't a PDF is read as a PNG.
