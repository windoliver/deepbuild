# #6136 evidence: the app panel plays a glTF animation, on main and with this change

Recorded on this Mac on Dec 20, 2026, from `deep-app --canvas`'s real window. `record.test.ts` shows one document in two builds of the app and replays the same hub inputs into both:

- **Before:** main's app, built at `a98f272d5d` with `canvas-fixture`.
- **After:** this PR's app.

## The document

A clock hand, skinned to a two-joint glTF rig, whose only motion is the glTF animation `turn`. It is placed as a `from_asset` clip from 0 s over a 1.2 s transport that doesn't loop. Its keys turn the hand 90° clockwise every 0.3 s, so the hand's angle reads the document time the panel shows. The face, the twelve ticks and the sky don't move.

The hub sets the panel's rate to 0.25 at 0.5 s, then seeks to 0 and plays at 1 s. The run lasts 7 s, and the window is captured 12 times a second.

![The window about 3 s into the run](https://github.com/windoliver/deepbuild/blob/6c209c0204f1e823d238dff568bbe2f1f67c7321/docs/evidence/6136/clock-6136-window-frame.png?raw=true)

[clock-6136-window.mp4](https://github.com/windoliver/deepbuild/blob/6c209c0204f1e823d238dff568bbe2f1f67c7321/docs/evidence/6136/clock-6136-window.mp4?raw=true) is the recording at its own speed. Main's window is on the left and this PR's is on the right. Each frame pairs this PR's capture with main's nearest capture in time.

| App | Window frames from the seek and play | Distinct view frames | Document time shown |
|---|---|---|---|
| main at `a98f272d5d` | 487 | 2 | held at 0.003 s |
| this PR | 652 | 406 | runs from 0.002 s to 1.202 s, the end of the transport |

## What the pictures show

- **Main holds.** Its panel draws four frames in the whole run: t = 0 and 0.584 s when the document first shows, then 0 and 0.003 s at the seek and play. From then on the hand stays at 12, at t = 0.003 s.
- **This PR plays.** The hand turns clockwise at a quarter of the document's speed. At 2.99 s into the run it shows t = 0.491 s, near 5 o'clock; at 4.66 s it shows t = 0.908 s, just past 9. Each angle matches the keys (0.491 s is −147°, 0.908 s is −272°).
- **At the end** the PR's hand is back at 12. The turn's last key is a full turn, which is also the rig's bind pose, so these pictures don't show whether the panel holds the last key or the bind pose past the span. The issue lists that as seen, not traced.

## The blind suite, in the same window

`tests/acceptance/6136` on this PR's app, 2 of 2:

| Case | Play 1 | Play 2 |
|---|---|---|
| the app | advances at the session rate: 344 view frames in 345 window frames | advances at the session rate: 330 in 335 |
| planted `reads_unread_asset_span` | holds one frame at 0.002 s: 1 view frame in 348 window frames | holds one frame at 0.004 s: 1 in 327 |

The blind job's own base run was BLOCKED on a locked screen, and its base binaries were deleted before a rerun. The plant is the base's rule, and main's app holds the same way in the recording above.

## Run it again

```
scripts/lease cargo build --locked --release -p deep-app --bin deep-app --features canvas-fixture
scripts/lease cargo build --locked --bin deep-show
scripts/lease cargo build --locked -p deep-hook --bin deep-hook
DEEP_6136_MAIN_APP=<main's deep-app> node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root docs/evidence/6136 --testTimeout=3600000
node docs/evidence/6136/shoot.mjs
```

`DEEP_6136_MAIN_APP` names a `deep-app` built from main with `canvas-fixture`, with a `commit` file beside it. Without it, the left side is this head with the plant. The recording writes to the temp folder's `deep-6136-evidence`. `shoot.mjs` composes the pictures and the video under `out`, with #3807's `compose.swift` for the captions and ffmpeg for the video. The window test needs the screen unlocked; with it locked, the test skips as BLOCKED.
