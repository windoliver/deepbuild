# 0029: A terrain plate's cover

Status: accepted (#1383). The decisions below were written as comments in the change that built the cover; new code carries none, so they are recorded here. The design states the fields and their meaning (canvas primitives: Builder plate: terrain); this page holds only what it leaves open.

## What a cover is at t

- **Entries lie in order over the plate's own material.** `crates/deep-canvas-scene3d/src/cover.rs`, `Cover`, `Entry`, `mixed`. Up to four entries (`MAX_ENTRIES`), each a `material@1` mixed over what lies under it by its weight. `Cover::under` is the plate's own material, or its paint with roughness 0.5 and metallic 0 where it names none.
- **A sample holds a signed distance, not a weight.** `cover.rs`, `Ground::distances`, `encode`, `decode`, `weight`. Each sample stores, per entry, its distance in metres to the nearest edge of where the entry's `where` holds, inside positive: the value's offset from a range's edge over the value's gradient, and +∞ where an entry has no term. The fragment stage mixes the three samples' distances of the triangle under a pixel and only then crosses `blend`, so an edge runs smooth between samples. An earlier draft stored 0–1 weights, which drew a sawtooth snow line on an 8 m grid.
- **The distances come from the params at t.** `cover.rs`, `Solid::cover`. A threshold or an amount a channel keys is a closed form of t; nothing is kept from an earlier frame.
- **A distance is one byte over the entry's span.** `cover.rs`, `encode`, `Entry::span`. The byte runs from −span at 0 to +span at 255. The span is the entry's `blend`, and at least twice the plate's wider sample spacing.
- **A sample's bytes.** `cover.rs`, `Cover::stride`, `Modify::slot`. One byte per entry, then one per modify that has a `where` of its own; `Modify::slot` is that byte's place, none where the modify holds wherever its entry does.
- **The ground's measures.** `cover.rs`, `Ground::grad`, `Ground::curvature`, `Ground::values`. A gradient is a central difference, one-sided at the plate's edge. Curvature is minus the five-point Laplacian of the heights, per m, so a ridge reads positive; at an edge it is the next sample in's. Aspect is the compass facing of the down-slope direction, 0° north along −Z and 90° east along +X, and its term reads cos(aspect − direction); on flat ground it reads 0.
- **Blend.** `cover.rs`, `weight`. The weight crosses from 0 to 1 over `blend` metres of ground centred on the edge; a `blend` of 0 is a hard edge at the edge.
- **Projection.** `cover.rs`, `samples_triplanar`, `triplanar`, `AUTO_SLOPE_DEG`, `SHARPNESS`. `auto` samples triplanar above 35° of slope. Triplanar weights are |n|^(1.5 × sharpness) with sharpness 2, normalized, from the face's geometric normal, never the shaded one.
- **Modify.** `cover.rs`, `modified`, `DUST`. Wet multiplies base color by 1 − 0.3a and roughness by 1 − 0.5a. Dust takes base color halfway toward `DUST`, a pale linear color, and roughness halfway toward 1, at amount 1. Each amount is multiplied by the modify's own `where` weight.
- **The reading is the fragment stage's function on the CPU.** `cover.rs`, `Cover::reading`; `crates/deep-gpu-layer/src/view3d/reports.rs`, `cover_points`. It reports each entry's weight and triplanar weights and the base color and roughness the point shades with, from each entry's material factors; a map's texels aren't read on the CPU. It reads nothing off the plate, or where the plate's mesh holds no vertex per sample.

## The cover on the GPU

- **One storage buffer in the lights' group, binding 22.** `crates/deep-scene3d-render/src/cover.rs`, `Store`; `cover.wgsl`, `covers`. A storage buffer, not textures: the solids' fragment stage already binds 14 of the 16 sampled textures a device need hold, as the terrain overlays found (#537). So the shader filters a cover's map itself, trilinear, with the level from the pixel's footprint on the ground: the eye's distance over the focal length in px, or one over px per m under an orthographic camera, widened as the ground turns from the view.
- **The buffer's words.** `cover.rs` (render), `HEAD_WORDS`, `PLATE_WORDS`, `ENTRY_WORDS`, `MAP_WORDS`; `cover.wgsl`, `COVER_HEAD`, `COVER_PLATE`, `COVER_ENTRY`, `COVER_MAP`. Three head words: the plates' count, the maps' count and the planted programs' bits. Then a table of 92 words a plate: its pick, cols, rows, a sample's bytes, the word its distances start at, its size along X and Z, its entries' count, then 21 words an entry. An entry is base color (3), roughness, metallic, projection (0 uv, 1 triplanar, 2 auto), its map's index (all ones for none), the map's transform (6), two modifies of three words each (kind: 0 none, 1 wet, 2 dust; amount; its own byte, 255 for none), then blend and span. Then 4 words a map: width, height, mips and the word its texels start at. Then each plate's distances, each sample's bytes padded to whole words, and each map's RGBA8 texels with their mips.
- **When the buffer is made again.** `cover.rs` (render), `Store::upload`, `Shape`. Only when the set of plates, their sizes, a sample's bytes or the maps change, and then the lights' group binds the new one. Otherwise a frame writes the table and the distances that changed.
- **The planted programs ride in the buffer's head, not the lights' planted word.** `cover.rs` (render), `PLANTED_PLANAR_UV`, `PLANTED_SHADED_NORMAL`; `planted.rs`, `cover_keeps_planar_uv`, `triplanar_by_shaded_normal`. The lights' planted word has one bit left: #1381, #458, #2054 and #446 took bits 25 to 30 after this change was first written.
- **The triangle under a pixel.** `cover.wgsl`, `cover_at`; `cover.rs`, `Cover::corners`. The three samples and their shares follow how the drawn surface splits a cell, from its (c, r + 1) corner to its (c + 1, r) one.
- **Order under a pixel.** `cover.wgsl`, `overlaid`, `overlaid_paint`. The cover lies over the plate's material and its maps, under its overlays' tint and a projected inset. `overlaid` holds that order for a material's surface and `overlaid_paint` for a painted one; `scene3d.wgsl`'s `shade` calls them, which keeps that file at its size ceiling.

## A cover's map

- **Decoded as RGBA8 under its own key.** `crates/deep-canvas-scene3d/src/cover.rs`, `ROLE`, `texels`; `light/chains.rs`, `cover_uses`, `MapUse::role`, `MapUse::block_format`. A cover entry samples its material's base color map alone, with repeat wrap. A host makes it ready under `<sha256>:cover` with the decode worker's `color` role and never a block format, since the shader reads its texels as words; `deep-gpu` (`textures.rs`) and deep-show (`maps.rs`) ask for that. The same image a material samples keeps its own block-format chain under its own key.
- **A map the scene lacks draws white.** `cover.rs` (render), `rgba8`. So does one a host hands in any format but RGBA8, as a host that doesn't make cover maps ready would.

## What moved for size

- **`lights_bind`.** `crates/deep-scene3d-render/src/lights_bind.rs`. The lights' bind group, moved whole out of `lib.rs`, which was at its size ceiling. It binds, in order: the lights, the DFG table, the key sun's cascades, the environment's cube, sampler and uniform, its second cube and compare sampler, the adjust table, the per-pixel lists, the lobe table, the opaque scene's copy, the local lights' maps, the IES atlas and sampler, the light grid, the two video backgrounds, the terrain overlays, the projected insets and the covers.
- **`ground_reports`.** `crates/deep-gpu-layer/src/view3d/reports.rs`. A frame's `ground_points` (#2017) and `cover_points`, moved out of `run_view`, which was at its size ceiling.

## What the suite's helpers said in comments

The blind suite `tests/acceptance/1383/` was reissued without comments. Four of its comments held a reason written nowhere else:

- **A test's timeout is an hour.** `tests/acceptance/1383/helpers.ts`, `TIMEOUT`. A first build on a loaded machine takes many minutes, so each file's build gets its own time in `beforeAll`.
- **A run that ends with a broken pipe is judged by its exit.** `helpers.ts`, `runGpu`. A binary that refuses its arguments, such as an unknown `--planted`, exits before it reads its input.
- **A written PNG has no filter, at zlib level 9.** `helpers.ts`, `encodePng`. So the same pixels give the same SHA-256, which the taste call's record names.
- **The ridge and the gully stand 40 m apart.** `helpers.ts`, `RIDGES`. Each is a Gaussian with σ = 8 m, so at one's centre line the other's share of the Laplacian is under 1e-5, and the curvature there is ±0.3125 per m.

## What the names mean

- **`CoverKeepsPlanarUv`, `cover_keeps_planar_uv`.** `crates/deep-gpu-layer/src/main.rs`; `planted.rs`. The wrong program of #1383's first criterion: an `auto` or `triplanar` entry sampled by the ground's (x, z) at every slope.
- **`TriplanarByShadedNormal`, `triplanar_by_shaded_normal`.** The wrong program of #1383's second criterion: triplanar weights from the interpolated shading normal.
- **`Plant`.** `crates/deep-canvas-scene3d/src/cover.rs`. The same two wrong programs as `Cover::reading` follows them, so `cover_points` reports what a planted frame draws.
