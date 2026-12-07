# #4576 evidence

A see-through scene drawn by the real `deep-gpu` binary on Metal, before and after PR #5043. Two debug builds of `deep-gpu`: the merge base `2787cb642`, and this branch before it merged main (so only #4576's change differs). The scene has 8 overlapping glass boxes drawn with `resolve: per_pixel`, a floor and a sun. A `view3d` call renders 240 frames at 1280x720 and 120 fps while the camera orbits once. That is the path that calls `wait_free` and `Oit::check` on every frame.

| | Before (merge base) | After (this change) |
|---|---|---|
| Frames whose view pixels match the other build | 240 of 240 | 240 of 240 |
| Frames whose window picture matches the other build | 240 of 240 | 240 of 240 |
| Median frame wall time, frames 10–239, three alternating runs | 11.00, 11.34, 11.31 ms | 11.51, 11.28, 11.04 ms |

- **`glass-before-after.mp4`, `glass-before-after.png`:** the orbit at 30 fps, side by side; the still is frame 120.
  - Each side shows its build's own GPUI window, captured from the window's drawable at every frame. The window is 24 px larger than the view on each side.
  - Under each side, outside the window frame, every frame's wall time from that build's first timing run is drawn as one bar.
  - The line above the strips says whether the two builds' view pixels match at that frame.
- **`readings.json`:** every frame's view `pixel_hash` and window picture hash from the capture runs, and every frame's `wall_ms` from the six timing runs. Timing runs capture nothing (`capture: []`, `timings: true`) and alternate change, base, change, base, change, base.
- **`record.mjs`, `compose.swift`:** the script that wrote the scene and ran each build, and the one that drew the composite. Run as `node record.mjs <deep-gpu> <checkout> <out> capture|timing 240`, then `compose <out> <dir> 120`, then ffmpeg at 30 fps.

The change alters when the fragment count is read and how a wait for a free slot sleeps, not what is drawn: every frame is byte for byte the same. Frame time doesn't change. In this loop `View::wait_done` finishes the frame before `check_fragments`, so the blocking poll the base made found the GPU already idle, and the app's live view never calls `check_fragments`. The issue's 1.5x estimate assumed a drain on the live path that the base didn't make (see the PR).

Load averages were 39 at the start and 27 at the end. A Metal System Trace was not taken: `xctrace` needs Xcode, and this Mac has only the Command Line Tools.
