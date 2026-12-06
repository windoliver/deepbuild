# 0080: A lookup inside a fog slice is shaped by its neighbours, and moved scenes carry their volumes

Status: accepted (#478).

## Inside a slice

- **Slices stay even, and a lookup between two slice edges shapes its slice's light by the slices on either side.** `froxel_inside` in `crates/deep-scene3d-render/src/volumes.wgsl`. Light enters the slice at the rate of the slice before it, from its front edge, and leaves at the rate of the slice after it, toward its back edge. The slice's own sum is split between the two in proportion to those rates. Where both neighbours are weaker than the slice itself, the lookup is linear, and it equals linear at that switch, so values stay continuous in depth and in time. In even fog every rate is equal and the result is exactly linear.
- **Why.** The light pass integrates each slice to its far edge, including the space behind a surface inside it, which that surface shadows. A linear lookup spreads that slice's light evenly, so it undercounts a beam that runs up to the surface. In the #478 hall, where the spot's cone meets the ceiling, the grid read 9.6% under the per-pixel march. A shaped lookup is exact for a beam that ends at the surface.
- **Why not thinner slices near the camera.** Slices that grow with depth brought the hall within 5%. But a planted lookup of the nearest cell then jumped at most 2 code values in the motion fixture, inside that check's tolerance. The issue requires that planted lookup to jump as a cell edge passes. Even slices keep it caught.

## Origin

- **A scene moved about its view's origin (#458) moves its volume items too.** `origin::moved` shifts each volume's centre and a cloud layer's heights. The shader adds the origin back where it samples noise, so the pattern stays fixed to the world when the origin snaps to the next kilometre. Before this, a cloud layer kept its world heights while the rays were rebased, and any view whose target lay 500 m or more from zero missed the layer.
