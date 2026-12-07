# #4284 evidence: the kit on the GPU, read back every step

Taken on the reference Mac (Mac17,10, Apple M5 Max) at the PR's head with a release `deep-gpu`, at a load near 7.
This spike changes no screen: its readings are the evidence. These pictures draw them.

- `kit-on-gpu.mp4` and `kit-on-gpu.gif`: the four kit fixtures for 600 steps at 120 Hz. Copy 0 of 64 is read back
  every step from `deep-gpu`'s `view3d` (`<fixture>_<kind>.state`), in float steps and in integer steps, beside the
  same integer steps run in wasm32 on the CPU. `kit-on-gpu-1s.png` is step 120 and `kit-on-gpu-end.png` step 600.
- `crossing.png`: the GPU's steps a second over every core's, by copies, drawn from `docs/spikes/4284/record.json`.
- `readings.json`: each fixture's answer in float steps, in integer steps and in wasm32. It also gives how many steps
  the integer GPU state equals wasm32 (601 of 601 in all four) and the step where the integer state leaves the i32
  range.

What the pictures show:

- The float and integer paths lie on each other, and the integer GPU path equals wasm32 at every step.
- The answers are 4.9459, 10.1348, 0.7881 and 3.1647 m, the same as the record.
- The free fall leaves the i32 range at step 358 and the projectile at step 416, after their answers. From there the
  integer path wraps to the other edge, on the GPU and in wasm32 alike.
- Every fixture crosses 1× by 1,024 copies. At 64 copies only the slide in float steps does.

To redraw the readings, from the repository root, after `cargo build --release -p deep-gpu` and the spike's wasm32
build:

```bash
node docs/evidence/4284/read.mjs "$PWD/spikes/4284" "$PWD/docs/evidence/4284/series.json"
```

The video's frames are `video.html` with those readings loaded (`window.load`) and drawn one frame per two steps
(`window.frame(step)`), shot in a headless browser through Playwright and encoded with `ffmpeg` at 30 frames a
second. `crossing.png` is `crossing.html` shot the same way.
