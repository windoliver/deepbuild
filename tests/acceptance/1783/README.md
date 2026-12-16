# Blind acceptance suite for #1783: coverage mattes, the ID manifest and OpenEXR windows

Written by a blind job from issue #1783's body, `node scripts/design-section.mjs --issue 1783` (Export; Asset job:
imports; Object: see-through order; Look `look@1`: samples) and the base commit `725132a902`, with #1635's suites
`tests/acceptance/1635/` and `tests/acceptance/1635-redraft-ac9/` on it. No implementation was seen. The implementing
agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- The issue's scope, its eight criteria and its two suggested checks.
- The base: `crates/deep-show/src/export/exr.rs` (the `exr` target: one draw a frame at the frame's time, `color.R/G/B/A`
  half, `depth.Z` float, `normal.X/Y/Z` half and `id.ID` uint in one ZIP part, both windows the frame's, its own
  `exr`-crate fidelity reader), `crates/deep-show/src/scene3d/look.rs` (a look by asset), `crates/deep-canvas-scene3d/src/
  samples.rs` (#419's samples, filter, vary and motion blur), `crates/deep-hdr/src/openexr.rs` (the probe's OpenEXR
  decoder), `crates/deep-canvas-scene3d/src/scene/scattered.rs` and `geom.rs` (an item's `materials` by named part), the
  lathe builder's `bands` and `rim` (`crates/deep-canvas-scene3d/src/builders.rs`), and the export guards' refusal shape
  (`crates/deep-show/src/export/guards.rs`).
- Suites 1635, 1635-redraft-ac9, 501 and 419, whose helpers this suite imports.

## The surface

- `deep-show run [--planted <name>]` (`buildShow`, deep-show `--features full`), with suite 501's `scenario` and
  `present`, and an export call `{call: "export", doc, out, range, size, video: {codec: "exr"}, mattes, frame_rate?}`.
  Each file is read with the pinned OpenEXR 3.4.4 Python binding: its layers through 1635's `readExr`, and its header
  (windows and string attributes) through this suite's `tool/exr_header.py`, beside it and on the same binding.
- The decode worker (`deep_codecs::serve`, 1635's `Worker`, `askOnce` and `decodeLinear`, with `--planted <name>`):
  `{op: "decode", format: "rgba32f"}` and `{op: "probe"}` of the two window fixtures.

Every document is a scene in the suite's own look, stored in the evidence store by its sha256 and named by
`look.asset`: 419's plain physical look (tone map none, the exposure whose scale is 1) with `samples.export: 256`,
`filter: box`, `filter_px: 1`, `vary: [pixel]`; and for criterion 3 `vary: [pixel, time]` with motion blur by samples
(`shutter_angle: 180`, 255 samples). An orthographic camera 4 m wide over 64 × 64 px (16 px a metre) looks down −Z at a
black sky with no ambient light; every surface is an unlit material.

## The fixtures

- The split plane (criteria 1 and 4): a `lathe@1` whose `rim` is a 2 m × 0.1 m rectangle and whose outline runs from
  y = −1.5 m to 1.5 m, so it is a flat slab 3 m × 2 m seen face on; its `bands` make the parts `band.0` (y < 0) and
  `band.1` (y > 0), and `materials` draws `band.1` in `m-left` (white) and `band.0` in `m-right` (grey). It is turned
  90° about Z so the split is vertical, and the camera's target sits half a pixel right of it, so the split lies on the
  centre line of column 31. Mattes: `left` (material `m-left`), `right` (material `m-right`), `plane` (item `plane`).
  The plane covers columns 9 to 53 and rows 20 to 43 wholly.
- Two layers (criterion 2): two 2 m flat boxes, both named `Seat`, `seat-front` at z = 1 with `adjust.opacity: 0.25`
  and `seat-back` at z = 0 with 0.5, the front one first in the document; mattes `front` and `back`, read over the
  8 × 8 px at the centre.
- The moving rect (criterion 3): a 1 m opaque box sliding along +X at 3 m/s (48 px/s), so at 24 fps its 1/48 s shutter
  sees it move exactly 1 px; at frame 15 (t = 0.625 s) its leading edge sits on the centre of column 40, so it crosses
  that column during the shutter. Matte `rect` (item `rect`).
- Three seats (criteria 5, 7 and 8): three 1 m boxes all named `Seat`, `seat-c` at x = 1.25 m, `seat-b` at 0 and
  `seat-a` at −1.25 m, listed in the document's items in that order while their `order` (the draw list) runs `seat-b`,
  `seat-a`, `seat-c`; `seat-b` in `m-red` and the others in `m-blue`; mattes `pair` (`seat-a`, `seat-c`) and `red`
  (material `m-red`). The pixel read inside each is its centre on row 32. At the base the ID layer holds 1 there for
  `seat-b`, 2 for `seat-a` and 3 for `seat-c` (the draw list's order), so numbering by the document's listing names
  the wrong item at every one of the three pixels.
- `fixtures/window-offset.exr` and `fixtures/window-overhang.exr` (criteria 6 and 7), written by `tool/windows.py` on
  the pinned binding (`python -I tool/windows.py fixtures` in 1635's uv Python): half-float R, G, B, ZIP, a 257 × 129
  display window from (0, 0). The first has a 101 × 63 data window from (37, 19) to (137, 81) filled with 0.25 and a
  mark of 4 in each corner texel; the second a 273 × 145 data window from (−8, −8) to (264, 136), 0.25 inside the
  display window and 9 in the 8 px ring outside it.

## Planted programs

None exists at the base. There, deep-show refuses an unknown `--planted` name with exit 2 before any call, and the
decode worker runs an unknown name as the plain program.

| Name | Where | What it does wrong | Criterion |
| --- | --- | --- | --- |
| `matte_from_id_layer` | `deep-show run` | writes each matte from the ID layer's one value a pixel, so the split column reads 0 or 1 | 1 |
| `matte_ignores_front` | `deep-show run` | counts a matte's surface without the see-through layers in front, so the back reads 0.5 | 2 |
| `matte_at_shutter_centre` | `deep-show run` | takes each matte once, at the shutter's centre, so the crossed column reads 0 or 1 | 3 |
| `matte_srgb_curve` | `deep-show run` | passes each matte through the sRGB curve, so a half-covered pixel reads 0.735 | 4 |
| `manifest_by_document_order` | `deep-show run` | numbers the manifest 1, 2, 3 over the drawn items in the order the document lists them, not by the values the ID layer holds | 5 |
| `manifest_lacks_value` | `deep-show run` | writes a manifest missing one value the ID layer holds | 5 |
| `exr_drops_window_offset` | decode worker | places the data window at (0, 0) of the display window | 6 |
| `exr_data_window_as_image` | decode worker | decodes the data window as the image | 7 |

## How it runs

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1783 --no-file-parallelism --silent=false --reporter=verbose --testTimeout=7200000
```

It runs alone (`lane.json`): it builds deep-show full and the decode worker and renders on the Metal GPU. The base run
is in `BASE-FAILURE.txt`.

## Criteria to tests

| Criterion | ID | Test (file) | Planted twin |
| --- | --- | --- | --- |
| 1 split material mattes | `#1783.430b3c2a` | the split plane's `matte.left` reads 1 left of column 31, 0.5 ± 0.01 in it and 0 right of it; `matte.left + matte.right` is 1 ± 0.01 and `matte.plane` 1 ± 0.01 in every pixel inside the plane (`mattes.test.ts`) | `matte_from_id_layer` fails, naming a pixel |
| 2 see-through | `#1783.c1f4f89d` | `matte.front` 0.25 and `matte.back` 0.375, each ± 0.001 (`mattes.test.ts`) | `matte_ignores_front` fails, naming `matte.back` |
| 3 shutter | `#1783.ecbe8fe6` | `matte.rect` reads 0.5 ± 0.02 in column 40 of frame 15, both exported alone and as `000015.exr` of the range `['0.5s', '0.75s']` at 24 fps (frames 12 to 17), and the two files are equal byte for byte (`mattes.test.ts`) | `matte_at_shutter_centre` fails, naming frame 15 |
| 4 exposure | `#1783.98bef0f0` | at 1 EV more, `color.R/G/B` read twice the first file's within 2⁻¹⁰ relative; every channel of `matte.left`, `matte.right`, `matte.plane`, `depth`, `normal` and `id` keeps its bytes; `matte.left` reads 0.5 ± 0.01 in the split column in both (`mattes.test.ts`) | `matte_srgb_curve` fails, naming `layer matte.left` |
| 5 manifest | `#1783.a5c29861` | the ID layer's value at each seat's centre looks up in the manifest's `ids` to that seat, and the manifest's `mattes` equal the call's (`file.test.ts`) | `manifest_by_document_order` fails, naming the wrong item at a pixel; `manifest_lacks_value` makes the export fail its reader, naming one of the ID-layer values |
| 6 offset data window | `#1783.f7cd5558` | `window-offset.exr` decodes 257 × 129, every texel outside the data window reads 0 in R, G and B, the marks read 4 at (37, 19), (137, 19), (37, 81) and (137, 81) (`windows.test.ts`) | `exr_drops_window_offset` fails, naming (0, 0) |
| 7 overhang and export windows | `#1783.3f5bd301` | `window-overhang.exr` decodes 257 × 129, every texel 0.25, and the probe's `asset.dropped` is not empty (`windows.test.ts`); a 257 × 129 `exr` export's data and display windows are both (0, 0) to (256, 128) (`file.test.ts`) | `exr_data_window_as_image` fails, naming 273 × 145 |
| 8 check refusals | `#1783.c85347d2` | nine mattes are refused (`outcome: "refused"`) naming 9, a matte naming `seat-z` is refused naming it; neither reports a drawn frame nor writes its `out` (`file.test.ts`) | none named |

## Readings

The issue leaves these choices; each test asserts only what its criterion needs.

- `mattes` is a field of the export call itself, beside `video: {codec: "exr"}`, as the design's Export lists it on an
  `exr` export; each entry is `{name, items: [ID]}` or `{name, material: ID}`.
- The layer `matte.<name>` is one channel named `matte.<name>` or `matte.<name>.<channel>`; the tests read it as half
  or 32-bit float.
- The manifest is one string attribute of the part's header named `manifest`, holding JSON
  `{ids: {"<ID-layer value>": "<item ID>"}, mattes: [<the export call's mattes, as written>]}`.
- A refusal at check answers `outcome: "refused"`, as `export_size_odd` does at the base, and names the count (9) or
  the unknown item's ID in some field; "renders no frame" is read as no file at `out` and no `frames_drawn` above 0.
- The independent reader that a missing manifest value fails is the export's own fidelity check: the export answers
  `outcome: "failed"`, as the base's `export.fidelity` failure does, and some field names the value.
- "The exposure raised 1 EV" is the look's `exposure` (EV100) one lower, so its scale 1 ÷ (1.2 × 2^EV100) doubles; the
  two looks are presented as two documents.
- "Frame 15 exported alone" is a still at t = 15/24 s; the range's frame 15 is its `000015.exr`, as the base names a
  range's frames.
- "0 in every channel" is every channel the file holds (R, G and B); the decoder's alpha is not one of them.
- "Lists the overhang in `dropped`" is a non-empty `asset.dropped` in the probe's reply.
- The "plane" is the lathe slab above, the base's only builder whose parts split a flat face along a line.

The issue's suggested identity case is folded in only as far as the fixtures go: both layers of criterion 2 and all
three seats of criterion 5 share the display name `Seat`, the front layer is listed before the back one, and the
seats' draw list runs against their listing. The suggested changing-silhouette check and #3955's linked scenes are not
tested.

## Legs that read BLOCKED or INCONCLUSIVE

- `mattes.test.ts` and `file.test.ts` need a reference Mac (`onReferenceMac`); elsewhere each test is INCONCLUSIVE, and
  an export answering `unsupported_platform` is too.
- `windows.test.ts` needs only the decode worker, so it runs on Spark as the issue asks.
- Criterion 7's export-window leg has no planted twin: the issue names none, and the base passes it.
- Criterion 8 has no planted twin: the issue names none; the base, which ignores `mattes`, fails it.
- No build or test grant in 120 minutes is BLOCKED (1635's `throttledCargo`).
