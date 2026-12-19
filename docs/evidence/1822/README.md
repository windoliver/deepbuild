# #1822 evidence: animation.limits on a walk, and on the same walk bent past the elbow

Recorded on this Mac: the render-back frames at this PR's head before main's last merge (7aabefed72), the window at db417c2869. `record.test.ts` builds a mannequin from the blind suite's humanoid rig, `tests/acceptance/1822/rig.ts`: each joint gets a box from itself to its child. It maps the mannequin with the real `bone_map` tool. A document then places it twice, once playing `walk` and once playing `walk_bent`, in a lit scene. In `walk_bent`, `lower_arm_l` reaches 140° at its keys at 0.4 s and 0.6 s, and 160° at 0.5 s, between them. The humanoid profile holds the elbow's swing within [0, 150].

![The stills](https://github.com/windoliver/deepbuild/blob/3788c3435a0fe78626d5a70f8f3f13d6246a6b56/docs/evidence/1822/walks-1822-stills.png?raw=true)

[walks-1822.mp4](https://github.com/windoliver/deepbuild/blob/3788c3435a0fe78626d5a70f8f3f13d6246a6b56/docs/evidence/1822/walks-1822.mp4?raw=true) plays the document three times at a quarter of its speed. It holds 61 render-back frames, one every 0.02 s of document time. [walks-1822-frame.png](https://github.com/windoliver/deepbuild/blob/3788c3435a0fe78626d5a70f8f3f13d6246a6b56/docs/evidence/1822/walks-1822-frame.png?raw=true) is its frame at 0.5 s.

## What the pictures show

| Run | The walk | The bent walk |
|---|---|---|
| This PR's `deep-show` | PASS | FAIL: `lower_arm_l` swing 160.0° past [0, 150] at 0.50 s, clip `walk_bent` |
| Planted `limits_keys_only`, which reads the clip's keys only | PASS | PASS: it misses the peak between keys |
| main at edf161581c | BLOCKED `module_missing` | BLOCKED `module_missing`: main has no `animation.limits` |

- Each verdict is a real `deep-show` run of a claim whose requirements are `animation.limits` on the two items, with `from` set to the mapped profile.
- The top-down close-up shows the forearm folded back about 40° off the upper arm at the keys (140°). At 0.5 s it lies nearly against the upper arm (160°).
- The pictures are render-back: the hub's `deep show --t <time> --snap` at 1280×720, drawn on the GPU offscreen. The app's canvas panel shows these same frames; #3807's recording matched the window and render-back by pixel hash.

## The app window

![The window at 0.51 s](https://github.com/windoliver/deepbuild/blob/765e372edcd6734230d78911e0946c385783e27c/docs/evidence/1822/walks-1822-window-frame.png?raw=true)

[walks-1822-window.mp4](https://github.com/windoliver/deepbuild/blob/765e372edcd6734230d78911e0946c385783e27c/docs/evidence/1822/walks-1822-window.mp4?raw=true) holds 218 frames of `deep-app --canvas`'s real window, recorded as #3807's is. The panel was set to a quarter of its rate, then seeked to 0 and played at 1 s, 7 s and 13 s. Each frame is captioned with the document time the panel reported. Its right half is render-back's top-down view of the elbow at the nearest 0.02 s. [walks-1822-screen.png](https://github.com/windoliver/deepbuild/blob/765e372edcd6734230d78911e0946c385783e27c/docs/evidence/1822/walks-1822-screen.png?raw=true) is the screen's own capture of the window during the run.

- The window's document carries one driver more than the walks the verdicts are on: `items/floor/at/pos/1` set to `-0.01 + 0 * t`, which holds the floor where it is. Without it, the panel drew one frame for each play and held it (0.004 s, 0.008 s, 0.012 s). A glTF animation placed as a `from_asset` clip leaves a frame valid for the clip's unread span, a million seconds. That is main's, filed as #6136. The driver's time input keeps the frame valid for one flick only while the transport runs.
- Past the 1.2 s span the panel holds a frame at 1.21 s, in which both figures stand in the bind pose; render-back at 1.2 s holds the last key. That is noted on #6136, not traced.

## Run it again

```
scripts/lease cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked -p deep-hook --bin deep-hook
DEEP_1822_MAIN_SHOW=<main's deep-show> node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/1822 --testTimeout=3600000
node docs/evidence/1822/shoot.mjs
```

`DEEP_1822_MAIN_SHOW` names a `deep-show` built from main, in a target folder of its own, with a `commit` file beside it. The recording writes to the temp folder's `deep-1822-evidence`. `shoot.mjs` composes the pictures and the video under `out`, with #3807's `compose.swift` for the captions and ffmpeg for the video.
