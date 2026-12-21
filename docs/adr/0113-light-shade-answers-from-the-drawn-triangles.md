# 0113: light.shade answers from the drawn triangles

Status: accepted (#6006). The design states `light.shade@1` under Logic: between-step services (`docs/canvas-primitives.md`); the decisions below are the ones written nowhere else.

## The bytes

- **A request is 64 bytes, little-endian:** `kind` u32 at 0 (0 `lit`, 1 `footprint`), `light` u32 at 4, `caster` u32 at 8, the point at 16 and the receiver's normal at 40, each three f64 in metres.
- **A result is 6,208 bytes:** `lit` u32 at 0, `by` u32 at 4, `refused` u32 at 8 (0 none, 1 `crosses_light`, 2 `area_light`, 3 `not_a_caster`, 4 `too_large`), what it names at 12, `area` f64 at 16, `vertices` u16 at 24, `outlines` u16 at 26, 16 counts of u16 at 32 and 256 vertices of three f64 at 64. An outline runs counterclockwise about the receiver's normal, and its holes follow it clockwise.
- **A handle is an ID's place among the document's item IDs in order, and a set's its place among the collection IDs; 0xFFFFFFFF is none.** `Handles` in `crates/deep-canvas-scene3d/src/shade/asked.rs`. They depend on the IDs alone, and the `logic` call's reply lists them under `handles.items` and `handles.collections`.

## How it answers

- **A service may be handed the arrays a frame at step k's time draws, beside the requests** (`Service::seeing` in `crates/deep-logic/src/services.rs`). `physics.cast@1` reads worlds, which step apart from logic; a caster may be placed by a logic column, so this service needs what the step wrote. The binding evaluates the document's scene at that time with those arrays, as a frame does, and reads the casters from it, so channels, columns and world state all reach the answer by the path that draws them.
- **`logic.step` binds it as the bake does, from the document alone.** The binder is handed the build's outline sources and fills, and a document that asks this service carries the meshes its items name among its inlined assets, so a step answers without the evidence store. A document that doesn't ask carries none.
- **A service may name kinds of request, each with its fuel and its cap** (`Kind`). The layout has one `max_per_step` a service, while the issue caps footprints at 8 and charges the two kinds 4,000 and 200,000. A kind past its cap traps `services` with that kind's count.
- **Triangles that share a caster's item are one caster, an instance's `#n` dropped.** The cylinder's 48 sides and the sphere's 48 by 24 are the renderer's own.
- **The built-in sphere draws 2,304 triangles, past the 1,024 a caster may have, so it is always `too_large`.** `lit` refuses too when a light's sets hold such a caster: an answer that skipped it could call a shadowed point lit. A footprint whose merged outlines pass 16, or 256 vertices, is `too_large`, naming its vertices.
- **The projected triangles are merged in the receiver's plane, points within 1e-12 of the outlines' extent taken as one,** and each outline starts at its least vertex, so the bytes don't depend on the triangles' order.

## `shade.agree`

- **It hides the casters by turning off their `cast_shadow`, never by removing them.** Removing one would uncover the floor behind it and change what else it does to the light, so the two frames would differ by more than the shadow.
- **It keeps only points whose pixel, and the eight around it, show the receiver in the frame's ID target**, so a caster between the camera and the floor is never read as the floor, whole or as part of an antialiased pixel. Before this, a pixel 0.97 m inside a shadow read 8% of its lit value: a lit roof crossed it.
- **The whole patch of receiver a pixel covers keeps the margin from every edge, not only the point asked about.** A pixel averages its patch, and the village's covers about 0.1 m, as wide as the margin.
