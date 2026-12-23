# Acceptance tests for #6302: a viewer turns a view whose camera is moved by channels

Written blind from issue #6302, the design (`docs/canvas-primitives.md`: Camera `camera@1`; Control) and base commit
`0f03ae920f`, by a job that saw no implementation and read no other branch, worktree or pull request. The base was
read for call shapes only: the suites 172, 1270, 543, 1638 and 2758, and the code those surfaces run through. A
dispute goes to a blind redraft.

## The surface under test

- **How a reset is triggered.** Neither the issue nor the design says it, so the coordinator of this work set it. The
  document declares the control
  `home: { kind: 'press', class: 'viewer', label: 'Reset the view', role: 'button', verb: 'camera.reset', keys: { r: 1 } }`.
  In the web player, R pressed with the canvas focused resets the view, so the canvas takes focus. In the app's window,
  R pressed with the panel focused does; the drag before it focuses the panel.
- **The page.** `export` with `video.codec: web`, served and played in headless Chrome with WebGPU (172's helpers). A
  turn is a primary-button drag of 200 by 40 px on the canvas. Its picture is Chrome's own screenshot of the canvas.
  Its view is `probe().camera`, which must be the view shown at `currentTime`: the channels' pose turned by the drag.
- **The window.** `deep-show screen` draws the window at t after the scripted input (1638's `Script`). Its time is the
  document's and the session's at once, so "paused at 2.3 s" is every frame drawn at 2.3 s: with no input, after the
  drag, and after the drag and R. The ease of 1.2 s ends at 1.9 s. Only its pictures are compared; the camera the
  window's replies report isn't tested.
- **Waiting.** A page is settled once its view, time, address and canvas box are the same for 60 frames in a row. No
  test sleeps.

## Where the expected values come from

- **The scene.** Six linear channels move the camera's position and target over 4 s. `channelsAt(t)` works the pose
  out from the same keys, and `orbitOf` its azimuth, elevation and distance about the target, by the design's orbit.
- **The offsets.** The issue's own comparison: the same scene with its channels taken out and the pose at t written
  into the camera, dragged by the same drag. It turns by 50° and tilts by 10° (200 and 40 px at 0.25° a px). The
  design doesn't state the signs, so they are read from that camera, which the base turns correctly.
- **The turned picture.** It must be the still camera's turned picture. The two poses are rounded apart, so at most
  0.5% of the pixels may differ by more than 8 levels; a drag must change at least 5%. The frame after a reset is
  compared byte for byte.
- **Tolerances of the reported view.** 0.1° and 0.01 m, for an address that keeps 6 digits and channels in f32.
- **`base-frames.json`.** Criterion 4's hashes, to be recorded from the base. They are still empty, so both tests of
  `untouched.test.ts` fail until then (Not run yet). Another GPU, or a Chrome that draws differently, needs them
  recorded again from the base.

## Not run yet

The suite is type-checked and has never run: a test grant asked for with `--wait 180` didn't come, and neither did a
build grant in 30 minutes, on 22 and 23 December 2026. So there is no `BASE-FAILURE.txt`, no program has read the
fixtures, and the two shares of pixels below which pictures count as one view, or above which as another, are chosen,
not measured. Still to do, at base commit `0f03ae920f`:

1. Run `untouched.test.ts`. Its failures print the six hashes of the untouched frames; `base-frames.json` takes them as
   `{ "page": { "0.5 s": "<hash>", "2.3 s": "<hash>", "3.4 s": "<hash>" }, "window": { the same three times } }`.
2. Run the suite and save its redacted output as `BASE-FAILURE.txt`. The first two tests of `page.test.ts` and both of
   `window.test.ts` should fail because the drag leaves the picture as it was or the view stays off the channels'
   pose; the third of `page.test.ts` and both of `untouched.test.ts` should pass.

## Criteria to tests

| Criterion | Test | Wrong program, for the implementer to plant as `twins/<name>/lines.json` |
|---|---|---|
| `#6302.71dc12f1` | `page.test.ts`, first: at 2.3 s the drag changes the bytes, gives the still camera's turned picture and the right view, and R brings back the paused bytes | `channels-over-the-viewers-pose`: the base, which evaluates the channels over the viewer's pose |
| `#6302.915156ff` | `page.test.ts`, second: dragged at 0.5 s and played to 3.4 s, the view in every frame seen is the channels' pose at its t plus the offsets, and so is the picture at 3.4 s; third: the same check refuses both wrong programs' views | `offsets-on-the-opening-pose`: the offsets sit on the pose at 0 s; `offsets-on-the-drags-pose`: they sit on the pose where the drag happened |
| `#6302.11311326` | `window.test.ts`: the first test's drag and reset at 2.3 s, and the turned frames at 1 s and 3.4 s | `window-channels-over-the-viewers-pose`: the base's window |
| `#6302.2d0175e4` | `untouched.test.ts`: the page's and the window's frames at 0.5, 2.3 and 3.4 s hash as on the base, and with the camera 0.05 m aside none does | `untouched-camera-a-little-aside`: with no input the view is drawn from 0.05 m aside |

## Run

```
node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6302 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/6302/tsconfig.json
```
