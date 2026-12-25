# 0081: Shadow maps hold 16 bits a texel, and a local map holds its distance from the light

Status: accepted (#2888).

## The format

- **Every shadow map is `Depth16Unorm`.** `shadow::FORMAT` in `crates/deep-scene3d-render/src/shadow.rs` makes the key sun's cascades and single map, a spot's map, a point light's cube faces, an area light's five faces and the shadow tiles' atlas. The key sun's four cascades of 2,048 px hold 33.6 MB where they held 67.1 MB; a point light's cube at 512 px holds 3.1 MB, a spot's map 0.5 MB.
- **The check reads the bytes from the format.** `held.rs` and `local::bytes` size each map from `shadow::FORMAT`, and the climb's rung that doubles the shadow maps (`live.rs`) does too, so the estimate moves with the maps.

## A local map's depth

- **A local map stores the light's distance over its far plane, not a perspective depth.** A local map's depth passes draw through their own fragment stages (`local_shadow_fs`, `local_shadow_mask_fs`, `op_local_shadow_fs`), which return `local_depth`: the fragment's distance from the light over the map's far plane, read from the face's frame, which carries the light's place in `light.xyz` and the far plane's bits in `cut_info.w`. `local_tap` and `cube_tap` compare the same distance, and `local_distance` reads it back. The renderer makes a caster kind's local pipeline only when a frame draws a local map, beside the sun's.
- **Why.** A perspective depth with the local maps' 1 cm near plane steps by about 1.5e-3 × d² m at 16 bits: 2.4 cm at 4 m and 39 cm at 16 m from the light, wider than a wall the light must not pass. Distance over the far plane steps by the far plane ÷ 65,535 everywhere: 0.3 mm for a 20 m range. The near plane stays where it was; it still clips what lies behind the light.
- **The soft edge measures both sides along the ray.** A local light's blocker search reads a blocker's distance back with `local_distance`, now the distance along the ray, as the receiver's is. Before, it read the depth along the map's axis, shorter off that axis, so a point light's penumbra came out wider than its radius gives: about 2.7× at 45° off a face's axis. The edge now narrows to what the light's radius draws (`docs/evidence/2888`).
- **Why not a varying or a matrix.** A distance can't be written through the clip matrix: depth is interpolated linearly across the screen, and a distance isn't, so a large face such as a floor would hold the wrong depth between its corners.
- **Why the sun keeps its own stages.** A fragment stage that writes depth leaves the GPU's depth test until after it runs. The sun's maps are orthographic, so their rasterized depth is already linear; their stages write none, and the cascades, which redraw as the camera moves, keep the early test. On the castle at 1080p, one stage for both read 2.5% slower than the merge base, under load.

## The biases in depth steps

- **A bias is a count of the format's steps.** `SHADOW_STEP` is one step of 16-bit depth, 1 ÷ 65,535. The sun's comparisons subtract `SUN_BIAS_STEPS` (7) steps, the 1e-4 they subtracted before, rounded up to whole steps. A local map's bias, `local_bias`, is half its texel along the ray in steps, rounded up, and never under `LOCAL_BIAS_STEPS` (2): a stored depth is rounded to the nearest step, so a bias of one step alone can tie with it. The tiles' fixed `1e-5`, under one step, takes the same rule. The light shafts' lookups (`shaft_seen`) sample points in the air, with no surface texel to bias by, so they subtract the floors: `SUN_BIAS_STEPS` for the sun and `LOCAL_BIAS_STEPS` for a local map.

## What the key sun's single map is fitted to

- **A page without materials, and one with them under an orthographic camera, have one map, which `shadow::light_clip` fits.** A box counts by its size. Every other solid counts as a cube of 1 m at its place, and a built shape that stands counts by its true size as well (`standing`): it casts, it is no plate, and its top is at least a quarter as high above the ground as it is wide. Until #6311 the cube was all a built shape had, so a house threw only a corner of its shadow.
- **Why not every shape by its true size.** The map has 2,048 texels whatever it covers, and the filter's tolerance is a share of its depth. Fitted to a built ground of 400 m, it draws a post's shadow as a blot that has left the post's foot. So what lies low leaves the map as it is, and so does a plate or a terrain however steep: it is what shadows fall on.
- **Why the cube stays.** Without it a small part would have a tighter map than before, with a smaller tolerance. The depth the filter reads can be half a pixel off, so the part would then shade itself.
- **What this gives up.** A long low shape, such as a wall more than four times as long as it is high, still throws only the middle of its shadow.
