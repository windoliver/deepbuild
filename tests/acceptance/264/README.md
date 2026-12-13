# #264 acceptance suite: operator inputs for games

Blind: written from issue #264, its design sections (`node scripts/design-section.mjs --issue 264`: GPU operator,
Operator input, Operator cost and limits, Pack graphs and step functions, Every public step, Array and table: column
view), the oracle page for #264 and the base commit `bbd60b896c`, never an implementation.

## What was read

- The issue's eight criteria and its Proof line ("the ripple fixture seeked and played, the layered tile library beside
  its maps sampled alone, the compile reading, and the planted twins' failures").
- The design sections above, for the `array` input, the `layers` texture, the fetch, step and texture caps, and the
  column view's narrowing rule.
- The oracle page: only criterion 5 has an upstream test, the conformance suite's 2D-array `textureSampleLevel`
  coordinates test at the pinned commit, whose reference clamps the array index into [0, layers − 1] and draws indices
  up to one past the last. Ported as a formula only (layer 30 of 25 reads layer 24); no code is copied.
- Base surfaces: suites 537 (logic arrays in `view3d`, seeks, uploads, the WAT assembler of 544), 431 and 429
  (operators as document items, `check_operator`, `class`), 205 (packs, step functions, budget tasks), 161 (`live` and
  `over_budget`), 423 and 4380 (decode worker, decoded-image cap, the KTX2 fixtures); `crates/deep-canvas-effects`
  (graph, check, inlining), `crates/deep-gpu-layer` (`check_operator`, textures, `live`, `view3d`), `scripts/benchmark.mjs`
  and `scripts/budget-tasks.mjs`.

## What the base already does that these tests don't credit

- The check refuses a graph whose inlined steps pass 2,048 (`operator_limit`, the total in the message), one of more
  than 256 steps as written (without naming it), and a material past 16 fetches outside the showpiece and export
  classes, 32 inside them (without naming it).
- `check_operator` takes `class`, `packs` and `assets`, inlines `use@1`, names a function on issues raised inside one,
  and answers `timing.compile_ms`, `timing.thread` and `timing.ui_thread`.
- `live` refuses a document whose groups' passes' declared costs pass its class's operator time, naming the three
  costliest; the decode worker refuses maps past the 64 MiB decoded-image cap with `decoded_bytes`.

Each test is written to fail at the base: no `array` input, no `layers`, no `fetches` or `limits` in the reply, a
material's cost not counted by `live`, no budget task, and the planted names refused. The suite has not run at the
base yet: its one run waited 104 minutes for a test grant that never came and was stopped, so there is no
BASE-FAILURE.txt.

## How to run

```
scripts/lease npm ci --no-audit --no-fund
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/264 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` (`cargo build --locked --bin deep-gpu`, honoring `CARGO_TARGET_DIR`) in its `beforeAll`, and
the logic programs are assembled by #544's assembler (`tests/acceptance/544/wat`, built into
`<target>/acceptance-264-wat`). Off macOS, or where `deep-gpu` reports `unsupported_platform` or `gpu_unavailable`,
each test fails `INCONCLUSIVE:`. The suite runs alone (`lane.json`: binary); `ac7-timed.test.ts` is its timed file.

## The surface under test

Everything goes through `deep-gpu run [--planted <name>]`, one `{"out", "calls"}` line in and one
`{"ok": true, "replies"}` line out.

- `view3d`: a showpiece scene document requiring `scene3d` and `effects` (and `logic` when it holds a `logic@1` item),
  an orthographic camera over a screen-filling box whose unlit `material@1` names a `gpu.material@1` item in
  `params.op`. The array input is
  `{"type": <as>, "from": {"array": {"source": "brain.<array>", "as": <as>, "count": n}}, "default": <value>}`, read
  with `read@1 {"buf", "i"}`. Frames are compared by `pixel_hash`; the final PNGs are read for criterion 1's rings.
- The column view's issue is read from the frame's `issues`; uploads from the frame's `counts.array_uploads` (or
  `array_uploads` beside it), keyed `<operator item>/<input>`, half-open 4-byte word ranges in order.
