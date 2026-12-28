# #4818 evidence: the estimate against the GPU, before and after

All readings are from the reference Mac17,10 (Apple M5 Max, 64 GB) on Dec 5, 2026. The machine was on battery, with thermal state "fair" and a one-minute load of 28 to 54 from other worktrees.

## scene3d's passes at every size the bench times

![estimate before and after](https://github.com/windoliver/deepbuild/blob/218b175a7fa67ebbbf72561d29d63b3a54706a4c/docs/evidence/4818/estimate-before-after.png?raw=true)

- **Measured:** the bench run that wrote the shipped `costs.json` (`node benchmarks/canvas.mjs costs --write`). Each dot is the median of frames 11 to 60 of a live view of a showpiece of 8 boxes.
- **Before and after:** `deep_query` `what: cost` from a `deep-show` built at this PR, on `benchmarks/canvas/showpiece.json` resized to each size.
  - Before: run with main's `costs.json`. Main's file has no traffic fields, so `pixels_ns` falls back to `ns_per_px × px`, which is main's estimate.
  - After: run with this PR's `costs.json`.

At 3,456 × 2,234:

| Pass | Measured | Before | After |
|---|---|---|---|
| `scene3d.output` | 2.652 ms | 1.870 ms (−29%) | 2.486 ms (−6%) |
| `scene3d.geometry` | 1.226 ms | 0.736 ms (−40%) | 1.212 ms (−1%) |

## The effects passes, same run

The effects passes are estimated by arithmetic on each costs file, with the same formula as `pixels_ns`. Times are in ms.

| Pass | Size | Measured | Before | After |
|---|---|---|---|---|
| effects.grid | 1,280 × 800 | 0.160 | 0.240 | 0.197 |
| effects.grid | 1,920 × 1,080 | 0.410 | 0.432 | 0.347 |
| effects.grid | 3,456 × 2,234 | 0.986 | 1.464 | 1.156 |
| effects.shadow | 1,280 × 800 | 0.104 | 0.147 | 0.124 |
| effects.shadow | 1,920 × 1,080 | 0.284 | 0.262 | 0.241 |
| effects.shadow | 3,456 × 2,234 | 0.697 | 0.881 | 0.804 |
| effects.particles | 1,280 × 800 | 0.043 | 0.077 | 0.047 |
| effects.particles | 1,920 × 1,080 | 0.053 | 0.106 | 0.049 |
| effects.particles | 3,456 × 2,234 | 0.049 | 0.260 | 0.055 |
| effects.outline | 1,280 × 800 | 0.058 | 0.082 | 0.073 |
| effects.outline | 1,920 × 1,080 | 0.154 | 0.148 | 0.129 |
| effects.outline | 3,456 × 2,234 | 0.372 | 0.500 | 0.428 |
| effects.glow | 1,280 × 800 | 0.255 | 0.349 | 0.279 |
| effects.glow | 1,920 × 1,080 | 0.499 | 0.516 | 0.387 |
| effects.glow | 3,456 × 2,234 | 0.803 | 1.413 | 0.970 |

At full display every effects pass is closer to the measured time after the change, and each still sits above it. At 1,920 × 1,080, grid, shadow, outline and glow come out 15 to 22% under. Glow's time doesn't grow in proportion to its pixels, because it blurs over a chain of smaller targets. The effects readings in this run are noisy as well: grid read 1.118 ms at 3,024 × 1,964, more than at the larger 3,456 × 2,234.

## No real document changes its verdict

Every document committed in the repository that names a budget class below export, has a size and has items was shown twice through `deep-show run --costs` with `include: ['issues']`: once with main's costs file and once with this PR's. That is 73 documents, from benchmark fixtures, parity fixtures, packs, films and acceptance fixtures. All 73 are accepted both times. None gains or loses an `over_budget` refusal.

Nothing a person sees in the app changes for these documents, so no screenshots of the app are attached. What changes is the time each document is estimated at.
