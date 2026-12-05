# #2888 before and after

Each picture and the film are real `deep-gpu run` `view3d` frames (`targets: ["final"]`) on this Mac's Metal device (Apple M5 Max, macOS 27.2), drawn by two builds: the merge base `2d3d772a4` (32-bit maps, before) and this PR's head `8d077c91a` (16-bit maps, local maps in distance ÷ far, after). The same binary draws the same frame bit for bit twice, so every changed pixel comes from the change. Labels sit outside the frames. `pixel-diff.json` counts, per scene, the pixels whose largest channel moved by more than 2, 8 and 32 of 255.

- `castle-before-after.png`: `packs/examples/castle.json` with its look at 1280 × 720, the key sun's four cascades. 39 isolated pixels on silhouettes move (largest 42); nothing a person can see.
- `hall-before-after.png`: #447's hall at 640 × 400, the sun through a window with light shafts (`shafts.wgsl`). No pixel moves by more than 1.
- `lamps-before-after.png`: a 40 m room at 1280 × 720 under a 0.05 m point light with a cube map and a spot with its map, pillars, spheres and a crate. 0.29% of pixels move by more than 8, all on shadow outlines; the third panel draws the difference 8× in red over the before frame.
- `lamps-shadow-edges-4x.png`: the sphere's and a pillar's point-light shadows at 4×.
- `lamps-moving-light.mp4` and `lamps-moving-light-frames.png` (frames 0, 45, 89): 3 s at 30 fps, 640 × 360, the point light moving 24 m down the room. Worst frame: 0.63% of pixels move by more than 8.

## The call on them

No frame shows acne, stripes, light passing a wall or a shadow lifting off its caster, at any light distance in the film. The one visible change is the point light's soft edge: the merge base's blocker search read a blocker's depth along the cube face's axis (`local_distance` of a perspective depth) and the receiver's along the ray, so off the face's axis the penumbra came out wider than the light's radius gives (about 2.7× at the sphere, 45° off axis). A local map now holds the distance along the ray, so both sides of `r · (receiver − blocker) ÷ blocker` measure the same way and the edge narrows to what a 5 cm light draws, about one to two pixels here. Recorded under the owner's delegation; the owner overrules by reopening.
