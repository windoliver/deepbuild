# Second blind redraft of #233's AC11

Written blind from the issue, the design and base commit e496503af.

## The criterion

`#233.f4f81b7b` (AC11): "Budgets, on the reference Mac in the local preflight, compared with the merge base: a math@1 document costs nothing per frame beyond the items it expands into, its frame time equal, under the frame-budget rule, to that of its expansion written by hand; a planted pack that expands again each frame adds work and fails, naming the recipe"

## The documents

The math@1 document holds `math.axes {x_range: [−3, 3, 1], y_range: [0, 9, 3], x_length: 8, y_length: 5}`, `math.plot {f: x^2}` on it, and a plain square a channel moves for 5 s, so every frame has work. Its expansion written by hand is the same document with each instance replaced by the derived items and channels its `deep show` reply's `expansions` report (an instance its derived items hang from stays as a `group@1`), each derived ID's dots written as `__`, and no `packs`.

## What each test judges

- `ac11-per-frame.test.ts`: release `deep-show run` presents each document and evaluates it at 0.5 s, 0.55 s and 2.5 s. At each time, every node `eval` reports as `ran` for the math@1 document must have a counterpart (operator, module, phase, item) among the expansion by hand's. Any extra node fails the test, listed under the recipe it belongs to (the instance's kind, such as `math.axes@1`). Any machine.
- `ac11-frame-time.test.ts`: release `deep-gpu run` times both documents with `frame_budget` at 1920 × 1080, 60 fps for 5 s, five runs after warm-up, under a timed grant, in look `clean`. The math@1 document's five GPU p95 values are judged by `scripts/benchmark.mjs`'s `judgeLimit` against the slowest of its expansion by hand's five. PASS when all five are within; FAIL when all five are over by more than the margin; anything else, including any machine that isn't a reference Mac, fails as INCONCLUSIVE, never a pass.

## The twin

`expands-each-frame` makes `deep-show`'s `eval` run the math@1 pack's expansion again on every frame, whatever the scenario plants. Each frame then reports a `pack.expand` node for each instance. `ac11-per-frame.test.ts` fails on it, naming `math.axes@1` and `math.plot@1`.

## What the issue and design leave open

- "Compared with the merge base" is read as the preflight's perf lane comparing its readings with the merge base's. These tests compare the math@1 document with its expansion by hand on the same build, which is what "equal … to that of its expansion written by hand" asks.
- "Equal" is judged one way only: the math@1 document must not be slower than its expansion by hand. Being faster is not a failure.
- `frame_budget` takes all five runs in one process, so the one idle-core reading and load taken around it stand for each of the five runs.
- The twin adds work to the nodes `eval` reports, not to the timed GPU frames. So only the per-frame test fails on it.
