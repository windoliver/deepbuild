# #1822 evidence: animation.limits on a walk, and on the same walk bent past the elbow

Recorded on this Mac at this PR's head. `record.test.ts` maps a mannequin with the real `bone_map` tool and places it twice in a lit scene: once playing `walk` and once playing `walk_bent`.

## The figure and its walk

The mannequin is the blind suite's humanoid rig, `tests/acceptance/1822/rig.ts`: its skeleton, with its rest in the profile's T-pose, and its two clips. Three changes make it read as a person walking, and none touches the elbow that is judged:

- **Shape.** Each bone gets a box shaped as a body part: pelvis, abdomen, chest, neck, head, limbs and feet.
- **Arms.** In both clips each upper arm hangs 84° down from the T and swings 15° opposite its leg. The rig's own walk swings the arms at shoulder height.
- **Hips.** The hips dip at each key, so the lower foot meets the floor.

`walk_bent`'s forearm curve is the blind suite's own. `lower_arm_l` reaches 140° at its keys at 0.4 s and 0.6 s, and 160° at 0.5 s, between them, about the rig's elbow axis. With the arm hanging, that axis runs across the body, so the forearm flexes forward. At 160° it folds flat against the upper arm. The humanoid profile holds the elbow's swing within [0, 150].

![The stills](https://github.com/windoliver/deepbuild/blob/485d0123ad91ef0295fe0307402e55f89b27c21c/docs/evidence/1822/walks-1822-stills.png?raw=true)

[walks-1822.mp4](https://github.com/windoliver/deepbuild/blob/485d0123ad91ef0295fe0307402e55f89b27c21c/docs/evidence/1822/walks-1822.mp4?raw=true) plays the document three times at a quarter of its speed. It holds 61 render-back frames, one every 0.02 s of document time. [walks-1822-frame.png](https://github.com/windoliver/deepbuild/blob/485d0123ad91ef0295fe0307402e55f89b27c21c/docs/evidence/1822/walks-1822-frame.png?raw=true) is its frame at 0.5 s.

## What the pictures show

| Run | The walk | The bent walk |
|---|---|---|
| This PR's `deep-show` | PASS | FAIL: `lower_arm_l` swing 160.0° past [0, 150] at 0.50 s, clip `walk_bent` |
| Planted `limits_keys_only`, which reads the clip's keys only | PASS | PASS: it misses the peak between keys |
| main at edf161581c | BLOCKED `module_missing` | BLOCKED `module_missing`: main has no `animation.limits` |

- Each verdict is a real `deep-show` run of a claim whose requirements are `animation.limits` on the two items, with `from` set to the mapped profile. The runs read this mannequin, not the blind suite's rig; the blind suite proves the same verdicts on its own rig.
- The upper row shows the two walks from their left. The lower row shows the bent walk's left arm from its side: the forearm angles up and forward at the keys, and lies against the upper arm at 0.5 s.
- The pictures are render-back: the hub's `deep show --t <time> --snap` at 1280×720, drawn on the GPU offscreen.

## The app window

![The window at 0.5 s](https://github.com/windoliver/deepbuild/blob/485d0123ad91ef0295fe0307402e55f89b27c21c/docs/evidence/1822/walks-1822-window-frame.png?raw=true)

[walks-1822-window.mp4](https://github.com/windoliver/deepbuild/blob/485d0123ad91ef0295fe0307402e55f89b27c21c/docs/evidence/1822/walks-1822-window.mp4?raw=true) holds 182 frames of `deep-app --canvas`'s real window, recorded as #3807's is.
- **Playback.** The panel was set to a quarter of its rate, then played from 0 at 1 s, its transport looping.
- **Captions.** Each frame is captioned with the document time the panel reported.
- **Right half.** Render-back's side view of the bent arm at the nearest 0.02 s.

[walks-1822-screen.png](https://github.com/windoliver/deepbuild/blob/485d0123ad91ef0295fe0307402e55f89b27c21c/docs/evidence/1822/walks-1822-screen.png?raw=true) is the screen's own capture of the window during the run.

The window's document differs from the verdicts' in two ways:
- **A no-op driver.** It sets `items/floor/at/pos/1` to `-0.01 + 0 * t`, which holds the floor where it is. Without it, the panel drew one frame for each play and held it (0.004 s, 0.008 s, 0.012 s). A glTF animation placed as a `from_asset` clip leaves a frame valid for the clip's unread span, a million seconds. That is main's bug, filed as #6136. The driver's time input keeps the frame valid for one flick only, while the transport runs.
- **`loop: wrap`.** Past the 1.2 s span, a panel that doesn't loop holds a frame in which the figures stand in the bind pose, while render-back at 1.2 s holds the last key. That is noted on #6136 and not traced. The looping window never reaches it.

## Run it again

```
scripts/lease cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked -p deep-hook --bin deep-hook
DEEP_1822_MAIN_SHOW=<main's deep-show> node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/1822 --testTimeout=3600000
node docs/evidence/1822/shoot.mjs
```

`DEEP_1822_MAIN_SHOW` names a `deep-show` built from main, in a target folder of its own, with a `commit` file beside it. The recording writes to the temp folder's `deep-1822-evidence`. `shoot.mjs` composes the pictures and the video under `out`, with #3807's `compose.swift` for the captions and ffmpeg for the video. The window test needs the screen unlocked; with it locked, the test skips as BLOCKED.
