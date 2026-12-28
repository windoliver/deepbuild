# Blind redraft of #391's Bézier timing and subdivision tests, for #5544

A blind redraft (`docs/technical-design.md`, Dogfooding) of two first-draft files of `tests/acceptance/391/`,
`bezier.test.ts` and `subdivision.test.ts`, renamed so that test titles, item and channel IDs, constants,
variables and failure messages describe the behavior checked instead of naming the projects the cases came
from (#5544: "#391 extreme curve handles and subdivision at an existing value"). Every first-draft test is
carried over with the same inputs, documents, expected numbers, tolerances, criteria and surface
(`deep-motion eval` and `deep-motion insert`, through the parent suite's `helpers.ts`, imported read-only).

## Criteria

| ID | Label | Text (issue #391, Acceptance criteria) |
|---|---|---|
| `#391.267b700a` | AC3 | At an exact wrap time a loop shows its start pose, right-continuous like keys, and frames spanning 0, 1 and 3 loops count every pass; Bézier timing with handles at x = 0 and x = 1, a linear pair and near-vertical handles stays finite and monotonic in x with a fixed iteration count in f64 |
| `#391.99899fba` | AC4 | A key inserted at the curve's own value on a linear segment changes nothing within 1 ulp in f64, for linear, hold, Bézier and OKLab channels (parity/animation/subdivision-stable.film) |

`bezier.test.ts` covers the Bézier half of AC3 only; the loop half stays in `tests/acceptance/391/loops.test.ts`.

## What was read

`AGENTS.md`, `GLOSSARY.md`, `docs/adr/0001-code-carries-no-comments.md`; the Dogfooding section of
`docs/technical-design.md` and the "Wrong programs" bullet above it; issue #5544's body and issue #391's
body (never their comments); the first-draft files `tests/acceptance/391/bezier.test.ts` and
`subdivision.test.ts`, that suite's `README.md`, `helpers.ts`, `BASE-FAILURE.txt` and the fixture
`fixtures/parity/animation/subdivision-stable.film`; the shipped source at the base the twins edit
(`crates/deep-canvas-motion/src/curve.rs`, `crates/deep-canvas-motion/src/insert.rs`,
`crates/deep-motion/src/main.rs`); `scripts/lanes-lists.mjs`, `scripts/proof-change.mjs` (`criterionId`),
`scripts/proof-runs.mjs` (`twinOverlay`) and the heads of the lint scripts run below. Nothing else: no
branch, PR or session notes for #5544 and no other `*-redraft-5544` folder.

Base: main at `d4164943b067034c9032dc1b7425b5903c848d87`.

## First-draft titles to redraft titles

### `bezier.test.ts`

Shared document: `bezier-391`, one `rect@1` item and one `f32` channel per handle set targeting
`items/<id>/at/pos/0`, keys `k0` at `0s` value 0 with `interp: {bezier}` and `k1` at the end value with
`interp: linear`; the six handle sets end at `1s` with value 100, the past-neighbour set at `9s` with value 1.
Sampled every 1 ms over [0, 1000] ms and at whole seconds 1 to 9.

| Item ID, first draft | Item ID, redraft | Handles (x1, y1, x2, y2) | Never falls |
|---|---|---|---|
| `wpt-a` | `mid-handles-high-then-low` | 0.5, 1, 0.5, 0 | yes |
| `wpt-b` | `end-handles-above-one` | 0, 1.5, 1, 1.5 | no |
| `wpt-c` | `end-handles-below-zero` | 0, -0.5, 1, -0.5 | no |
| `ends` | `end-handles` | 0, 1, 1, 0 | yes |
| `linear` | `linear-pair` | 0.25, 0.25, 0.75, 0.75 | yes |
| `vertical` | `near-vertical` | 1e-9, 0.9, 1 - 1e-9, 0.1 | yes |
| `blender` | `handles-past-neighbour-keys` | 1, 0, 0, 1 over [0 s, 9 s], 0 to 1 | yes |

| First-draft title | Redraft title | Expected values and tolerance |
|---|---|---|
| AC3 every sample of every handle set is finite, and the segment ends on its keys | #391.267b700a AC3 every sample of every handle set is finite, and the segment ends on its keys | every value finite; 0 at 0 ms and 100 at 1000 ms, exactly |
| AC3 WPT's cubic-bezier cases, ported: our channel matches testcommon.js's bisection reference within WPT's 0.02 at its sample times | #391.267b700a AC3 every handle set matches a 30-step bisection reference of cubic-bezier timing within 0.02 at ten sample times of a 1000 ms animation | reference × 100 at 0, 10, 230, 240, 300, 700, 750, 770, 990, 1000 ms, within 0.02 |
| AC3 Blender's extreme handles, ported: finite, increasing, and its stored value at each frame | #391.267b700a AC3 a segment whose handles reach past its neighbouring keys is finite, increasing, and at each frame within 2e-7 of its stored value | the ten stored values below at frames 1 to 10 (0 to 9 s), within 2e-7, each above the one before |
| AC3 monotonic in x: for every handle set whose y never falls, no later sample is lower than an earlier one | #391.267b700a AC3 monotonic in x: for every handle set whose y never falls, no later sample is lower than an earlier one | no 1 ms sample below the one before, for the sets marked "never falls" |
| AC3 a fixed iteration count: every sample inside a Bézier segment reports the same positive solver count, near-vertical handles included | #391.267b700a AC3 a fixed iteration count: every sample inside a Bézier segment reports the same positive solver count, near-vertical handles included | one `iterations` value over all interior samples, above 0; 0 at the linear pair's last key |

The stored values: 0, 0.004713400732725859, 0.022335870191454887, 0.06331237405538559, 0.16721539199352264,
0.8327845335006714, 0.9366875886917114, 0.9776642322540283, 0.9952865839004517, 1. Frame k sits at k - 1
seconds. The upstream case clamps handles reaching past the neighbouring keys to the segment, which leaves
them at x = 1 and x = 0 with flat y; the first-draft job found that cubic-bezier(1, 0, 0, 1) reproduces all
ten values within 1.1e-7, and 2e-7 is f32's resolution near 1 with room for its rounding. The 0.02 is the
reference test's own epsilon, 0.02 px on a 100 px animation. The never-falls sets are those whose
y(s) = 3(1-s)²s·y1 + 3(1-s)s²·y2 + s³ has a derivative ≥ 0 on [0, 1], as the first draft marked them.

Renamed constants: `CASES` → `HANDLE_SETS` (field `monotone` → `neverFalls`), `BLENDER` →
`PAST_NEIGHBOURS`, `BLENDER_TOLERANCE` → `STORED_F32_TOLERANCE`, `WPT_EPSILON` → `REFERENCE_EPSILON`,
`DENSE` → `EVERY_MS`, `SECONDS` → `WHOLE_SECONDS`, `doc` → `handleSetsDocument`, `run` → `evaluatedFrames`,
`value` → `valueAt`, `iterations` → `solverStepsAt`; the reference is imported as `bisectionCubicBezier`.

### `subdivision.test.ts`

Shared inputs: the parent suite's fixture `parity/animation/subdivision-stable.film` (read through the parent's
`fixture`), sampled at -0.5 s, every 10 ms over [0, 4] s, and 4.5 s; and the Bézier subdivision document
`subdivide-391` (description now "A Bézier segment split at its own value."), channel `bez` with key `a` at
`1s` value 0, `bezier {1/12, 2, 1, -1}`, and key `b` at `13s` value 2, a key inserted at 7.375 s.

| First-draft title | Redraft title | Expected values and tolerance |
|---|---|---|
| AC4 lin: a linear channel, a quarter of the way along its one segment | #391.99899fba AC4 lin: a linear channel, a quarter of the way along its one segment | insert at 1 s; one key more, `interp: linear`, value 0 ulps from the curve's own, nothing else changed, every sample of every channel within 1 ulp in f64 |
| AC4 held: the linear segment after a hold segment | #391.99899fba AC4 held: the linear segment after a hold segment | the same, inserting at 3 s |
| AC4 curve: the linear segment after a Bézier segment | #391.99899fba AC4 curve: the linear segment after a Bézier segment | the same, inserting at 3 s |
| AC4 tint: an OKLab color channel, a quarter of the way along | #391.99899fba AC4 tint: an OKLab color channel, a quarter of the way along | the same per [L, a, b] component, inserting at 1 s |
| AC4 the split handles and the new key's value are Blender's, within its EXPECT_FLOAT_EQ | #391.99899fba AC4 the split handles and the new key's value are the expected ones, within 4 ulps of f32 | new key value 1; key a's handles [0.5/6.375, 2, 3.5/6.375, 1.5]; the new key's [2.875/5.625, -0.5, 1, -1]; key b unchanged; each within 4 f32 ulps |
| AC4 the subdivided curve keeps its shape: every sample within EXPECT_FLOAT_EQ of the original | #391.99899fba AC4 the subdivided curve keeps its shape: every sample within 4 ulps of f32 of the original | 141 samples every 0.1 s over [0, 14] s, each within 4 f32 ulps of the unsplit curve |

The first draft's describe "AC4 Blender's Bézier subdivision, ported: a key inserted at the curve's own value
on a Bézier segment splits its handles so the curve keeps its shape" becomes "AC4 a key inserted at the
curve's own value on a Bézier segment splits its handles so the curve keeps its shape". `insert` →
`insertKey`, `same` → `sameWithinFourF32Ulps`; the parent's `floatEq` (4 ulps of f32) is imported as
`withinFourF32Ulps`. In absolute terms the upstream case is keys (1, 0) and (13, 2), the first's right handle
at (2, 4), the second's left handle at (13, -2), a key at x = 7.375 where the curve is 1 (y_delta 0); expected
handles (1.5, 2), (4.5, 1.5), (10.25, 0.5) and (13, 0), which the normalized handles above restate.

## Attribution

Every source reference the first draft keeps, unchanged:

- Bézier timing reference: web-platform-tests at `2f57f45d21`,
  `css/css-easing/cubic-bezier-timing-functions-output.html` and `css/css-easing/testcommon.js`
  (`cubicBezier`). The reference is ported in `tests/acceptance/391/helpers.ts` (`wptCubicBezier`) with its
  3-Clause BSD notice; this redraft imports it from there and copies no code of it.
- Extreme handles: Blender at `0a18557098`, `tests/python/bl_animation_fcurves.py`,
  `test_fcurve_extreme_handles`: the ten stored values.
- Bézier subdivision: Blender at `0a18557098`, `blenkernel/intern/fcurve_test.cc`, test
  `BKE_fcurve_bezt_subdivide_handles`, with its
  googletest `EXPECT_FLOAT_EQ` tolerance (4 ulps of f32), which the parent's `floatEq` implements.
- License note: Blender is GPL. Only its expected values are restated here, as data; no Blender code is
  ported or copied, here or in the first draft.
- The first draft's vendor path: the Oracle page `doneright/oracles/issues/391.md` and the upstream tests it
  copies under `doneright/oracles/vendor/`, in `DeepBuildAI/deepbuild`, branch `doneright`. No vendored copy
  is held in this repository.

## Required literals

- `wptCubicBezier`: the export name of the parent suite's ported reference in
  `tests/acceptance/391/helpers.ts`, which this folder cannot edit; it appears only in the import line,
  aliased to `bisectionCubicBezier`.
- `parity/animation/subdivision-stable.film`: the fixture path the criterion names.
- `bezier-391`, `subdivide-391`, `k0`, `k1`, `a`, `b`, `bez`, `box`, `lin`, `held`, `curve`, `tint`: document,
  key and channel IDs the first draft uses, unchanged (none names a third party).
- The upstream file paths, commits and test names under Attribution.

## How to run

```sh
taskset -c 0-3 npm ci --no-audit --no-fund --ignore-scripts
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/391-redraft-5544 --no-file-parallelism
```

Each file first runs `cargo build --locked --bin deep-motion` in the checkout (the parent's `useBinaries`),
so the run needs a build grant as well. A run with `--root` leaves Vitest's cache in
`tests/acceptance/391-redraft-5544/node_modules/.vite`; delete it.

A twin runs through the proof lanes (`scripts/proof-runs.mjs`), which lay its `lines.json` over the checkout
and rerun the tagged tests.

## Twins

Each twin edits shipped Rust in `crates/deep-canvas-motion/src/`; each `find` matches one place at the base.

| Twin | The change | Redraft tests it fails, and why | First-draft test it should fail too |
|---|---|---|---|
| `solver-diverges-at-zero-slope` | `Bezier::solve` starts at s = 0 and always takes the Newton step, with no bisection fallback | "every sample of every handle set is finite": with a handle at x = 0 the slope at s = 0 is 0, the step is infinite and the value NaN, which `deep-motion` writes as `null` (the number check in `valueAt` fails); "matches a 30-step bisection reference" too | "AC3 every sample of every handle set is finite, and the segment ends on its keys" |
| `y-handles-clamped` | `Bezier::new` clamps y1 and y2 to [0, 1] | "matches a 30-step bisection reference": the y-above-1 and y-below-0 sets lose their overshoot; also "the split handles … are the expected ones" (y1 = 2 clamps) | "AC3 WPT's cubic-bezier cases, ported …" |
| `solver-runs-one-step` | the solver loop runs once instead of `BEZIER_STEPS` | "a segment whose handles reach past its neighbouring keys …": 8 of the 10 values are off by more than 2e-7; also the reference test | "AC3 Blender's extreme handles, ported …" |
| `curve-evaluated-in-f32` | `cubic` evaluates in f32 | "monotonic in x": rounding makes samples near a flat stretch fall (for example the end-handles set near 500 ms) | "AC3 monotonic in x …" |
| `solver-stops-when-converged` | the solver leaves its loop once \|x(s) − u\| < 1e-12 and reports the steps it took | "a fixed iteration count": samples report different counts, some 0 | "AC3 a fixed iteration count …" |
| `insert-value-one-flick-early` | `insert` takes the new key's value one flick before its time | all four "AC4 lin/held/curve/tint" tests: the new key's value is not 0 ulps from the curve's own, and the curve moves by more than 1 ulp around it | the four "AC4 lin/held/curve/tint" tests |
| `split-at-time-not-parameter` | `insert` splits a Bézier segment at its time fraction u instead of the solved parameter s | both Bézier subdivision tests: at 7.375 s, u = 0.53125 while s = 0.5, so the split handles differ and the curve changes shape | "AC4 the split handles and the new key's value are Blender's …" and "AC4 the subdivided curve keeps its shape …" |

The first five twins were chosen after re-computing the solver's arithmetic in a node script outside the
repo (the twin's and the base's), which showed each test's failure on its twin and none on the base; that is
a reading, not a run of the tests.

## What was not run

No cargo build, no vitest run and no twin run: the parent session runs these tests and twins under the
machine's queue. Run here: `tsc -p tests/acceptance/391-redraft-5544/tsconfig.json` (clean),
`scripts/twins-lint.mjs`, `scripts/comment-ratchet.mjs`, `scripts/glossary-lint.mjs`,
`scripts/wait-ratchet.mjs`, and a check that each twin's `find` lines match once at the base.
