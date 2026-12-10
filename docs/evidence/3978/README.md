# #3978 evidence: islands stepped in lanes, the same bits on any thread count

Every picture is the canvas's own drawing (`deep-gpu run`, `view3d`, 960 × 540) of a world from `tests/acceptance/3978/helpers.ts`, posed from a release `deep-physics` bake of the branch at `ee662e140`. Captions sit in strips outside the frames.

## The colliding stacks (criterion 3)

`meeting()`: two columns of three blocks slide together, touch at step 120 and bounce apart.

- Blue is `pa0`'s island and orange is `pb0`'s. Purple means the bake's `islands` list for that step names `pa0` alone, so the two columns are one island.
- The bake names two islands at steps 100 and 119, one at steps 120 to 122, and two again from step 123.
- `merge-split-1-vs-4-threads.mp4` shows all 241 steps from the 1-thread bake (left) beside the 4-thread bake (right). The video slows down for steps 112 to 130.
- All 241 frames have equal pixel hashes on both sides, and 241 of them are distinct. The two bakes have equal step hashes and an equal `occurrences_hash`. They report `threads_used` 1 and 2: the world has 2 lanes.
- `merge-split-steps.png` shows steps 100, 119, 121, 123 and 200 from the 4-thread bake.

## The 10,000-body world (criteria 1 and 2)

`ten-thousand-lanes.png` shows `tenThousand()` at step 60, baked on 4 threads (`threads_used` 4).

- The bake lists 80 awake islands: 40 walls and the 40 balls bouncing on them. None of the 6,000 crates is listed, because they are all asleep. They are drawn grey.
- Each color is one lane. The lane rule puts wall s in lane s mod 8, and lane l steps on thread l mod 4. A ball joins its wall's lane when it lands on it.

## Criterion 2's line

The blind suite's one reading, at a 1-minute load of 15.2 on 18 cores:
- 4 threads: p95 4.904 ms, wall 2686.9 ms.
- 1 thread: p95 15.539 ms, wall 8619.5 ms.
- The 4-thread run took 0.312 of the 1-thread time, so the ratio line (0.45) is met. The p95 line (2.0 ms) is not.

The solver alone sets a floor above the p95 line:
- Each step's `solver_ms` is the time inside Rapier's own step, summed over the lanes. A quarter of it is what each of 4 threads would carry with perfect balance and no other work.
- In three 4-thread runs at load 43 to 48, that quarter was above 2.0 ms on all 600 steps of each run. Its lowest value was 3.96 ms, and its median was 4.6 to 4.95 ms.
- In the suite's quieter reading, the 1-thread step averaged 14.4 ms, about 80% of it in Rapier. That puts the floor near 2.9 ms.

The work outside Rapier is smaller. One instrumented run at load 16 read a median of 0.12 ms a lane for finding islands and 0.79 ms for the serial merge.

A sweep that tests only moving islands in the merge gave the same bits, but it retired more instructions on this world (166.5 billion against 162.0 billion over 600 steps), so it was dropped.

Reaching 2.0 ms on 4 threads would need a faster single-lane solver step, not more lane work.

## The line at 5.0 ms (owner call, Dec 7)

The owner lowered the p95 line to 5.0 ms, the measured 4-thread reading above. The criterion's new id is `#3978.6dbf5b22`, and its blind redraft is `tests/acceptance/3978-redraft-6dbf5b22/`. The first draft's `ac2-step-time.test.ts` now runs by hand (`scripts/lanes-lists.mjs`, `redrafted`).

The redraft's one reading on this branch is INCONCLUSIVE. The 1-minute load was 24.9 and 25.0 on 18 cores, with 1.11 and 1.96 idle cores, and the thermal state was fair:
- 4 threads: p95 8.960 ms, wall 4204.7 ms.
- 1 thread: p95 31.430 ms, wall 13425.6 ms.
- The ratio was 0.313, against the 0.45 line.
