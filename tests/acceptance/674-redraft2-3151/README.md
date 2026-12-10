# #674 AC3 on render-back: an image without `sampling` draws as on the base commit

A blind redraft of one criterion of #674 (an image's `sampling` drawn as written on every path that draws R1's marks), for one of its paths.

## The criterion

> An image without `sampling` draws byte for byte as it does on the base commit, on every path.

This folder covers one path: render-back, a `deep_show` call through `deep-show run` with `include: ["pixels"]` and a `size`, whose snapshot PNG lands in the evidence store. The window's GPU path and the upstream renderer's CPU raster are other drafts' paths.

## Base commit

`14e7fcca3c7d1ea872df36117485e616da5a9923`. The goldens in `cases.json` were made there.

## What was read

- Issue #674's title and body.
- `docs/canvas-primitives.md`: "Conventions every primitive uses", "Item and kind", "Render-back" and "Image `image@1`"; `docs/technical-design.md`: "The canvas core" and "2D marks and paint".
- `AGENTS.md`, `GLOSSARY.md`, and "A suite's own lane file" in `docs/parallel-proof.md`.
- `crates/deep-show/src/` at the base, for the call and reply shapes only: a scenario line's `evidence`, `sessions`, `panels`, `docs` and `calls`, a `deep_show` call's `session`, `doc`, `document`, `include` and `size`, the reply's `outcome`, `issues` and `snapshots[].sha256`, and the store's `<first 2 hex>/<other 62 hex>` layout an image's asset is read from.
- To plant the wrong program only: the sampler render-back hands an image's mark (`sampler` in `crates/deep-marks-vello/src/lib.rs`). No expected value comes from source code; every expected pixel is what the base commit drew.

## Files

- `cases.json`: each document beside the pictures it draws, the snapshot size it is asked for, and its golden, the base commit's snapshot as base64 PNG. Two groups, one per test.
- `render-back.mjs`: builds `deep-show`, writes each picture as an RGBA PNG into a fresh evidence store by its SHA-256, plays every case's `deep_show` call in one `deep-show run`, reads each snapshot back from the store, and finds the first pixel that differs from a golden.
- `image-without-sampling.test.mjs`: the two tests.
- `make-goldens.mjs`: the generator. It refuses a case the base commit doesn't present cleanly, or whose snapshot holds fewer than three colors, and writes each golden into its case in `cases.json`.
- `lane.json`: runs the folder alone, since it builds `deep-show` into the checkout's `target/`.
- `BASE-RUN.txt`, `TWINS-RUN.txt`: the runs at the base and on the planted wrong program.

## The tests

1. An image without sampling drawn larger than its pixels, under each fit and a crop: the issue's 4 x 4 checker of single black and white texels filled into a box at a fractional place; a 3 x 2 picture under `contain`, `cover`, `fill` and `none` (the last at a half-pixel place); a 3 x 2 crop of a 6 x 4 grid covering a box it overflows.
2. An image without sampling drawn translucent, below half its size or at twice the document size: a 2 x 2 picture whose texels are opaque, half, clear and a quarter, at `opacity` 0.6; a 16 x 8 picture drawn at about 1/2, 1/3 and 1/5 of its size, so its smaller levels draw; the 3 x 2 picture contained on a 32 x 24 board snapshotted at 64 x 48 px.

Each test reads every snapshot's RGBA and fails at the first pixel that differs from its golden, naming the case, the pixel and both values. A reply that carries an error or isn't presented fails first.

## How to run

```sh
node scripts/throttle.mjs test --wait 30 -- node --test tests/acceptance/674-redraft2-3151/image-without-sampling.test.mjs
```

The test builds `deep-show` itself (`cargo build --locked -p deep-show --bin deep-show`, into `CARGO_TARGET_DIR` when set, else the checkout's `target/`).

The goldens were made at the base commit with:

```sh
DEEP_LEASE_WAIT=60 scripts/lease node tests/acceptance/674-redraft2-3151/make-goldens.mjs
```

## The planted wrong program

`sampler` in `crates/deep-marks-vello/src/lib.rs` maps `ImageSampling::Linear` to `ImageQuality::Low`, so an image without `sampling` draws nearest: a renderer that changed how such an image is drawn. Both tests fail on it at the pixel comparison, each at its first case, naming the first pixel that differs (`TWINS-RUN.txt`): `checker_fill_at_a_fractional_box` at pixel (10, 3), rgba(64,64,64,255) where the base drew rgba(72,72,72,255), and `translucent_texels_at_opacity_0_6` at pixel (12, 4), rgba(255,178,178,255) where the base drew rgba(254,179,179,255). The edit was made in this worktree, rebuilt, run and reverted.

## Choices the issue and design left open

- "Byte for byte" is read as the snapshot's decoded RGBA bytes, every pixel, not the PNG file's bytes, so a change in how a PNG is encoded isn't read as a change in drawing.
- The documents use only what an image without `sampling` carries in the design (`asset`, `box`, every `fit`, `crop`, `opacity`, `alt`), at fractional places and scales, above and below 1:1, with translucent texels, and one snapshot at twice the document's size; `anchors` and an item's `adjust` and `at` are left out.
- The pictures are written as texels in `cases.json` and encoded as RGBA PNGs by the helper, so the stored asset is made the same way at the base and later.
- One `deep-show run` draws each group's documents, each its own `doc` on its own panel, from one agent session's `deep_show` calls; the base refuses a call bound to no session (`no_session`).
