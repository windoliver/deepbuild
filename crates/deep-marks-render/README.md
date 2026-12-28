# deep-marks-render

## What it is for

The binary `deep-canvas-render`, the proof surface for the line's 2D marks (#391): a document's view drawn headless with deep-shell's offscreen renderer only when the frame clock arms a frame, with path, text and writer-layer caches. #392 adds `check`, `look`, status marks and stale bound values; #373 adds `raster` and `geometry` on every platform, R2's 2D marks drawn by Vello CPU. The acceptance suites in tests/acceptance/391, 392, 373 and 381 drive it.

The [strip renderer](src/gpu.rs) also runs as a library. It cuts marks into strips on the CPU and draws them with [the shader](src/strips.wgsl). The [group compositor](../deep-groups-render/src/groups.rs) and [GPU scenarios](../deep-gpu-layer/src/marks2d.rs) call it on their device.

## Where new code goes

- `src/main.rs`: subcommands, request parsing and the `planted` values.
- `src/macos.rs`: the deep-shell view and its session caches (macOS only).
- `src/gpu.rs`, `src/strips.rs` and `src/strips.wgsl`: the strip renderer. `Vello2d::draw_parts` draws marks that stay apart in one pass and touches only the tiles they cover. `src/grid_gpu.rs`: a regular grid of cells as one instanced draw.
- `src/raster.rs`: `raster` and `geometry` through deep-marks-vello. `src/status.rs`: where status marks and the legend go, shared by both renderers. `src/asset.rs`: assets read from the content-addressed store by sha256.
- Tests: `tests/*.rs` drive the built binary; the offscreen window tests are macOS only.
- Vello drawing both CPU renderers share goes in deep-marks-vello; mark logic in deep-canvas-marks.

## What it may import

This binary uses the canvas crates, deep-marks-vello, deep-text and deep-fonts. deep-shell provides the headless context and paints marks and labels, and deep-gpu supplies the device for the strip renderer (#4368). Pictures use deep-images and deep-pixels. On macOS deep-codecs supplies video frames (#499). The canvas text rules in `scripts/text-lint.mjs` apply here.

## Deviations

- `tests/no_alloc.rs`: the per-frame allocation count for deep-canvas-motion lives here, beside the frame loop that calls it, because a counting allocator needs `unsafe`, which the canvas crates' lint refuses.
