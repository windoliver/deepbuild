# 0082: The showpiece light's tints share the air slot, its tables build on the GPU, and a still frame reads its slot again

Status: accepted (#448).

## Colored shadows

- **A colored part writes nothing into a map's depth.** `shadow: colored` on a see-through part writes its transmittance into a tint layer for each cascade it reaches. The cascade's depth comes from the opaque casters alone. A part that isn't see-through casts its shape, as `auto` does.
- **Each tint layer is Rgba16Float, with the nearest colored caster's depth in alpha.** A receiver behind that depth takes the product of the colored casters' transmittance. A receiver in front of it, such as the card above the panes, stays white. Two panes multiply by their blend, so either order gives the same tint.
- **The tints share the `air` binding (19), now a 2D array.** Layer 0 holds the atmosphere's tables, and cascade i's tint is layer 1 + i (`colored.rs`, `colored.wgsl`). The lights group gains no binding, so every pipeline layout that shares it stays as it was. The tint format is the tables' own (`air::TINT_FORMAT`), so both fit one array. When the tables are rewritten, the array copies them again, keyed by `Air::writes`.
- **The tint pass is its own declared pass, `scene3d.colored`.** It runs after the cascades' depth, in `shadows`, so `render::plan` orders it and times it.
- **The tint pass draws only the faces turned toward the light, unless the part is double-sided.** A closed pane has a front and a back face on the light's line, and drawing both multiplied its transmittance twice, so a 0.8 pane read 0.64.
- **A shadow filter multiplies the transmittance, clamped to 0..1, in the tint pass.** When a material operator writes `shadow_filter` (MatOut's `light_filter`, because `filter` is a reserved word in WGSL), the tint layer draws the part through that operator's pipeline. The filter shapes only the light the part lets through; the part's own color never sees it.
- **The planted bits travel in `lights.fill_view.y` for the frame and in the `COLORED_PLANT` override for the tint pass.** No new uniform field is needed.

## Area-light soft shadows

- **Under a covered centre, the blocker is the mean of the found blockers at or past the centre's own depth.** This change is in `local_lit` and `tile_lit`. A tall caster such as a post is reached at its top by some search taps and near its foot by others. The plain mean pulls the blocker toward the top, which widens the filter past the caster's narrow silhouette, so light leaked into the umbra. Taking the single deepest blocker overcorrects: under a 0.5 m light the post's penumbra narrowed to 374 mm against a ray-cast 402 mm.
- **The middle choice tracks a ray-cast reference on the post.** It reads 230, 438 and 680 mm at light sides of 0.25, 0.5 and 1 m, against 200, 402 and 658 mm. With the centre unlit, the plain mean is kept.

## Mask casters

- **A masked part with a base map casts the map's cut-out.** Its shadow depth goes through `shadow_cut` with the `shadow_mask_map_fs` stage, which reads the base map's alpha against the material's cutoff. Before, only the vertex coverage was read, so a leaf on a square card cast the whole square.

## Contact shadows

- **A contact-only policy skips the AO blur.** With AO's strength at 0, the shade group reads the raw target, whose second channel holds the contact term, and the frame records no blur.
- **The contact march spaces its steps quadratically from a small lift off the surface.** The first steps sit close to the surface, where a short occluder is found, and the lift is 0.4% of the length, so the march doesn't start past a thin caster.

## The atmosphere's tables

- **The tables build on the GPU** (`air.rs`, `air.wgsl`). The transmittance and multiple-scattering tables live in their own Rgba16Float textures, which the sky view, the aerial volume and the multiple-scattering march sample with the hardware's bilinear filter: one fetch where four loads were. The sky view and the aerial volume are drawn into the atlas the frame reads, in one render pass. Each table is rebuilt only when what it reads changed.
- **The multiple-scattering table is gathered per direction, then summed in two passes.** One texel per cell and direction (32 × 32 cells × 64 directions) marches its 20 steps into two Rgba32Float targets, luminance and transfer. A pass sums the 8 directions of each column, and the last sums the 8 rows and divides by 1 − transfer. One texel a cell marching all 64 directions left the GPU nearly idle and took about 5 ms; a single 128-load sum took 0.5 ms, and 8 directions a texel took 1 ms. Split this way, the four planet passes and the atlas pass take about 0.47 ms on a warm GPU.
- **A unit test compares the GPU's sky view with the CPU's tables** at noon and at sunset (`air::tests`). The device only logs an invalid shader module and goes on drawing, so a table pipeline that fails validation draws nothing and the sky goes black without any check refusing.
- **They run on their own submit, ahead of the frame's.** `scene3d.atmosphere_tables` reports their GPU's busy time from their own timer. The CPU build took about a second in the debug build, against a 0.5 ms budget.
- **The CPU's tables stay, only for an environment the sky lights.** The prefiltered cube draws from them (`Air::cpu_tables`), once per atmosphere key.

## Probe times

- **A probe's bakes at its times are mixed once, before upload.** Irradiance is linear in the SH coefficients, so `grids::merged` blends them by their shares, and the frame samples one grid where it would have sampled each. The visibility is the same at every time, so it comes from the first bake.

- **A grid's irradiance never drops below half its non-linear L1 floor.** `probe_cell_irradiance` keeps the linear L1 value, mean + lobe · n, wherever it is at least 0.5 × mean × (1 − r) ÷ (1 + r), where r is the lobe's length over twice the mean. Without the half, that floor is the least value the non-linear L1 reconstruction reaches, opposite the lobe. Below the halved floor, the halved floor is used. A probe just above a sunlit patch has a strong downward lobe, and in the house at dusk the linear value went negative for the floor beside the patch, which drew black blots. The whole floor lifted the rooms' shaded side 4.99% above the light job's CPU reference, past #447's 3% line. The half floor stays inside it and still removes the blots.

## Timing and still frames

- **Work timed apart from the frame's GPU timer is reported in `apart_ms`, by key.** That covers the atmosphere's tables and each reflection capture's faces (`scene3d.probe_capture.<probe>`), each measured as its own timer's busy time (`module::busy_ms`). Busy time counts each pass's time past the passes that ended before it, so the gaps between submits don't count.
- **A frame that would draw the same as the one before reads that frame's slot again.** It issues no passes and reports the same state with no work. A still scene therefore issues no passes after its first frames.
