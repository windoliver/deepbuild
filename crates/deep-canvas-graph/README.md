# deep-canvas-graph

## What it is for

The graph canvas module (issues #394, #399 and #1826; `graph@1`, `layout@1`, `route@1`, `label@1`, `labels@1`): the layered layout and its layout memory, `{id → (rank, order, x, y)}` by stable ID, deterministic by sorting on ID; new nodes laid into a kept picture, re-placing only the ranks they join; the tree, treemap and grid layouts under the same memory rules; groups laid out in titled boxes; orthogonal routes around nodes, node labels and titles; and label placement by priority on an occupancy bitmap, per √2 zoom bucket chained from the base zoom. It draws nothing itself: deep-marks-render draws a graph and its labels as marks2d's items, deep-show and deep-gpu-layer register the module, and the `deep-graph layout` binary (`crates/deep-graph`) is its layout's proof surface.

## Where new code goes

- Layout steps, the memory rule, groups and reading graphs go in `src/lib.rs`.
- Routing goes in `src/route.rs`, label placement in `src/labels.rs`, and a graph item's view (layout choice, ports, routes) in `src/view.rs`.
- The registry `graph.layout@1` with its kit, the bytes a pack's layout reads a graph by and the places its rows give (issue #227) go in `src/layouts.rs`; a mix between two layouts, a node's `appear` and the straight and spline routes are the view's, in `src/view.rs`.
- The manifest and the per-item operator go in `src/module.rs`.
- The `deep-graph` binary's line handling goes in `crates/deep-graph`.
- Tests go in `tests/` (`tests/memory.rs`, `tests/own.rs`); the acceptance tests are in `tests/acceptance/394`, `tests/acceptance/399`, `tests/acceptance/1826` and `tests/acceptance/227`.
- Drawing nodes and edges is marks2d's and the render crates' work, not this crate's.

## What it may import

A canvas module crate. It reaches the core only through the `deep-canvas` crate and uses third-party crates listed in `lint/canvas/crates.json`, under `scripts/canvas-lint.mjs`, since a check reads the positions it writes. No GPU crate, no app.

## Deviations

None.
