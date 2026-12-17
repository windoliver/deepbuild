# 0099: a hard cut stays out of the shutter

Decisions in `Plan::sampled` and `Plan::blur` in `crates/deep-canvas-motion/src/shots/pose_fields.rs`, `posed_in` in `crates/deep-canvas-motion/src/shots.rs`, and `crates/deep-gpu-layer/src/cuts.rs` with its use and the frame's own draw in `view3d.rs`, from #5531.

- **`view3d` draws through the camera its shots write.** deep-show and the app posed a 3D document at the frame's time with `shots::posed` before drawing it, but `view3d`, the only surface that draws 3D motion blur, drew through the camera item's own params and left timeline shots out. Each `view3d` frame is now posed at its time, so all four surfaces draw one camera. A document with no timeline or stage shot is left as it was. A flat camera (an orthographic one with no position) stays flat: posing writes its target, roll and view width but no position. Before, the position was written equal to the target, a camera with no direction, which `view3d` refuses.
- **A shutter time is posed through the frame's shot.** Motion blur's samples and the two ends velocity reads (the blur's and the core velocity target's) are times in the frame's shutter. At 24 fps a centred 180° shutter reaches 1/96 s either side, so at a cut half of them fell in the other shot. Each is now posed through the shot the frame shows. Across a hard cut that shot still writes the camera, held at its first pose before it starts, so the first frame after a cut equals the same shot held across the whole shutter, and nothing of the outgoing shot changes it.
- **A glide and a whip keep their motion.** Both are declared moves across the boundary (Shot: `join: glide`; Transition: whip "is a declared move, so motion blur draws on it"), so a sample there keeps the pose shown at its own time, from the other shot if it falls there.
- **Another frame's time is that frame's own.** Settle's look at the frame before and frame history's window frames are other frames, so each is posed at its own time, as a seek to it would be.
- **The velocity target is the frame's whether or not samples move.**
  - Under motion blur by samples, a frame's targets come from its own draw, which is sample 0 at t − 7/16 of the shutter. The samples carried no velocity.
  - So the velocity target read the t ± s/2 travel only when the adaptive skip dropped the samples, and zero when they moved.
  - Now, when a frame reads its velocity target and its samples move, its own draw is the frame at t carrying that travel, and every sample, sample 0 included, goes into the average.
  - The cost is one draw more, paid only then.
- **The report says what the frame averages.** `deep-motion eval`'s `cameras.<id>.blur` reads the same `Plan::sampled`, so a frame after a cut into a move lists no sample of the outgoing shot.
