# 0138: A later solid is pushed back by part of a pixel in every view

Status: accepted (#6279).

Decisions in `scene3d.wgsl`, `path.wgsl`, `rays.wgsl`, `rays.rs` and `ties.rs` of `crates/deep-scene3d-render/src`. Two solids that touch can have level faces, so the one whose ID ranks later is pushed back a little and the same one shows in every frame (#421).

- **The push is 1/64 of a pixel of the face's depth, in an orthographic view too.** Perspective depth is one over the distance, so scaling it moves a face by a share of its distance, as a pixel's width does there. Orthographic depth runs evenly from the near plane to the far one, and the same scaling moved a face by what was left to the far plane: 2.7 cm in a view 8 m wide from 60° off straight down, with the far plane at 100 m, and ten times that at 1,000 m. A 1 cm plate lying on a floor kept 9,625 of its 38,454 pixels. The push is now a length in both, and a final's copy of it follows.
- **A traced ray starts past what the push can hide.** Traced shadows, occlusion and reflections start at the depth the picture holds, so on a face that was pushed back they started inside the part and met it. A floor whose ID came after the part on it read 122 with rays and 178 without. A perspective view lifts the start by a share of the distance. An orthographic one lifted it by 0.1 mm whatever its size, and now lifts it by an eighth of a pixel as well, and by what 32-bit depth rounds over the view's range. Both grow with the highest rank in the scene, since a floor under 40 parts that touch one another is pushed back by 40 steps.
