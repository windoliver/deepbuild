# deep-dieline-reader

## What it is for

The dieline target's and the printed page's independent reader (#829, #1372; design: Export, "every export target's fidelity check reads the written file with a reader its writer doesn't control"). It reads only a delivery's sheets, as SVG or as PDF: the vector paths marked cut, valley, mountain and glue, and the text labels. From those alone it rebuilds each piece, lays it where its glue labels put it, reads its mechanism off its fold and glue lines, and refolds it with its own solver. deep-show compares the refolded corners with the document's evaluated poses before a delivery takes its name.

## Where new code goes

- `src/svg.rs`: a sheet from one SVG file: its size, its marks through every group's transform, its labels.
- `src/pdf.rs`: the sheets of one PDF file, a page each, from the pages' plain content streams and their marked content.
- `src/page.rs`: a printed page (#1372) from one PDF, SVG or PNG file: its size in mm, each path under the item its marked content or its group names, flattened to mm points, and each image with its placed rect, its pixels and the dpi it prints at; a PNG's size and dpi from its pHYs.
- `src/lib.rs`: a sheet's pieces: each closed cut line with the one name label, the folds and the labelled glue areas inside it.
- `src/fold.rs`: a piece laid on its spread by its glue labels, and the refold: a parallel fold or a V-fold, a fold's mark held to the way it folds.

## What it may import

Nothing: the standard library only. It never imports `deep-canvas-popup`, the writer, or any canvas crate, so a fault in the writer's solver or marks can't hide in a shared helper.

## Deviations

- It uses the standard library's `sin`, `cos` and `atan2`, not deep-canvas's pinned `ops`: it is no canvas crate, its output is a reading compared within 0.01 mm, and sharing the writer's math would make it less independent.
