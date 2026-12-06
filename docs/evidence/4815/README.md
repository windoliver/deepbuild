# #4815 evidence

The base is `2d3d772a4` (`tests/acceptance/4815/helpers.mjs`'s `BASE`); the change is this branch on main's head. Both pictures come from `deep-gpu run`'s `view3d` at 640 × 360, using the suite's look (velocity blur, 180° shutter, `max` 32 px, 8 samples).

- `travel-base.png`, `travel-change.png`, `travel-planted-8bit.png`: the suite's travel scene at frame 12. The 32 px item is orange and the 31.99 px item is blue. Base and change are byte-identical. The `velocity_target_8bit` plant draws both boxes unblurred.
- `travel-before-after-plant.png`: those three pictures side by side, labelled.
- `travel-edge-crop-4x.png`: the orange item at 4×. The blur's steps and the dotted outer columns are the same in base and change.
- `overlap-base-vs-change.mp4`, `overlap-before-after.png`: a perspective scene in which an orange box passes in front of a static wall and a blue box passes behind it, at 4 fps for 13 frames. These test the depth that the blur now reads from the pass's own depth target. The orange blur crosses the wall, and the wall clips the blue box with a sharp edge.
- `overlap-pixel-diff.json`: base against change for each of the 13 frames. No pixel differs in any frame.
- `motion-time.json`: criterion 3's reading. This is `motion-time.test.mjs`'s measurement: the kit's moving fixture at 1,920 × 1,080, 30 frames, the median of `passes_ms["scene3d.motion"]` from frame 5, and five runs each of base and change, alternated. It was taken without the test's reference-Mac and budget-window gates, by the owner's call to ignore load-related blockers. During the readings, thermal state was fair, load average about 17, 7–10 cores idle, and the GPU's other users (mostly WindowServer) took 0.15–0.18. The median of the runs was 1.320 ms for the base and 1.241 ms for the change (0.94×).
