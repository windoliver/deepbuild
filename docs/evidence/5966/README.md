# #5966 evidence: the two moved Metal pins, before and after

Drawn on this Mac17,10 (Apple M5 Max), the machine the pins were drawn on. Each frame is drawn the way its old test draws it: the test's own scene builder (`tests/acceptance/2657/common.rs` and `sway.rs`'s tree, `tests/acceptance/3016/fixture.rs`'s `inset_cascades`) through `deep_scene3d_render::draw_offscreen`, BGRA8, hashed with FNV-1a 64. The "before" build is the first parent of the change that moved the picture. Its frames hash exactly to the old pins, so they are the pinned frames themselves. The "after" frames hash to the values #5966 reports.

![The swaying tree](https://github.com/windoliver/deepbuild/blob/cb31b7bd6ce1ac5a67f3de67d3c3a928b76e9e5e/docs/evidence/5966/sway-moved.png?raw=true)

- **#2657 AC6, the swaying tree.** It was moved by 989281abcd (#1858): a document that names no seed now reads a seed hashed from its id. At t = 0 the before frame is `4e3bbe457d45cf48` (the pin) and the after frame `0df550aa91acb6d8`; 701 of 19,200 pixels differ, all on the crown and trunk. At t = 1.25 s the frames are `4bda017f02b00599` (the pin) and `7b979020541e6869`; 163 pixels differ. [sway-moved.mp4](https://github.com/windoliver/deepbuild/blob/cb31b7bd6ce1ac5a67f3de67d3c3a928b76e9e5e/docs/evidence/5966/sway-moved.mp4?raw=true) plays both trees for 6 s at 24 frames a second, and all 144 frame pairs differ.

![The view inset](https://github.com/windoliver/deepbuild/blob/cb31b7bd6ce1ac5a67f3de67d3c3a928b76e9e5e/docs/evidence/5966/inset-moved.png?raw=true)

- **#3016 AC5, the view inset.** It was moved by c228d141bb (#4808): a grazing sun no longer stripes flat ground with its own shadow. The before frame is `92b801a7aaeeec21` (the pin) and the after frame `f1e46d2ea6728a47`. Only 19 of 76,800 pixels differ, each by at most 6 of 255, all on shadow edges:
  - 4 inside the inset, beside the far boxes' shadows;
  - 14 along the shadow on the floor;
  - 1 at the near box's shadow.

## Run it again

The frames come from a scratch example of `deep-scene3d-render` that calls the builders above. Build it at 989281abcd^, at c228d141bb^ and at this PR's head, under `scripts/lease`, and run each under `node scripts/throttle.mjs test`. Each writes `hashes.txt` and raw BGRA frames to its folder: `sway-before`, `inset-before`, `head-sway` and `head-inset`. Then compose the sheets and the video, with `../3807/compose.swift` for the captions and ffmpeg for the scaling and video:

```
node docs/evidence/5966/shoot.mjs <folder holding those four>
```
