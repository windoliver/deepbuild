# Blind redraft of #448's colored-shadows criterion (AC3 `#448.b2d43c5b`)

## What it redrafts and why

`ac3-colored-shadows.test.ts` redrafts `tests/acceptance/448/ac3-colored-shadows.test.ts`, the first suite's draft of
AC3. It keeps that draft's fixture (the stage from `COLORED`/`coloredStage`, the two panes, the card, the box, the mask
leaf, the recolor at frame 1 and its clean render), its planted twins and their failure-message shapes, and reuses
`../448/helpers.ts` by import. Nothing under `tests/acceptance/448/` is edited; no helper was missing, so there is no
`helpers.ts` here.

The redraft exists because the first draft reads the `linear` target as if the look's exposure were already in it. The
base writes that target before the exposure, so on a correct renderer the first draft would read every lux value
1,000 times too high and could never pass. The redraft reads it the way the base produces it (below), and gives the call
a look whose exposure puts the lit floor mid-range in the final picture, so the recolor's pixel hash sees the tint.

## Assumptions checked against the base (`2d3d772a4`)

1. **What the `linear` target holds.** `crates/deep-gpu-layer/src/view3d/captured.rs` `captured` writes `linear` from
   `drawn.targets`, which `crates/deep-gpu-layer/src/session3.rs` (the `Drawn` built after `s.view.render`) fills from
   `crates/deep-scene3d-render/src/lib.rs` `read_targets`: the geometry pass's `t.linear` texture (rgba16float),
   widened to little-endian f32 RGBA, rows top-down, at the frame's internal size (`internal_size`, the call's size at
   surface scale 1). **Matches the first draft** (`readF32`/`linearOf`).
2. **Whether the look's exposure is in it.** It is not. `crates/deep-scene3d-render/src/output.wgsl` (the output pass,
   `record_output` in `lib.rs`) multiplies by `tone.exposure` when it maps the linear target into the final bytes;
   `lib.rs` `read_pre_tone` documents the same image as "before exposure"; and `captured.rs` `captured` multiplies
   `pre_tone` by `scene.exposure.unwrap_or(args.look.exposure)` itself to make `pre_curve` and `exposed`, which it
   would not need to if the target were exposed. **Disagrees with the first draft**, whose README (its reading note 1)
   says a linear pixel L gives π L × 1,000 lx under `LUX_LOOK`, and whose test calls `luxAt` with the default
   `lookScale = LUX_SCALE` (1/1,000). The redraft calls `luxAt(img, cam, p, 1, 1)`: lux = π L ÷ ρ, ρ = 1.
3. **Its units.** Absolute radiance (cd/m²): `crates/deep-canvas-scene3d/src/light.rs` (the `LightKind::Sun` arm)
   keeps a sun's `illuminance` in lx as its intensity; `lib.rs` `light_rows` writes `color × intensity` into the
   shader's light, and `scene3d.wgsl` `arriving` uses it with no further scale for a sun. A white Lambertian floor under
   10,000 lx therefore reads L = 10,000 ÷ π ≈ 3,183, well inside f16's range.
4. **The floor and card shade as Lambert.** `matte(1)` sets `roughness: 1, specular_level: 0` and no
   `diffuse_roughness`; `scene3d.wgsl`'s light response uses `s.base / PI` unless the entry's diffuse roughness
   (`x1.z`) is above 0, when it switches to `eon`, and the specular lobe is weighted by `lobe_weight`, so the oblique
   cameras don't change the reading. **Matches the first draft.**
5. **No other light reaches the floor.** `DARK_SKY` sets `ambient_top` and `ambient_low` to 0; `lib.rs` (the frame
   uniform's `sky_top`/`sky_low`) takes the sky's ambient from those, and `scene3d.wgsl` uses them as the ambient under
   a sky. **Matches the first draft.**
6. **What else the look does and doesn't apply.** The look's tone map, white balance and CDL act only in
   `output.wgsl`; its operator finish (`crates/deep-gpu-layer/src/view3d.rs`, `look_ops::apply`) acts on the final
   BGRA bytes; neither touches `linear`. So the lux readings do not depend on the look.
7. **What `pixel_hash` hashes.** `view3d.rs` (`run_view`'s frame report) sets `pixel_hash` to `hex(drawn.bytes)`,
   `crates/deep-gpu-layer/src/frames.rs` `hex`: the SHA-256 of the final BGRA bytes, after exposure, tone map and
   sRGB encode, written whatever `targets` names. Under the first draft's `LUX_LOOK` (`tone_map: none`, scale 1/1,000)
   the lit floor is 3.18 and clips to white in most channels, so the hash barely sees the tint. The redraft passes
   `look('none', log2(2 × 10,000 ÷ (1.2 π)))`, scale π ÷ 20,000 (`deep-canvas-marks` `finish::exposure_scale`), so a
   10,000 lx white floor is 0.5 in the final picture and every tint stays below clipping. **Changed from the first
   draft** for that reason.
8. **The `shadows`/`cascades` call flags.** `crates/deep-gpu-layer/src/view3d/parse.rs` `parse` reads them, and only
   `view3d/reports.rs` uses them (reports); a sun with `shadow: true` casts without them. **Matches the first draft.**
9. **Patches and capture.** `parse.rs` `parse` reads `patches` as `{frame, writer, ops}`; `view3d.rs` applies a
   patch before the frame it names; `capture: [1]` with `frames: 2` reports frame 1. **Matches the first draft.**
10. **Planted names.** `colored_into_depth`, `colored_no_depth` and `colored_key_omits_color` are not in the base's
    planted table (first suite's `BASE-FAILURE.txt`), and `shadow: colored` is refused there, so both tests fail on the
    base, as expected for new code.

## Expected values kept (issue #448, AC3)

- Sun straight down at 10,000 lx, no other light.
- Floor under pane A (0.8, 0.4, 0.6), transmission 1, `shadow: colored`, 1 m up: (8,000, 4,000, 6,000) lx within 1%.
- Floor under A and B (0.6, 0.8, 0.4) at 1.2 m, overlapping half of A: (4,800, 3,200, 2,400) lx within 1%, in both
  draw orders.
- Pane A at `alpha_mode: blend`, alpha 0.5, transmission 0: (9,000, 7,000, 8,000) lx within 1%.
- The sunlit top of the card above the panes: 10,000 lx untinted within 1%.
- The floor in the shadow of the opaque box under the panes: no direct sun (under 1% of 10,000 lx).
- The mask leaf with `shadow: colored`: its cutoff shape untinted (each floor point under it black or 10,000 lx
  untinted, at least 4 of each of 16).
- After pane A's base color changes, the cached frame equals a clean render by pixel hash (and the floor under it reads
  the new tint).
- Twins: `colored_into_depth` fails naming `pane_a`; `colored_no_depth` naming `card`; `colored_key_omits_color`
  naming `pane_a: after its base color changed`.
