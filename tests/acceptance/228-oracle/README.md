# Acceptance tests for #228, Oracle lane: the upstream brace, box, angle and fit tests, run against our output

Written first, blind, from issue #228, its oracle map (which links upstream tests to criteria 1 to 4 of 6), the
upstream files the map pins, the #228 suite's surface (`../228/README.md`, written by the same job) and base commit
`58c845f6b`, by a job that never saw an implementation. #136's rule applies: a linked test counts only when run
against our output, so each case here builds our document and asserts on what `deep-canvas-render` answers for it.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). Criteria 5 and 6 have no upstream test and stay with `../228/`.

## Sources

Each upstream test is pinned by commit. No upstream code is copied and no upstream engine is run; each assertion is
re-expressed in the test named for it, on the upstream's cases with our tolerances (0.5 u, 0.1°). Both projects'
licenses are MIT as the pins file records; nothing is copied, so no notice is carried.

| Criterion | Upstream, pinned | Tests | Use | Here |
|---|---|---|---|---|
| 1 | an upstream math-film library, `a6d5cc02b430fb57d22add51236b6406fbf19d91` | `tests/opengl/test_brace_opengl.py` lines 9 to 36 (test_brace_tip, test_brace_tip_under_opengl); `tests/test_graphical_units/test_brace.py` lines 9 to 28 (test_brace_sharpness, test_braceTip) with `control_data/brace/brace_sharpness.npz` and `braceTip.npz` | run on our code; port | `ac1-brace-tip.test.ts` (2 tests); the frames: `control-frames.test.ts`, BLOCKED |
| 2 | a fork of that library, `cfd33af5aa7cc0d6aa7dfe13919744e2124629dc` | `tests/unit/mobjects/test_annotations.py` lines 12 to 30 (test_a_surrounding_rectangle_is_the_box_grown_by_its_buffer) | port | `ac2-surrounding-box.test.ts` (test 1) |
| 2 | the library, `a6d5cc02b4…` | `tests/module/mobject/geometry/test_unit_geometry.py` lines 135 to 143 (test_SurroundingRectangle_buff) | port | `ac2-surrounding-box.test.ts` (test 2) |
| 3 | the library, `a6d5cc02b4…` | `tests/test_graphical_units/test_geometry.py` lines 105 to 108 (test_Elbow) and 198 to 240 (test_Angle, test_three_points_Angle, test_RightAngle) with `control_data/geometry/Angle.npz`, `three_points_Angle.npz`, `RightAngle.npz` and `Elbow.npz` | run on our code; port | `ac3-angle-marks.test.ts` (2 tests); the frames: `control-frames.test.ts`, BLOCKED |
| 4 | the fork, `cfd33af5aa…` | `tests/unit/test_mobject.py` lines 387 to 402 (test_setting_a_size_scales_to_it_about_the_center) and 470 to 478 (test_replace_fits_one_box_into_the_other) | port | `ac4-fit.test.ts` (2 tests) |

## What the upstream tests check, re-expressed

One upstream unit is 60 u here: the design's auto radius of 24 u is the upstream's 0.4, and a control frame is 854 by
480 pixels for a frame 8 units high. Upstream y points up; a case's (x, y) is drawn at (427 + 60 x, 240 − 60 y), so
"counterclockwise" keeps its sense on screen.

- **test_brace_tip, test_brace_tip_under_opengl (criterion 1).** "For a down brace the tip is its lowest point": the
  tip equals the middle of the bottom of the brace's own box, under a square 2 units a side and under rectangles 2 and
  0.1 units wide and 1 high. Ours has no tip to ask for, but a label sits `label_gap` beyond it, so the port holds
  both: the outline's lowest point is at the middle of the outline's own box across (within 0.5 u), and the label's
  top is 4 u below that lowest point. The upstream's five path flags are that library's own and have no twin here.
- **test_brace_sharpness, test_braceTip (criterion 1).** Frame tests with no assertion but their control frames. Their
  cases are ported with the #228 suite's brace judge: under a line 6 units long at each of the upstream's eight
  sharpness values (0, 0.25, 0.5, 0.75, 1, 2, 3, 5), and beside a line 2 units long on each of the four sides, the
  brace spans the line within 0.5 u, starts `gap` away, has its tip at the line's middle, and the label (the
  upstream's dot put at the tip) sits `label_gap` beyond the tip. The upstream turns its line through eight
  directions; the four diagonal ones need `side` in degrees, whose zero and sense the design doesn't give, and are
  not ported.
- **test_a_surrounding_rectangle_is_the_box_grown_by_its_buffer (criterion 2).** Around one target or two, the
  rectangle's lower left and upper right corners are the joint box's grown by the buffer, and its centre the joint
  box's. Ours: a box with `gap` 0, 8 and 30 u around one rect and around two, read on its outline's box, with our
  0.5 u for the upstream's 1e-9. The upstream draws its targets at random; ours are two fixed rects. Its buffer given
  as a pair, x and y apart, has no twin: `gap` is one number.
