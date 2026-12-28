# #3930 evidence

The base is `0c4a8e6a2`. The change is PR #4933. Window pictures come from `deep-gpu run`'s `frames` call on the #377 handoff fixture (`tests/acceptance/377/fixtures/parity/gpu/surface-handoff.scene`): 60 frames, each captured from a real GPUI window drawn by its Metal renderer, with `fences` on.

There are two builds of `deep-gpu`, both from this branch. The base build has only `crates/deep-gpu/src/ring.rs` swapped for the base's copy (blob `48244596e`); the fixed build uses this PR's ring.rs (blob `9300ed1d0`).

- **`healthy-base-vs-change.json`, `healthy-before-after.png`:** the healthy path, where every GPUI completion arrives. Across the 60 frames, every window hash and slot pixel hash is equal between base and change. Every frame shows in order, and the 419 fence events (event, slot, frame) come in the same order. The picture shows frame 30 from each build's own capture.
- **`ring-runs.json`, from `ring-runs.rs`:** the issue's two faults, which the real view can't produce without a planted fault. `ring-runs.rs` compiles both copies of ring.rs byte for byte (the blobs above) as modules of one program, and drives them through the same scenario.
  - *Lost completion:* 2 slots. Frame 0's GPUI buffer never completes; then frames 1 to 59 are tried, and each later buffer completes. The base shows frame 1 from tick 1 on and skips 58 of 59 frames, while its `audit` returns `Ok`. The fix shows every frame and skips none.
  - *Out of order:* 3 slots. Two renders begin at a time, and the later one finishes first. The base shows 1, 0, 3, 2, 5, 4… (backwards each time), and its `audit` returns `Ok`. The fix shows 1, 1, 3, 3, 5, 5…: the late older frame is dropped unseen.
- **`lost-completion-base-vs-fix.mp4`, `lost-completion-frame-59.png`:** the lost-completion run at 6 fps. Each tick, each side shows the real captured window of the frame its ring.rs has on screen. The magenta marker moves 8 px a frame, and the strip under the squares encodes the frame number. The base freezes on frame 1; the fix keeps moving.
- **`out-of-order-base-vs-fix.png`:** the first 8 latches of the out-of-order run, each showing the captured window of the frame on screen.

This is a composite: the pixels are the real windows, and which frame is on screen is the real ring.rs's decision. The fault itself (a lost completion or a late render) is put in by the scenario, as the issue's reproduction did.
