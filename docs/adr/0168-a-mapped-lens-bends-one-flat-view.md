# 0168: A mapped lens bends one flat view

Status: accepted (#2757).

`camera@1` takes `lens.mapping: stereographic | equidistant`. The formula is in `crates/deep-canvas/src/lens.rs` and `lens.wgsl`, and the pass in `crates/deep-scene3d-render/src/lens_resample.rs`. These are the choices that took.

- **One flat view, not six.** A frame's corner lies at most 65° off the axis, so one flat view covers it. The sky, the shadows, the culling and every surface shader stay as they are. The view is sized so the frame's center keeps one texel a pixel; toward the corner the flat view has more texels than the frame, never fewer.
- **The renderer straightens the scene, and nothing upstream knows.** `Camera::flat` gives the covering camera and size. The scene a caller holds keeps the mapped camera, so a pick, an overlay and a check read the frame's own mapping from one place.
- **A mapped point is the frame's clip, then a bend.** Marks, particles and motion blur need a point in the mapped frame. They multiply by the camera's own clip at the frame's size and then move the result along its radius. Depth stays the flat view's, so depth tests agree on both sides of the pass.
- **Whatever reads neighbours runs after the bend.** Depth of field, bloom, flares, motion blur, outlines and the finish read a pixel's neighbours and would stretch with the flat view. Contact shadows, ambient occlusion and skin's scattering stay before it: they work in the scene's own units and need the flat view's depth.
- **IDs take the nearest texel, color a filtered one.** A blend of two IDs is a third item's. Color takes two filtered taps along the radius, 0.35 of the stretch to each side. Up to a stretch of 3, which no part of a 96° view passes, they keep out detail finer than a pixel as well as four taps do. Past it, in the far corners of the widest views, more fine detail gets through. Eight taps took 0.54 ms at the GPU's slow clock, over the pass's 0.3 ms; two take 0.27 ms.
- **Distance is along the ray, but only through a mapped lens.** The flat formula reads the depth along the axis, and a flat frame keeps its bytes. At 50° off the axis the two differ by 1.56 times.
- **The geometry pass is timed with its resolves.** The multisampled view is resolved in passes of its own, and their time used to fall on whichever timed pass came next. After a wide view that was the lens pass, which read 1.6 ms when its own work took 0.54.
- **A final asks the lens for each path.** It has no flat view and so no resample to compare with itself. Its lens disk stands across each ray and is scaled so a point's blur has the size the real-time formula gives it.
- **No frame history through a mapped lens.** The live view's window reprojects by a matrix, and a bent frame has none. Each mapped frame is drawn whole.
- **A framing solve is refused, not approximated.** `fit` and a shot's `frame` solve a flat projection in closed form. A mapped one needs its own form and its own proof.
- **A camera with a mapped lens holds no item.** A held item is drawn after the scene and depth of field, into the sampled buffers the geometry used. Through a mapped lens those are the flat view's, and the frame has been read from them by then. Drawing one takes sampled buffers at the frame's size, so check refuses the pair until something needs it.
