# Acceptance tests for #3266: film.motion, readings of how an item moved, turned or grew

These tests were written before any implementation existed, by a job that never saw one. It had issue #3266 (its
opening paragraph, Scope, `Runs on:` line, seven acceptance criteria and Proof line), the design sections it links
(`node scripts/design-section.mjs --issue 3266`) and those they lean on, and base commit `78ec768d5`. No other
branch, worktree, stash, pull request or issue page was read.

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job
(design: Dogfooding). One file and one test per criterion, each holding the planted wrong check its criterion names.

**Run at the base, by the job's caller.** The machine builds one cargo job at a time through a queue, so this job
started no build and no `deep-show`, and `node_modules` was absent in its worktree, so no type-check ran. Every
judge was run against planted rows in plain node (`node --experimental-strip-types`), and the fixtures' numbers were
printed and checked. `BASE-FAILURE.txt` is left to the caller.

## What was read

- Issue #3266, from `gh issue view 3266`.
- `docs/canvas-primitives.md`: Check input; Cue list `cues@1`; Film audit; Film brief: defaults, treatment and asks;
  Units and axes (2D in u, y down; 3D right-handed, +Y up); The path grammar; Camera `camera@1`; Shot; Channel and
  key; Driver.
- `docs/technical-design.md`: Document check.
- At the base: the suite `tests/acceptance/3225/` (this layout, `deep-show run`, `verdict`, the budget test, copied
  in part since suites don't import each other), and the film forms of `222/` (cues, channels), `407/` (a 2D
  camera and its shot), `162/` (a driver on `time`) and `553/` (a perspective `camera@1`).
- `scripts/proof-change.mjs` (`criterionId`).

Every expected value comes from the issue.

## Run them

From the checkout's root, one file at a time:

```sh
cargo build --locked --bin deep-show
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3266 --no-file-parallelism ac1-carry.test.ts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3266 --no-file-parallelism ac2-turn.test.ts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3266 --no-file-parallelism ac3-order.test.ts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3266 --no-file-parallelism ac4-there-and-back.test.ts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3266 --no-file-parallelism ac5-far-side.test.ts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3266 --no-file-parallelism ac6-toward.test.ts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3266 --no-file-parallelism ac7-budget.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/3266/tsconfig.json
rm -rf tests/acceptance/3266/node_modules
```

- Each file takes `deep-show` from `DEEP_BIN_DIR`, else from `target/debug/` (in `CARGO_TARGET_DIR` when set), and
  fails `BLOCKED:` when it isn't there. Only `ac7-budget.test.ts` starts cargo, a release build, and only where
  `scripts/benchmark.mjs`'s `judgeLimit` says this machine can judge a timing now.
- A test that can't decide fails with `INCONCLUSIVE:` or `BLOCKED:`; it never passes or skips.
- `lane.json`: the folder runs alone, for the budget's timing; `ac7-budget.test.ts` is its timed file.

## The surface under test

The working agent's `deep_show` of a film, then `{"call": "verdict", "claim"}` on a claim whose locked definition
holds the requirements, as #3225's suite drives `scene.relations`. The expected readings sit in the definition,
never in the document. At the base a `film.motion` requirement is BLOCKED `module_missing`.

### The check input

```json
{"kind": "film.motion", "of": "sq", "over": ["0s", "2s"], "expect": [{"moves": {"dir": "right", "by": [399.999, 400.001]}}]}
```

A reading is an object with one key, the reading's name: `{"moves": {"dir", "by"}}`, `{"moves": {"toward": ID}}`,
`{"turns": {"dir", "by"}}`, `{"grows": {"by"}}`, `{"order": {"a", "b", "rel"}}`. A reading may carry its own
`"of"` beside that key, which names the item it reads in place of the check's `of`: the order's `a` and `b` read two
items, and the budget's 64 readings read 64 items. `over` is two time literals.

### The verdict's row

- `result`: PASS when every reading holds, FAIL when one doesn't.
- `results`: one object per reading of `expect`, in its order, with `held` true or false. For criterion 4 the result
  also has `actual` (the net change, a reading) and `peak` (the furthest it went, a reading); the tests read the
  first number under a key `by` in each, and the words in `peak`.
- `issues`: a `film.motion_missed` with `ids` (holding the item read) and `actual`. The tests read `actual` loosely:
  the words (keys and strings) and numbers anywhere in it. A time may be a number of seconds, of flicks, or a literal
  `"0.2s"` / `"200ms"`.
