# deep-canvas-labels

## What it is for

Label placement (issues #399 and #4432; `label@1`, `labels@1`): labels placed by priority on an occupancy bitmap, per √2 zoom bucket chained from the base zoom, and labels laid along a line (`along`). The graph module and marks2d's data furniture both place labels with it, so it sits below both: marks2d linking the graph crate for it named a module its manifest could not depend on (#1902).

## Where new code goes

- Placement, the bitmap and zoom buckets go in `src/lib.rs`; labels along a line go in `src/along.rs`.
- A graph's own labels (nodes, edges, titles) are the graph module's, in `crates/deep-canvas-graph`; drawing them is marks2d's and the render crates' work.

## What it may import

`deep-canvas` for its `ops` only, and std. Named deep-canvas* so the canvas lint reads it: checks read the places it gives. No module, no GPU crate, no app.

## Deviations

None.
