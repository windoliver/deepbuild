# 0055: Flow ribbons: what a 3D flow expands into, where its width and dashes are read, and why items keep anchors

Status: accepted (#1051). The design states `flow3d` in Graph and layout memory `graph@1`, `layout@1` and the Mesh ribbon `mesh.ribbon@1` section (`docs/canvas-primitives.md`), and the suite's surface is in `tests/acceptance/1051/README.md`. The decisions below are the ones written nowhere else.

## The kind

- **A 3D flow is an instance of the kind `flow.flow3d@1` in the flow pack.** `packs/flow-1.0.0/flow3d@1.json`, written by `scripts/flow-pack.mjs` beside `flow.sankey@1`, so a document pins one pack for both. It expands into one `mesh.ribbon@1` item that hangs from the instance and takes `from`, `to`, `via`, `value`, `scale`, `profile` and `dash` whole, so a driver on the instance's `value` writes the ribbon's.
- **The rules read the instance, never a picture.** `flow.ribbon_width` refuses an instance that types `width` (the input defaults to -1 and the recipe's value `typed` is 1 for any other), and `flow.forward` refuses a value below 0, as the sankey's does. Each has a planted twin under `packs/flow-1.0.0/twins/`.
- **A typed width derives no ribbon.** The ribbon step runs `when: width == -1`, so the kit's field.effect sees `width` change the frame, and no width but value × scale ever reaches the drawn item.

## Where a ribbon is drawn

- **scene3d draws `mesh.ribbon@1`; the core gains nothing.** `crates/deep-canvas-scene3d/src/flow3d.rs`, `crates/deep-canvas-scene3d/src/scene/chunked/ribbon.rs`. The course is the `via` curve's sampled points between the two ends, or with `auto` a quadratic arc that rises 0.35 of the ends' distance. The section is value × scale across a flat strip that stands upright in the plane of its course, facing sideways as a Sankey band does, drawn on both sides, or in diameter for a 12-sided tube. The mesh is built in world space each frame.
- **Each end is its anchor at t.** An end `ID#anchor` is the item's world transform at t applied to the anchor's `pos`; a bare `ID` is the item's origin. A moving item carries its end.
- **The width reads the frame's value.** The derived item's `params/value` as the motion program evaluates it at t, else the param as written.
- **A dash travels speed × the integral of the value since the transport's start.** With a driver that is one bare array, the array's own frames are summed (`deep_canvas_motion::array::Read::integral`); with any other driver, the evaluated value by the trapezoid rule a frame at a time; with none, value × elapsed time. The value is at least 0, so travel never falls and a dash only moves from `from` to `to`. Under reduced motion, where the transport holds, travel is read at the start, so the dashes hold still while the width still follows the value.
- **The evaluated ribbon is a field on the instance.** The operator `ribbon` writes the contribution `scene3d.ribbon` on the instance as `ribbon: {width, start, end, dash_travel}`, read as `items/<instance>/ribbon` by `eval`, so a check samples the width and ends without reading pixels.

## Anchors

- **An item keeps `anchors`.** `crates/deep-canvas/src/document/mod.rs`, `ITEM_KEYS`. A flow names where it leaves and arrives as `ID#anchor`, an item's `anchors: {name → {pos, rot}}` in its own frame, which the document checker would otherwise refuse as an unknown key. This is the one change in the core, approved for #1051.
