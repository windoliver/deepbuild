# 0155: A catcher stands outside a final's light

Status: accepted (#2774).

A shadow catcher in a path-traced final writes, as alpha, the share of light the items take from it. These are the choices that took, in `crates/deep-scene3d-render/src/path_catch.wgsl` and `crates/deep-scene3d-render/src/path/catch.rs`.

- **Catchers have a ray structure of their own.** The paths' structure doesn't hold them, so no path can hit one, shadow rays included, and an item's pixels keep their bytes with a catcher under it. A flag that every ray tests would have to be right in each of the tracer's loops, and would slow scenes that have no catcher. For the same reason a catcher doesn't count in the size of the scene that sets how often a path samples each light.
- **The catcher reads after the path, in the same pass.** Each sample shoots the path's own camera ray at the catchers. Where one is nearer than any item, it samples one light, and with `shadow_and_ao` the sky, and adds the light with and without the items in the way. Both sums come from the same samples, so an open catcher reads exactly 0.
- **It reads the light that arrives, not the light it would reflect.** The two would differ by the material's highlight, which follows the eye. A shadow on a page shouldn't.
- **What shows behind a catcher is kept apart.** A pixel can show both an item's edge and the catcher. The path's light from the samples that crossed the catcher is summed beside the rest, so only that part is dimmed.
- **The share is cleaned before the light.** It is an image of its own to the denoiser. Where an item hides the catcher the image has no share, and a drop to 0 there made the denoiser overshoot into a black line round the item's foot, so the shares beside an item are carried on behind it first. A share lies between 0 and 1, so it takes the denoiser's mode for that range, with no guides. The light is then dimmed by the clean share and cleaned as before.
- **The shader text is there only when the scene has a catcher.** Other finals compile an empty function in its place.
- **In real time the catcher looks for occluders itself.** It isn't in the occlusion pass's depth, since it would then darken the items that stand on it. It marches that depth from its own surface instead, within the look's `ao.radius`, so far occluders count in a final and not in real time.
- **The sun's shadow maps reach as far as a catcher does.** Their automatic far end was the farthest corner of an item that casts, and a catcher casts nothing, so in real time a shadow faded out where the ground lay behind the item. A catcher's corners now count too.
