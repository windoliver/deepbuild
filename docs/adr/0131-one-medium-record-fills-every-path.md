# 0131: One medium record fills every path

Status: accepted (#1394).

A fog, a cloud and a smoke are one `Medium` (`crates/deep-canvas-scene3d/src/medium.rs`): RGB absorption and scattering, a density field, a phase and a majorant whose proof is named. The froxels, the live marches, a final's paths and the CPU reference are all filled from it, and its hash is reported by each.

- **A majorant says why it holds.** `exact` is a constant field, `procedural` a fog's edge and noise or a cloud's layer, whose sum never passes 1, and `trilinear` a grid's per-voxel hull, the greatest value of the 3 × 3 × 3 voxels around it. The last two are rounded outward by 2⁻¹⁸, so f32 tracking on the GPU stays under them. A document may name its proof; one that isn't the field's is refused. A hull that doesn't fit f32 fails the build and names its cell.
- **Tracking never clamps.** An extinction above its majorant is `majorant_exceeded` with its item and cell, on the CPU and in a final. A flight that takes more than 65,536 candidates is `tracking_unfinished`; a final used to stop at 4,096 and return what it had, which brightened thick media.
- **Media overlap by racing.** Each medium keeps its own cursor and the nearest candidate goes first, so a thin fog around a dense smoke isn't tracked at the smoke's majorant. A grid's cursor walks its voxels and restarts at each face.
- **Color rides on weights.** The mean extinction proposes a collision and each channel carries its own weight. Ratio tracking does shadow rays, with roulette under 0.1; a walk roulettes from its scatters by the rule a final's paths use.
- **Live keeps one transmittance.** A froxel holds one number for what it lets through, so live fog, clouds and smoke use the mean extinction and keep color only in what they scatter. A medium that absorbs one channel far more than another differs from a final in what shows behind it.
- **The reference is its own integrator.** `crates/deep-canvas-scene3d/src/medium/reference.rs` runs in f64 on the CPU, samples every light at every scatter, and asks a `Surfaces` adapter for hits: the triangles the scene draws. It shades a surface as Lambert and refuses an environment map. `scatters` counts scatters off surfaces and media alike.
- **A default that differs by kind isn't declared.** Saving a document drops a field that equals its declared default, so `volume@1` declares none for `density`, `top` and `emission`: a cloud written at density 0.1 would otherwise come back as 0.02. `kind` alone may be left out, and then it is `fog`. `sky@1` declares none for `top` and `low`: a sky written black is painted black, and one with no colors shows the look's ground.

A final doesn't draw the sky's own fog. It never has; live, that fog doesn't take light from shadow rays, so drawing it in a final needs its own decision.