- `layers` textures: `{"type": "texture", "from": {"texture": {"layers": [<sha256>…]}}}`, each map in the call's
  `assets`; `sample@1` takes `layer` (an integer literal, or a u32 step in the taste picture's mosaic).
- `check_operator` with `class`, `packs` and `assets`; the reply's `fetches` and `limits`
  (`{steps, inlined_steps, fetches, textures}`) and `timing`.
- `live` with one session of a showpiece scene document, its material operators declaring `cost.ns_per_px`.

Choices made beyond the brief:

- Criterion 1's closed form: 24 ripples on a 6 × 4 grid of 160 px cells in a 960 × 640 view. Ripple i is retriggered
  every 120 steps at phase 5i, at a centre jittered within ±8 px of its cell's centre (it moves at each retrigger); its
  start time is its trigger step ÷ 60 s. The ring is lit where |d − r| ≤ 1.5 px, r = 6 + 0.5 px per step since the
  start (`t@1` minus the start, × 30 px/s). Each pixel reads only its own cell's two elements, so the material takes two
  fetches. The sampled times are steps 0, 5, … 95, each a retrigger of one ripple; a ring is measured as its lit pixels'
  centroid (against `centres[i]`) and mean distance from the expected centre (against the radius `starts[i]` gives).
- Criterion 2's NaN fixture: `levels`, four f64, element 2 is 0.25 until step 10 and NaN from it; the default is 0.75.
  "Reads as the default" is the frame's pixel hash equal to the same material drawing the constant 0.75. The refusals:
  `brain.nothing` (no array of that name), `brain.four` read as 5, `brain.big` (257 elements), `brain.points` (vec3)
  read as f32.
- Criterion 3: `field`, 256 f64 read as f32, one pixel column each; step 30 changes elements 17, 100 and 255, so the
  played frame 30 uploads `[[17,18],[100,101],[255,256]]`; frame 30 after a seek from 40 uploads `[[0,256]]`.
- Criterion 4's classes: 24 fetches in `showpiece` and `export` against `work_product` (cap 16); the `live` budget: four
  material operators declaring 20, 10, 8 and 4 ns/px, 4.30 ms over 320 × 320 px (refused) and 2.75 ms over 256 × 256
  (live); `over_budget`'s `ids` are the operator items' ids.
- Criterion 5: 25 distinct 512² PNG maps; sizes `[512², 512², 256²]` (layer 2 differs) and formats
  `[128² PNG, 128² UASTC KTX2 from tests/acceptance/4380/fixtures]` (layer 1 differs); seven maps and one layered
  texture check, eight and one are refused `operator_limit`; four solid 2048² layers are refused `over_budget` with
  `decoded_bytes` past 64 MiB.
- Criterion 6: the cap is read from `limits.inlined_steps`; operators reach it (and one more) through a pack function
  of 200 steps called by `use@1`; the 257-step function is reported with `function: "chain.long@1"`. The function of 10
  fetches takes its texture through an in port typed `texture` (`ten.fetch@1`), called twice: 20 fetches, checked in
  `showpiece`, refused in `figure`.
- Criterion 7: each reading is one `deep-gpu run` holding a small warm-up check and the 2,048-step material, its
  literals nudged per run so no pipeline is reused; one discarded run, then five, each with the idle cores over it,
  judged by `judgeLimit` (limit 50 ms). PASS requires `limits.inlined_steps` = 2,048; FAIL requires a smaller power of
  two that passes, twice which fails. The budget task: one task in `benchmarks/tasks/` whose `criteria` name
  `#264.9bab2e59`, with `targets: {"compile_ms": 50}`, accepted by `validateBudgets` against the merge base.
- Criterion 8: the pictures are kept in `DEEPBUILD_EVIDENCE_DIR` (else `$TMPDIR/deep-264-evidence`): the rings at step
  60, a 5 × 5 mosaic of the 25 layers (level 2, each cell's layer a u32 step), and an APNG of steps 0 to 89. The call is
  the file `DEEPBUILD_TASTE_264` names: `{"criterion": "#264.13a83d31", "by": "<who>", "screenshots": [sha256 × 3],
  "call": "looks_right" | "looks_wrong"}`. No other test reads a picture to judge it.

## Planted programs

- `array_keeps_previous_step`: binds every array input as the step before the frame's left it. Criterion 1's judge
  fails it after a seek, naming `centres[i]` of the ripple retriggered at that step.
- `array_skips_changed_ranges`: writes an array input only when uploading whole (the first frame, a seek). Criterion 3's
  judge fails it naming frame 30 played.

## Criteria to tests

| Criterion | Test | Twin |
| --- | --- | --- |
| AC1 #264.af2e8156 | ac1-ripples.test.ts: 24 rings within 1 px at 20 times, seeked as played | ac1-ripples.test.ts: `array_keeps_previous_step` |
| AC2 #264.3242d290 | ac2-column-view.test.ts: four refusals naming the input; NaN reads the default and raises `column.out_of_range` once | none named |
| AC3 #264.2b4a86fd | ac3-uploads.test.ts: 3 of 256 elements upload alone, the frame equals the full upload's | ac3-uploads.test.ts: `array_skips_changed_ranges` |
| AC4 #264.4ef4dc3a | ac4-fetches.test.ts: 24 fetches by class; the showpiece's 4 ms with material costs | none named |
| AC5 #264.c0aeea90 | ac5-layers.test.ts: each layer equals its map alone, layer 30 reads 24; size and format refusals; texture count and decoded cap | none named |
| AC6 #264.1f65aebc | ac6-inlined.test.ts: the cap and one more, 257 as written, a function of 10 fetches called twice | none named |
| AC7 #264.9bab2e59 | ac7-budget.test.ts (the task), ac7-timed.test.ts (the reading) | none named |
| AC8 #264.13a83d31 | ac8-taste.test.ts | none |
