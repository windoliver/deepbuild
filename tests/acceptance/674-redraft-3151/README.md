# #674 AC3 on render-back: an image without `sampling` draws as it did on the base commit

A blind redraft of one path of #674's third acceptance criterion:

> An image without `sampling` draws byte for byte as it does on the base commit, on every path.

This folder covers render-back only: a `deep_show` call through `deep-show run` that asks for pixels (`include: ["pixels"]` with a `size`), whose snapshot PNG lands in the evidence store. The app's window path and the CPU raster path #674 names are other drafts' paths.

Base commit: `14e7fcca3c7d1ea872df36117485e616da5a9923`.

## What was read

- #674's title and body.
- `docs/canvas-primitives.md`: Conventions every primitive uses, Item and kind, Render-back, Image `image@1`.
- `docs/technical-design.md`: The canvas core, 2D marks and paint.
- `AGENTS.md`, `GLOSSARY.md`, and "A suite's own lane file" in `docs/parallel-proof.md`.
- `crates/deep-show/src/` at the base, only for the request and reply shapes and where a snapshot lands (`<store>/<first 2 hex>/<other 62 hex>`).
- To plant the wrong program, the line of the CPU painter that picks an image mark's sampler (`crates/deep-marks-raster/src/lib.rs`); no expected value comes from it.

## Files

- `image-without-sampling.test.mjs`: one test per render size. Each renders the board through render-back and compares every RGBA byte of the snapshot with the golden; a difference names the first pixel, what it drew, what the base drew and the images whose box holds it.
- `images.mjs`: the four pictures (made as PNGs in code), the board of ten `image@1` items that name no `sampling`, and the two render sizes with their goldens.
- `png.mjs`: writes an 8-bit RGBA PNG with stored deflate blocks, so an asset's hash never depends on a zlib build, and reads one back.
- `render-back.mjs`: builds `deep-show` into the checkout's `target/` under `scripts/lease`, and runs one `deep_show` call through `deep-show run` with a fresh evidence store and HOME.
- `make-goldens.mjs`: the generator that made `goldens/` at the base commit.
- `goldens/board-at-1x.png`, `goldens/board-at-2.5x.png`: the base commit's snapshots.
- `lane.json`: runs the folder alone, since it builds and runs the binary.
- `BASE-RUN.txt`: the suite passing at the base commit.
- `TWINS-RUN.txt`: the suite failing on the planted wrong program.

## How to run

From the repository root, with cargo on PATH, build first under a build grant, so the tests' own build is a no-op:

```
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build -p deep-show --bin deep-show
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/674-redraft-3151/
```

The call carries one agent session, a panel and a doc ID bound to it, since render-back refuses a call bound to no session (`no_session`).

The goldens were made at the base commit with:

```
node scripts/throttle.mjs test --wait 60 -- node tests/acceptance/674-redraft-3151/make-goldens.mjs
```

## The planted wrong program

The CPU painter draws an image that names no `sampling`, which the design defaults to `linear`, with the cubic sampler: in `crates/deep-marks-raster/src/lib.rs`, the image mark's `..sampler(*sampling)` became a match that turns `Linear` into `Cubic` and keeps the others. Both tests fail on it at the pixel comparison, each naming its first differing pixel under `checker_fill`; `TWINS-RUN.txt` holds the diff and the run. The edit was reverted before the commit.

## Choices the issue and design left open

- What the board holds. Every field `image@1` takes besides `sampling`, so a change to how any such image draws shows: each `fit` (`fill`, `contain`, `cover`, `none`, and `contain` as the default), a `crop`, an `opacity` of 0.5 over another image, `anchors`, a box off the pixel grid, the criterion's own 4 × 4 black and white checker scaled up 4× into 16 × 16 as AC1 draws it, and a 64 × 48 picture drawn at a quarter of its size and at 0.625 of it, below and above the half size where the design mipmaps. One picture has straight alpha at 0, 64, 128 and 255.
- Two render sizes: the document's own 160 × 96 and 400 × 240, a non-whole device scale of 2.5, so the samplers' filtering shows at fractional positions.
- "Byte for byte" is read as every RGBA byte of the snapshot's pixels and its size; the PNG's own encoding is not part of what draws.
- The tests build `deep-show` themselves, so they always judge the checkout they run in.
- Each golden is named in `images.mjs`'s `renders`, beside the board and the size that make it; a failure names the pixel and the images whose box holds it.
