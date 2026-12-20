# deep-canvas-geo

## What it is for

The geo canvas module, `geo@1` (#898; design: Data: maps): maps on the canvas. It owns the `projection@1` kind, the `geo.projection@1` registry and its five entries, the `geo` scale, the `regions` mark's layout and the `geo.shapes@1` asset. deep-canvas-marks draws lon/lat columns, lines and regions with it in 2D, deep-canvas-scene3d places the same marks on a plane, a sphere or a terrain plate, and deep-show reads the place under a pointer through it.

## Where new code goes

- `src/registry.rs`: the entries, each an expression for its constants, its forward and its inverse, and the kit that holds an entry to its round trip.
- `src/projection.rs`: an entry compiled for one center, its parallels and its scale.
- `src/map.rs`: a projection item as the marks read it: its projection, where its center draws and what it is placed on.
- `src/line.rs`: great circles and rhumb lines, split at their sag and cut at the projection's edges.
- `src/shapes.rs`: the bytes of `geo.shapes@1`, and the shapes the process holds decoded.
- `src/layer.rs`: a projected asset simplified for one zoom bucket, the arcs a border rule strokes, and the innermost region at a point.
- `src/furniture.rs`: the map guides (#1369): a scale bar, a ground bar, a north arrow, a graticule and a locator, each placed from the projection and a view a host supplies.
- `src/module.rs`: the manifest, the kind, the codes and the kit fixtures.
- The acceptance tests are in `tests/acceptance/898` and `tests/acceptance/1369`.

## What it may import

A canvas module crate. It reaches the core through `deep-canvas`, by crate name only, plus `serde_json`. Its name puts it under `scripts/canvas-lint.mjs`: every transcendental goes through deep-canvas's `ops` module on pinned libm. No GPU crate and no file system: a host hands it the bytes of a shape asset through `shapes::keep`.

## Deviations

- The decisions the design leaves open are in `docs/adr/0105-maps-on-the-canvas.md`.
