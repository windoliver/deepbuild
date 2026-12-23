# Acceptance tests for #6302: a viewer turns a view whose camera is moved by channels

Written blind from issue #6302, the design (`docs/canvas-primitives.md`: Camera `camera@1`; Control) and base commit
`0f03ae920f`, by a job that saw no implementation and read no other branch, worktree or pull request. The base was
read for call shapes only: the suites 172, 1270, 543, 1638 and 2758, and the code those surfaces run through. The
window's half was redrafted the same way on base commit `77230de7ec`, once the owner had decided how the axis markers
stand. A dispute goes to a blind redraft.

## The surface under test

- **How a reset is triggered.** Neither the issue nor the design says it, so the coordinator of this work set it. The
  document declares the control
  `home: { kind: 'press', class: 'viewer', label: 'Reset the view', role: 'button', verb: 'camera.reset', keys: { r: 1 } }`.
  In the web player, R pressed with the canvas focused resets the view, so the canvas takes focus. In the app's window,
  R pressed with the panel focused does; the drag before it focuses the panel. On the base R resets
  neither surface. Read in the code, not run: only `crates/deep-canvas/src/session.rs` acts on the verb, and neither
  surface uses it, so a still camera isn't reset either.
- **The page.** `export` with `video.codec: web`, served and played in headless Chrome with WebGPU (172's helpers). A
  turn is a primary-button drag of 200 by 40 px of the view. The page shows the 640 by 360 canvas as wide as its
  viewport, here 1280 by 720 CSS px, so the pointer moves by the drag times the scale the canvas is shown at, for both
  cameras alike. Its picture is Chrome's own screenshot of the canvas. Its view is `probe().camera`, which must be the
  view shown at `currentTime`: the channels' pose turned by the drag.
- **The window.** `deep-show screen` draws the window at t after the scripted input (1638's `Script`). Its time is the
  document's and the session's at once, so "paused at 2.3 s" is every frame drawn at 2.3 s: with no input, after the
  drag, and after the drag and R. The ease of 1.2 s ends at 1.9 s. Only its pictures are compared; the camera the
  window's replies report isn't tested.
- **The window's axis markers.** The app draws six axis markers over the bottom left corner of a view the viewer can
  turn, and the `scope` reply gives their places as `state.axes.markers`, which the app reads. On the base they stand as
  the camera is written, not as its channels move it. The issue doesn't say how they should stand, so the owner was
  asked "Should the axis markers in an untouched window follow the moving camera too?" and answered "Fix the markers".
  So the six markers show the camera the frame is drawn from at its t, touched or not. This overrides criterion 4 for
  the markers alone: the rest of an untouched frame keeps the base's bytes. A moving camera's frame is therefore
  compared whole with the still one's, and the 88 by 88 px corner that holds the markers once more by itself. The corner
  is left out in two places: the recorded hashes, and the check that the drag turns the scene, since the markers turn
  on the base while the scene stays.
- **Waiting.** A page is settled once its view, time, address and canvas box are the same for 60 frames in a row. No
  test sleeps.

## Where the expected values come from

- **The scene.** Six linear channels move the camera's position and target over 4 s. `channelsAt(t)` works the pose
  out from the same keys, and `orbitOf` its azimuth, elevation and distance about the target, by the design's orbit.
- **The offsets.** The issue's own comparison: the same scene with its channels taken out and the pose at t written
  into the camera, dragged by the same drag. It turns by 50° and tilts by 10° (200 and 40 px at 0.25° a px). The
  design doesn't state the signs, so they are read from that camera, which the base turns correctly.
- **The turned picture.** It must be the still camera's turned picture. The two poses are rounded apart, so at most
  0.5% of the pixels may differ by more than 8 levels, in the window's frame and in its markers' corner each; a drag
  must change at least 5%. In the window a pose 5 ms of travel away parts by 0.5% to 0.8%. The frame after a reset is
  compared byte for byte.
- **The markers' places.** Those the `scope` reply gives for the still camera at the same t, within 0.2 px. The camera
  moves a marker by at most 0.17 px in a frame at 60 Hz. The farthest of the base's is 16.3 px off at 2.3 s.
- **Tolerances of the reported view.** 0.1° and 0.01 m, for an address that keeps 6 digits and channels in f32.
- **`base-frames.json`.** Criterion 4's hashes, recorded from base commit `77230de7ec`, where a second run gave the same
  six. The window's are of frames whose markers' corner is blanked. Another GPU, or a Chrome that draws differently,
  needs them recorded again from the base.

## Run on the base

On base commit `77230de7ec`, 23 December 2026, `untouched.test.ts` and `window.test.ts`: 3 of 4 tests fail and 1 passes.
`page.test.ts` hasn't changed since it ran on `0f03ae920f` the same day, where 2 of 3 fail and 1 passes, and it hasn't
run on `77230de7ec`. Both are in `BASE-FAILURE.txt`.

- `untouched.test.ts`, the page: passes. The window: the frames keep their hashes, and the markers are wrong. At 0.5, 2.3
  and 3.4 s 0.36%, 0.70% and 0.60% of the frame's pixels part from the still camera's, all in the markers' corner, and
  all six markers of the `scope` reply at 2.3 s are off, by 0.5 to 16.3 px.
- `window.test.ts`, first: the markers are wrong at rest, the drag leaves the scene as it was, byte for byte, and after R
  0.76% of the frame's pixels still part from the untouched frame's. Second: 39.68% and 46.25% of the frames at 1 s and
  3.4 s part from the turned still camera's.
- `page.test.ts`, first: the drag leaves the paused picture as it was, byte for byte. Second: all 176 frames seen report
  another view than the channels' pose turned by the drag, and 46.90% of the picture at 3.4 s parts from the turned
  still camera's. The third passes.

## Criteria to tests

| Criterion | Test | Wrong program, for the implementer to plant as `twins/<name>/lines.json` |
|---|---|---|
| `#6302.71dc12f1` | `page.test.ts`, first: at 2.3 s the drag changes the bytes, gives the still camera's turned picture and the right view, and R brings back the paused bytes | `channels-over-the-viewers-pose`: the base, which evaluates the channels over the viewer's pose |
| `#6302.915156ff` | `page.test.ts`, second: dragged at 0.5 s and played to 3.4 s, the view in every frame seen is the channels' pose at its t plus the offsets, and so is the picture at 3.4 s; third: the same check refuses both wrong programs' views | `offsets-on-the-opening-pose`: the offsets sit on the pose at 0 s; `offsets-on-the-drags-pose`: they sit on the pose where the drag happened |
| `#6302.11311326` | `window.test.ts`: the first test's drag and reset at 2.3 s, and the turned frames at 1 s and 3.4 s | `window-channels-over-the-viewers-pose`: the base's window |
| `#6302.2d0175e4` | `untouched.test.ts`: the page's and the window's frames at 0.5, 2.3 and 3.4 s hash as on the base, and with the camera 0.05 m aside none does. The window's hashes leave out the markers' corner; its whole frames, and the markers of its `scope` reply at 2.3 s, are the still camera's | `untouched-camera-a-little-aside`: with no input the view is drawn from 0.05 m aside; `window-markers-of-the-written-camera`: the base's window, whose markers stand as the camera is written |

## Run

```
node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6302 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6302/tsconfig.json
```