- **test_SurroundingRectangle_buff (criterion 2).** Around a square 2 units a side with a buffer of 1 unit, the
  width and height are the square's plus 2. Ours: 120 u + 2 × 60 u each way. The pair case again has no twin.
- **test_Angle, test_three_points_Angle (criterion 3).** Frame tests; their cases are ported. An angle between a line
  to the right and a line up, and from three points A, B, C (the lines from B to A and from B to C) at the acute,
  obtuse and four quadrant cases. By the upstream's rule the arc turns counterclockwise from the first line to the
  second: 90°, 45°, 180° + 2τ, 315° + τ, 270° + 2τ, 90° − 2τ and 270° + 2τ, with τ = atan(1 ÷ 10) = 5.7106°. Ours:
  `angle {a, b}` with every other field left out, between two lines that run 150 u each way through the vertex and
  end toward A and toward C; the arc turns that angle counterclockwise on screen from a to b within 0.1°, with its
  ends on the two lines and the auto radius of 24 u. The lines run through the vertex, where the upstream's stop at
  it, so they cross under any reading of "cross".
- **test_RightAngle (criterion 3).** Between a line to the right and a line up, an elbow of the default size: ours
  with `mark: elbow` and the auto radius has its corner 24 × √2 u from the vertex, between the two lines.
- **test_Elbow (criterion 3)** draws a free-standing elbow shape, which is no angle mark between two paths; nothing
  of ours answers to it, and only its control frame is listed.
- **test_setting_a_size_scales_to_it_about_the_center (criterion 4).** Set to a width or a height between 0.1 and 20
  units, a path has that size and keeps its centre. Ours: a drawn path 200 by 40 u with `at: {pivot: c, fit: {to,
  dim}}` fitted to rects 6, 120 and 600 u wide and 6, 60 and 100 u high has that width or height and its own centre,
  within 0.5 u. The larger sizes of the upstream's range would leave the frame.
- **test_replace_fits_one_box_into_the_other (criterion 4).** Replacing another, a path takes its centre and its
  width. Ours: `at: {pivot: c, place: {onto: target}, fit: {to: target, dim: width}}` gives the target's centre and
  width. The pad is ours and stays with `../228/ac4-fit.test.ts`.

**Not in the pinned files.** The pinned tests name their shapes by the upstream library's defaults and don't size
them. That a default square is 2 units a side, a default line 2 units long, a frame 8 units high, the default angle
radius 0.4 units (two thirds of the distance to a line's end under 0.6) and a right angle's elbow that same radius
is what this job knows of that library, read from no file here and not fetched. Only the cases' sizes and the 60 u
unit rest on it; every expected relation is the design's or scale-free.

Each test first shows its judge failing planted numbers (`judgesFailTheirPlants`), then asks the binary; a document
that draws nothing fails it.

## BLOCKED: the control frames

Rows 1 and 3 are also "run on our code": the pinned control frames are test data. A control frame is the upstream
renderer's own pixels, one 854 × 480 RGBA frame from its camera and its look, and the pinned files are not in this
checkout, so nothing of ours can be held to them here. `control-frames.test.ts` says so for each criterion and fails
`BLOCKED:` with the one unblock ask, and reads BLOCKED until a runner exists (#136): a runner that puts the pinned
frames beside the suite. What would then be compared, with no upstream renderer: each frame's inked pixels against
our outline of the same case drawn at 60 u a unit about the frame's centre, within a stroke's width.

## Run

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/228-oracle --no-file-parallelism --testTimeout=3600000 <file>
node node_modules/typescript/bin/tsc -p tests/acceptance/228-oracle/tsconfig.json
```

Every file but `control-frames.test.ts` builds `deep-canvas-render` once (`cargo build --locked --bin
deep-canvas-render`, debug) and copies it into a temporary folder it deletes after. The folder runs alone
(`lane.json`). It imports nothing from `../228/`: `helpers.ts` carries the few helpers it needs. Node built-ins and
the test runner only. Delete `tests/acceptance/228-oracle/node_modules/.vite` after a run. `BASE-FAILURE.txt` is the
run at the base: all ten tests fail there, eight for the missing feature and two BLOCKED.

## The surface under test

The #228 suite's, with nothing added: `check {doc, look, store}` (every document passes it with no error) and
`geometry {doc, item, store, t}` (`subpaths` for the brace, the box, the arc and the elbow; `box` for the label and
for the fitted path), on documents that write `around {target, shape, side?, gap?, sharpness?, label?}`, `angle {a,
b, mark?}` and `at {pivot: "c", place?: {onto}, fit: {to, dim}}` as the issue's Fields spell them.

## Readings

The #228 suite's (its README), and these: a brace's tip is its farthest point along `side`; `sharpness: 0` is a value
a document may write, as the upstream's first case does; `pivot: c` is the item's own box centre, so a fit about it
keeps the centre; with `place.onto` and `fit` on one item, the fitted item's centre is the target's.
