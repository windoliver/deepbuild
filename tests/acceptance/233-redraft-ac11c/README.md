# #233 AC11, third blind redraft

Written blind from the issue, the design and base commit d713d8447.

Criterion `#233.f4f81b7b` (AC11): "Budgets, on the reference Mac in the local preflight, compared with the merge base: a math@1 document costs nothing per frame beyond the items it expands into, its frame time equal, under the frame-budget rule, to that of its expansion written by hand; a planted pack that expands again each frame adds work and fails, naming the recipe"

## The documents

A 1920 × 1080 film naming `deepbuild/math@1.0.0`: `math.axes {x_range: [−3, 3, 1], y_range: [0, 9, 3], x_length: 8, y_length: 5}` and `math.plot {axes, f: x^2}`, with the expanded x scale's domain keyed from [−3, 3] to [−5, 5] over its 5 s, so every frame has work. Its expansion written by hand is built from the `deep show` reply's `expansions`: each instance replaced by the derived items it wrote (kept as a `group@1` when they hang from it, as the canvas draws it), the recipe's channels joined, and the same key. Both are presented through `deep-show run` (release build of the `full` set).

## Tests (`budgets.test.ts`)

- `AC11 #233.f4f81b7b each frame of a math@1 document runs no operator its expansion written by hand doesn't, and a planted pack that expands again each frame fails naming the recipe`: `eval` both documents at 0, 1/60, 1, 2.5 and 5 s; every operator node that ran for the math@1 document must have a counterpart (operator and item) in the hand-written frame. The same run under the scenario's planted `math_expands_each_frame` must show extra work, named by the recipe `math.axes`.
- `AC11 #233.f4f81b7b on the reference Mac, compared with the merge base, a math@1 document's frame time at p95 equals its hand-written expansion's under the frame-budget rule`: one warm-up run, then five `deep-show run` processes, each presenting both documents and timing 300 frames at 60 fps after 60 warm-up frames, the order alternating. Each run's p95 `frame_ms` of the math@1 document over the hand-written one is judged by `scripts/benchmark.mjs`'s `judgeLimit` against 1.05: PASS when all five are within, FAIL when all five are over by more than the margin, otherwise INCONCLUSIVE (and off the reference Macs a reading, never a pass). The merge base's own release build then runs the same five; neither document's p50 may be more than 50% above the merge base's.

## Twins (`twins.json`)

- `expands-each-eval`: the planted per-frame expansion in `eval` runs for every document, not only under its planted name; the first test fails, naming `math.axes`.
- `expands-each-frame`: each timed frame checks the document's packs again inside the frame's measured time; the second test's ratio goes over its limit on the reference Mac.

## Run

`node scripts/throttle.mjs test --wait <min> -- npx vitest run tests/acceptance/233-redraft-ac11c` on a reference Mac. It runs alone (`lane.json`): it times frames and builds deep-show twice in release.
