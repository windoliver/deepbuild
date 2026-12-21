# Acceptance tests for #1372: a page at real size

A blind job wrote these from the issue, the design sections it links (Export; Films and figures on the canvas; Text `text@1`) and the base commit `ee0024e7c9`, before any implementation. They run `deep-show run` on fixtures made in code at run time, read what it writes with readers of this folder's own (`pdf.ts`, `svg.ts`, `png.ts`), and read the PDF back with a pinned macOS reader.

## What was read

- The issue: its scope, fields, acceptance criteria, proof and not-in-scope lines.
- The design: `node scripts/design-section.mjs --issue 1372`.
- The base tree: `crates/deep-show/src/export.rs` and `export/{run,page,pdf,dieline}.rs` (the `export` call, its receipt, the dieline sheets and the `art_below_dpi` refusal of #829), `crates/deep-canvas-geo` (projection, `geo_km`, #1369's furniture), `crates/deep-canvas-scene3d/src/spec.rs` (3D kinds, materials, `overlay.view@1`), `crates/deep-canvas/src/camera.rs` (the camera basis), `crates/deep-text/src/fonts.rs` (the body face), `docs/canvas-primitives.md`, and earlier suites 829, 507, 501, 169, 164, 898, 899, 1369, 1370 and 506 for the scenario shape, the receipt and refusal shapes and the taste file.

## Surfaces under test

Every choice marked † is this job's, made where neither the issue nor the design names a surface. They are all here.

- **Binary.** `deep-show run`, one scenario line in and one answer line out, as #829's suite drives it. Each file builds it with `cargo build --locked --bin deep-show` into `CARGO_TARGET_DIR` (or the checkout's `target/`), or runs `$DEEP_BIN_DIR/deep-show` when that is set.
- **The page.** † `params.page {size: "a4" | "a3" | "a2" | "letter" | [mm, mm], landscape, margin, dpi}` on a `frame@1` item, as the scope's field list spells it. The frame's `box` is the whole sheet in document u, mapped uniformly onto the sheet; `margin` (mm) insets the printable area and moves no item. Each fixture holds one page frame. In a scene document the page frame's box is the document's whole frame and the page prints that frame: the 3D view through the document's camera, then its 2D items.
- **Unit literals.** † Strings `"<decimal>mm"` and `"<decimal>pt"` stand for a length in `text@1`'s `size`, its `box.w` and `box.h`, its halo `width`, a `rect@1` box entry, an `image@1` box entry, a stroke `width` and `at.pos` entries, inside a page frame. A bare number stays document u.
- **The export call.** † `{call: "export", doc, out, target: {page: {format: "pdf" | "svg" | "png"}}, series?}`. It prints the document at t = 0. The playable page of #169 (`video.codec: "page"`) is untouched; the print page is reached only through `target.page`.
- **Output files.** † A single page writes the file `out` names. A series treats `out` as a folder and writes `page-1.<format>`, `page-2.<format>` and `page-3.<format>`, one per row in row order, and nothing else there.
- **The receipt.** † `{outcome: "exported", receipt: {pages: [{page, file, images: [{item, dpi}], elements: [{kind, item, key, inputs}]}]}}`: `page` from 1, `file` the page's file name, one `images` entry per embedded image with the item it draws and its dpi at its printed size, and for a series page one element of each kind `source`, `classes`, `map`, `legend`, `caption`, `locator` and `scale`, its `key` a string and its `inputs` an array.
- **Refusals.** † An export that would print art below the page's dpi answers an outcome other than `exported` naming the item (`item: "<ID>"`, anywhere in the reply but its prose) and a `dpi` field holding that art's dpi, as #829's `art_below_dpi` does, and writes no file.
- **Which item drew what.** † In an SVG, an element belongs to the item whose ID is the `id` of the element or of its nearest ancestor holding one. In a PDF, marked content `/Item <</ID (<item ID>)>> BDC … EMC` around an item's drawing names it.
- **map_ratio.** † A `projection@1` publishes `map_ratio`, the n of 1:n, read at the eval path `items/<projection ID>#map_ratio`; it comes from its parent frame's printed width in mm and `geo_km` between the ground under that frame's left-middle and right-middle points. A text binds it as `template: "Scale 1:{items/map#map_ratio:.0}"`; the typed document writes `text: "Scale 1:250000"`. Both documents mark the notation `1:` as a name, `checks: [{kind: "honest_numbers", names: ["1:"]}]`, since the base refuses any typed digit, so only the n is judged. The bound ratio passes the `honest_numbers` requirement of the verdict. The typed one raises `number_unsourced` naming its item and never passes; the base raises that when the document is shown, so its verdict has no revision to judge.
- **Maps on a page.** † A furniture mark reads the projection that is a child of the same frame (one projection a frame; a page may hold several frames). On a page, `marks@1 {mark: "locator", main: "<main map's frame ID>"}` is a child of the overview frame and draws the main frame's footprint through the overview's projection.
- **Where a frame's children sit.** At the base a child rides its parent's `at`, never the corner of its parent's `box` (`world` in `crates/deep-canvas/src/schedule/core_ops.rs`), and a frame clips to that box. Every frame here has no `at`, so its children are placed in document u. The first draft placed five of them from their frame's corner. On the coordinator's dispute, checked against the base code before any run, they moved by that corner: the projection `map` from (400, 200) to (440, 240); `map-proj` from (500, 400) to (560, 520); the `cells` from x 100, y 600 to x 160, y 720; the `scale` bar from (60, 760) to (120, 880); and `overview-proj` from (240, 180) to (1360, 300). The overview's scale also went from 0.2 to 0.15 u per km, so the North page's footprint stays inside its frame. No expected value changed.
- **Table source.** † A document's `assets: {sheets: {sha256, kind: "table", source: {name, year, edition}}}`, the CSV's bytes in the evidence store; a caption's `template` reads `{assets/sheets/source/name}`, `/year` and `/edition`.
- **Series.** † `series: {by: {rows: "sheets"}, set: [{path, from}]}` sets each path to the row's column: `items/title/params/text` from `name`, `items/map-proj/params/center/0` and `/1` from `lon` and `lat`, `items/photo/params/asset` from `photo`. `by: "stages"` is not exercised.
- **3D kinds.** Declared by base fields only: an `unlit: true` material, `shade: "flat"` or `mark.line@1` makes an item vector; a lit material (no `unlit`) under a sun, or a texture, makes it an image. † A 3D view or inset draws at the document's own pixel size, so its dpi is its pixels over its printed inches; the writer never resamples it up.
- **The canvas page.** † For AC3 the canvas page is `eval {doc, t: 0, pixels: true}` of a document whose size equals the sheet at 300 dpi (3000 × 2100 for 10 × 7 in), and for AC8 the render-back at 600 dpi is the same call on a 1200 × 1200 document printed 50.8 mm square.
- **The body face.** AC2 reads the body face's cap height from `crates/deep-text/fonts/InterVariable.ttf` (OS/2 `sCapHeight` over `unitsPerEm`), the face `text@1`'s `font: "body"` names.
- **Planted programs.** † `DEEP_1372_PLANT=<name>` in deep-show's environment picks one; the suite removes it from the environment otherwise. Each twin test runs its criterion's judge on the planted program and expects a failure naming the thing below.

| `DEEP_1372_PLANT` | Planted program | The failure names |
| --- | --- | --- |
| `mediabox_inside_margin` | the PDF's MediaBox is the sheet less its margins | `MediaBox` |
| `png_without_phys` | the PNG has no pHYs chunk | `pHYs` |
| `writer_in_px` | every length is written as its document u, one u to a PDF point and an SVG or PNG px | `item rule: measures` |
| `pdf_color_linear` | PDF colors are written as linear-light values | `within 2 levels` |
| `flattens_page` | the page is written as one image | `item title: no path object` |
| `receipt_omits_image` | the receipt leaves the photo out | `item photo: 1 image objects` |
| `inset_dpi_unchecked` | an inset's dpi is not checked | `item inset3d: its inset prints at` |
| `ratio_from_px` | `map_ratio` reads the frame's width in u as CSS px at 96 an inch | `map_ratio reads` |
| `key_without_breaks` | map and legend keys leave the class breaks out | `when a break changes` |
| `writes_failed_page` | a series writes each page as it goes, so page 3's failure leaves a partial file | `page 3: the failed export wrote` |
| `draws_back_faces` | a vector view draws back faces too | `paths in the SVG, not 3` |
| `sorts_without_split` | crossing faces are sorted whole, never split | `differs from the render-back` |
| `lit_as_vectors` | a lit item is drawn as vector paths | `item ball: drawn as` |

- **The pinned reader.** macOS 27's CoreGraphics PDF renderer (`CGPDFDocument` and `CGContext.drawPDFPage`), driven by `rasterize-pdf.swift`, which the run compiles with `/usr/bin/swiftc -O` into its temp folder and calls as `rasterize-pdf <in.pdf> <page> <dpi> <out.png>`: the page's MediaBox at `dpi`, 8-bit RGBA in sRGB on white. This job ran macOS 27.2 (26B8119). On another macOS major the tests that need it stop `BLOCKED`.

## Criteria and tests

| Criterion | ID | File | Tests |
| --- | --- | --- | --- |
| AC1 A4 landscape at 300 dpi: PNG 3508 × 2480 with pHYs 11,811 px/m, PDF MediaBox 841.89 × 595.28 | `#1372.dbc4668b` | `ac1-sheet-size.test.ts` | the sizes; the two planted writers |
| AC2 a 100 mm rule and 9 pt text measure the same at 150 and 300 dpi | `#1372.36f3bcf6` | `ac2-physical-size.test.ts` | the rule and the capitals in the PDF and the PNG at both dpi; the px writer |
| AC3 the pinned reader's 300 dpi raster matches the canvas page | `#1372.d89ac1ef` | `ac3-pdf-raster.test.ts` | the match; linear-light colors |
| AC4 labels and marks as paths, image objects as listed | `#1372.430a6e71` | `ac4-paths-and-images.test.ts` | paths, outlines with their halo, images; flattened page and a short receipt |
| AC5 a 3D inset below 300 dpi fails naming the item and its dpi | `#1372.6315fe71` | `ac5-inset-dpi.test.ts` | the refusal and the export at 300 dpi; the unchecked inset |
| AC6 a 200 mm map of 50 km reads 1:250,000; a typed ratio fails | `#1372.7896b684` | `ac6-map-ratio.test.ts` | the ratio, its text and both verdicts; the px ratio |
| AC7 the series' input-change matrix | `#1372.c0599422` | `ac7-series.test.ts` | the matrix; keys without breaks and a written failed page |
| AC8 the cube's 3 paths and the plates' coverage | `#1372.cdc1099e` | `ac8-cube-and-plates.test.ts` | the cube and the plates; back faces and an unsplit sort |
| AC9 a lit item embeds as an image at dpi | `#1372.9fba930e` | `ac9-lit-item.test.ts` | the ball as an image; the ball as vectors |
| AC10 the taste call | `#1372.bc7f3ac6` | `ac10-taste.test.ts` | the pictures and the recorded call |

Only AC10 reads a picture to be judged by a person. AC3 and AC8 compare pixels by number.

## The taste call

`ac10-taste.test.ts` exports the atlas sheet as one A3 PDF and as a series of three PDF pages, reads each back with the pinned reader at 100 dpi into `target/acceptance/1372/` (`a3-sheet.png`, `series-1.png`, `series-2.png`, `series-3.png`) and prints their SHA-256s. With no `TASTE.json` here, or one made on other pictures, it stops `INCONCLUSIVE`, never `PASS`; `looks_wrong` fails it. The call is recorded as

```json
{ "issue": 1372, "criterion": "#1372.bc7f3ac6", "verdict": "looks_right", "who": "…", "when": "2026-12-20T12:00:00Z", "maker": { "person": "…" }, "screenshots": { "a3-sheet.png": "<sha256>", "series-1.png": "<sha256>", "series-2.png": "<sha256>", "series-3.png": "<sha256>" } }
```

with `maker` either `{person}` or `{agent: {model, session}}` and an optional `note`.

## How to run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 PATH=/opt/homebrew/opt/rustup/bin:$PATH scripts/lease cargo build --locked --bin deep-show
DEEP_BIN_DIR="$PWD/target/debug" node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1372 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1372/tsconfig.json
```

`BASE-FAILURE.txt` holds a run of the first draft at the base commit: 18 failed, 1 passed. That run showed four faults of the draft, which the file lists with their corrections. The corrected suite has not run at the base: no test grant came within 60 minutes, so its base run is `INCONCLUSIVE`.
