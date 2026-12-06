# #233 AC11, first blind redraft

Written blind from the issue, the design and base commit e496503af.

## The criterion

`#233.f4f81b7b` (AC11): "Budgets, on the reference Mac in the local preflight, compared with the merge base: a math@1 document costs nothing per frame beyond the items it expands into, its frame time equal, under the frame-budget rule, to that of its expansion written by hand; a planted pack that expands again each frame adds work and fails, naming the recipe"

## The surface

`deep-show run`, the canvas core's scenario binary, with the first-party packs `deepbuild/math` and `deepbuild/verbs` installed from `packs/`. The math@1 document is the issue's first criterion's figure: `math.axes {x_range: [−3, 3, 1], y_range: [0, 9, 3], x_length: 8, y_length: 5}` with `math.plot {f: x^2}` on it, beside a square a channel moves over 5 s so that every frame differs. Its expansion written by hand is the document with each instance replaced by the derived items and channels the check's `expansions` reply reports for it, the derived IDs' dots written as `__`, and no `packs`: the same primitives, written as an agent would write them without the pack.

## The tests

- `frame-work.test.ts`, in a debug build on any machine: both documents presented in one run and evaluated at six times. At each time, every node that ran for the math@1 document must be matched, by operator, module, phase and item, by one that ran for the hand-written expansion; any left over is work beyond its items, and the test fails listing it with its recipe. The same run with the scenario's `planted: math_expands_each_frame` must add work at those frames, and that work must name `math.axes@1` and `math.plot@1`.
- `frame-time.test.ts`, in a release build: one warm-up, then five runs, each one process evaluating both documents at 120 times over the 5 s, alternating which goes first; each run's reading is the math@1 document's summed `frame_ms` over the hand-written expansion's. `judgeLimit` in `scripts/benchmark.mjs` judges the five ratios against 1.05 with each run's idle cores: FAIL fails, anything other than PASS (off the reference Macs, a loaded run) is INCONCLUSIVE, never a pass.

## The twin

`expands-every-frame` inverts the planted test in `crates/deep-show/src/frames.rs`, so every math@1 document is expanded again each frame and the planted one isn't: `frame-work.test.ts` fails on both counts.

## Not settled from the issue and the design

- "compared with the merge base": the timing compares the math@1 document with its hand-written expansion in the same build, not with a build at the merge base, since the hand-written expansion is the baseline the criterion names.
- "equal, under the frame-budget rule": read as `judgeLimit`'s rule on five runs, with a ratio of 1.05 as "equal"; the design states no tolerance.
- The frame time is deep-show's CPU `frame_ms` of `eval`, not deep-gpu's GPU time.
