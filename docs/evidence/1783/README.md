# Evidence for #1783: coverage mattes in the `exr` export

Recorded on 2026-12-16 on a Mac17,10 (Apple M5 Max) on Metal, at a one-minute load of 23. `exr-mattes.json` holds the readings.

## Files

| File | What it is |
|---|---|
| `exr-mattes.png` (on `refs/evidence/1783`, listed in `media.json`) | two `exr` exports, each by the merge base's `deep-show run` and by this branch's, read back by the pinned OpenEXR 3.4.4 reader and drawn 4× for the eye: color through the sRGB curve, ID as one color per value, each matte in gray from 0 (black) to 1 (white) |
| `exr-mattes.json` | each file's channels, its header's `manifest` and each matte at three pixels |
| `shoot.test.ts`, `draw.py` | what took them. Run `DEEP_1783_BASE_BIN=<the merge base's deep-show> DEEP_1783_EVIDENCE_OUT=<folder> npx vitest run --root docs/evidence/1783` |

## The scenes

Both are suite 1783's fixtures at 64 × 64 px in its look (256 box-filtered samples, `filter_px: 1`).

- The split plane: a slab whose left part draws in `m-left` (white) and right part in `m-right` (grey), split on the centre of column 31. Mattes `left` (material `m-left`), `right` (material `m-right`) and `plane` (item `plane`).
- Two see-through squares, moved apart from the suite's so the picture shows each alone and both: `seat-front` at opacity 0.25 up and left, `seat-back` at 0.5 behind it, down and right. Mattes `front` and `back`.

## What it shows

| | Merge base | This branch |
|---|---|---|
| layers | color, depth, normal and ID; no matte layer, and no `manifest` in the header | the same four, plus `matte.<name>.A` in half float for each matte, and the header's `manifest` |
| split plane | | `matte.left` 1, 0.4961 and 0 at columns 30, 31 and 32 of row 32, `matte.right` 0, 0.5039 and 1, `matte.plane` 1 in all three; the plane's outer columns, each half covered, read half in the item matte |
| see-through squares | | `matte.front` 0.25 wherever the front square is; `matte.back` 0.5 where it is alone and 0.375 under the front square, 0.5 × 0.75 |
| color, depth, normal, ID | | equal to the base's, value for value, in both scenes: this look's exposure scale is 1 |

The see-through squares write no ID, at the base and on the branch, so their manifest's `ids` is empty; the three-seat fixture of `tests/acceptance/1783/file.test.ts` is where the manifest's ID values are read.