- `timing.check_ms`, in ms, for criterion 7.
- AC1's hash is SHA-256 of the canonical JSON (keys sorted) of the row's whole `results`.

### The planted checks (the scenario's `planted`)

| Name | The wrong check | Criterion |
|---|---|---|
| `motion_reads_start_and_middle` | Reads each value at the span's start and its middle and takes the change between them as the reading, with no peak of its own beyond that change; everything else as shipped. | AC4 |
| `motion_reads_world_axis` | Reads a move's direction on the world axes (+x right, +y up in 3D) and never through the shot's camera; everything else as shipped. | AC5 |

## Criteria to tests

| ID | File | What it asserts |
|---|---|---|
| `AC1 #3266.1145fd97` | `ac1-carry.test.ts` | A square at y = 540 carried from x = 200 to 600 over [0 s, 1 s], linearly, written as a cue (`set` `at/pos`, `ease: linear`), as a vec3 channel and as a driver on `time`: in each, `moves right` by [399.999, 400.001] PASSes and `moves left` FAILs with a `film.motion_missed` naming `sq`, `right` and 400 within 1e-3; the three rows' results hash equal. |
| `AC2 #3266.170ffeb7` | `ac2-turn.test.ts` | `at/rot/2` from 0 to 90 reads `turns cw` 90 (PASS) and misses `ccw` naming `cw` and 90; from 0 to −90 reads `ccw` and misses `cw` naming `ccw` and 90; `at/scale` from 1 to 1.5 reads `grows` by 1.5 within 1e-6. |
| `AC3 #3266.c83b4f10` | `ac3-order.test.ts` | Circle `ci` moves over 0–1 s, square `sq` over 1–2 s: `order {a: sq moves right, b: ci moves right, rel: after}` PASSes. Square over 0.8–1.8 s: `after` FAILs, its issue naming `sq` and 0.2 s; `while` PASSes. |
| `AC4 #3266.abd89e97` | `ac4-there-and-back.test.ts` | Square 200 → 600 (0–1 s) → 200 (1–2 s), `over` [0 s, 2 s]: `moves right` 400 FAILs, its result not held, `actual` by 0 and `peak` right by 400 within 1e-6, with a `film.motion_missed`. Under `motion_reads_start_and_middle` the row PASSes and the same judgement fails. |
| `AC5 #3266.d7790cf1` | `ac5-far-side.test.ts` | A 3D film: `camera@1` at (0, 0, −10) aimed at the origin, one keyed shot `far_side`, the car driving from x = −3 to 3: `moves left` PASSes. Under `motion_reads_world_axis` the row misses naming `right`, and every failure of the same judgement names `far_side`. |
| `AC6 #3266.73236361` | `ac6-toward.test.ts` | Door centred at (1500, 540); the square from 500 to 200 away from its centre reads `moves {toward: door}` PASS; from 200 to 500 it FAILs, the issue naming both 200 and 500 within 1e-3. |
| `AC7 #3266.04c06af1` | `ac7-budget.test.ts` | A 60 s film of 64 squares, each moving right 100 u over its own 0.875 s: one requirement of 64 readings PASSes with `timing.check_ms`; then on a machine `judgeLimit` can judge, a release build, a warm-up and five runs judged against 20 ms. |

## Readings where the issue and design leave a choice

- **How a reading is written in JSON**: one key naming it, as above. **`of` on a reading**: the issue's `order`
  reads two items under one `of`, so a reading may name its own item.
- **`by` on `moves`** is always given; where the criterion gives no amount (AC5), the range is [1e-6, 1e9].
- **Units**: a 2D move in u on a 1920 × 1080 film with an orthographic camera over the page, so 1 u is 1 px; a turn
  in degrees; a scale as a ratio.
- **Clockwise as drawn**: in 2D, y down, a positive `at/rot/2` carries +x toward +y, clockwise on screen.
- **Where the results and issue fields sit**: `results` on the row and fields on the issue, as #3225's rows hold
  them; `actual` read loosely, since the issue names its field but not its shape.
- **"Naming the shot"** (AC5): each failure of the shipped judgement under the planted check names the shot.
- **Equal by hash** (AC1): the whole `results` array of each row; the documents differ, the results must not.
- **Budget**: one requirement of 64 readings, timed by the row's own `timing.check_ms`, as #3225's budget is.
