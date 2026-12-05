# #4364 evidence: the same picture, a faster wrapper

The change is meant to be invisible on screen. These files compare the merge base `64dbbd524` (main when PR #4755 merged it) with the branch at `585dc7c9d`.

## The drop, drawn by both builds

`deep-gpu run` drew #1921's 800-body drop (`dropScene()`, through `forGpu`) with a `view3d` call:
- 640×360, #484's plain look;
- 300 frames at 60 fps (5 s, 600 physics steps);
- `capture: "every"`.

Each side used its own release build of `deep-gpu` from its own tree. Each build steps the physics through its own `deep-physics-rapier`.

All 300 frames match between the builds, by `pixel_hash` and by final PNG bytes. 156 of them are distinct: the pile last moves at frame 156.

The difference panel is |base − branch| × 32. It peaks at luma 16, which is black. As a control, two consecutive base frames (50 and 51) give a peak of 235.

- `drop-frames.png`: frames 0, 45, 90 and 156.
- `drop-base-vs-branch.mp4`: all 300 frames in real time, then a 1.5 s hold on the settled pile.

Labels sit in strips outside the frames.

## Wrapper time

`wrapper-time.png` and `timing.json` come from release `deep-physics` builds of both trees. The two builds alternated, 10 runs a side, each a `time` call over the same drop.

The base has no solver timer. So the base's wrapper time is its whole time less the branch's median `solver_ms`, the same rule #4364's `ac4` uses.

| | Merge base | Branch |
|---|---|---|
| Wrapper time, 600 steps (median) | 79.5 ms | 22.9 ms (−71%) |
| Whole time, 600 steps (median) | 165 ms | 108 ms |

The 1-minute load was 13–22 on 18 cores, so these are readings on a shared machine, not a budget result.
