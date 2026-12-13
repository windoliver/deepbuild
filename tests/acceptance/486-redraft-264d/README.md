# #486 AC6, redrafted blind: lobe outputs warm at check and keep the white furnace at or under 1

A blind redraft of two tests of issue #486's first draft (`tests/acceptance/486/warm-furnace.test.ts`), written from
the criterion, the design and the base commit `bbd60b89` ("Merge pull request #5558 …") alone. The rest of the first
draft stands. Nobody edits these files (AGENTS.md, Proof); a dispute goes to another blind redraft.

## The criterion

AC6 `#486.0887c8cd`: "A material whose operator writes lobe outputs compiles its set at check, and turning that material
on in a later frame creates 0 pipelines, counted on the noop lane. A white furnace with every lobe at full strength from
outputs of value 1 stays at or under 1 within 1%, as field-driven lobes do."

The ID is the first eight hex digits of SHA-256 of the criterion's text, trimmed and with whitespace collapsed
(`scripts/proof-change.mjs`), and each test's title starts `AC6 #486.0887c8cd`.

## The later criterion these fixtures hold under

From issue #264's scope: a material operator takes up to 32 fetches a pixel in the showpiece and export classes and 16
in every other class, and its declared cost still sums into the class's GPU time, so the class's budget holds. The
design's budget table (`docs/canvas-primitives.md`, Operator budgets by class) gives a showpiece 4 ms of operator GPU
time at full screen, counted toward its 10 ms frame GPU time. Read here: a material operator's `cost.ns_per_px` is
charged over the whole frame of the view that draws it, and one document's operators sum.

Every operator here fetches nothing and declares `ns_per_px: 0.05` (`OP_NS_PER_PX`). Its steps are constants, which the
operator check (`crates/deep-canvas-effects/src/check/inner.rs`) estimates at 0 ns, so the declaration isn't
`cost_understated`. Both documents are showpieces:

| Document | View | Operators | Charged |
|---|---|---|---|
| `lacquer` (test 1) | 320 × 320 = 102,400 px | 1 | 0.05 × 102,400 ns = 0.005 ms |
| `furnace-outputs` (test 2) | 640 × 320 = 204,800 px | 8 | 8 × 0.05 × 204,800 ns = 0.082 ms |

Both sit far under 4 ms. The furnace's 8 operators would stay under it even if charged at a 3456 × 2234 full screen
(3.09 ms).

## What was read

- Issue #486's body: its scope, the seven criteria, its proof line.
- `docs/technical-design.md#gpu-operator`; `docs/canvas-primitives.md`: Operator budgets by class, the budget class
  table, Material (its fields and lobes), Material: subsurface, Operator output (lobe outputs replace their field per
  pixel, clamped, only where the material has the lobe, so warm-up already holds the feature set).
- `AGENTS.md`, `GLOSSARY.md`, `docs/parallel-proof.md` section 7 (the folder's own lane file).
- The first draft folder `tests/acceptance/486/`: its README, `helpers.ts` and `warm-furnace.test.ts`, for the surfaces
  it drives; `tests/acceptance/428/` and `481/` for how field-driven lobes are held in the furnace.
- At the base: `crates/deep-canvas-scene3d/src/gpu.rs` (the lobe outputs and the lobe each needs);
  `crates/deep-gpu-layer/src/live.rs`, `live/args.rs`, `liveview.rs` and `warm.rs` (the `live` call, the warm-up at
  check, `created` rows, the session rows, the planted `warms_in_use_at_t0`); `crates/deep-scene3d-render/src/created.rs`
  and `lib.rs` (`material_op`: a part's operator pipelines, logged under the part); `crates/deep-gpu-layer/src/view3d.rs`
  and `view3d_reply.rs` (a frame whose material operator can't draw is refused with `operator_compile`; the `linear`
  and `ids` targets and `picks`); `crates/deep-canvas-effects/src/check/inner.rs`, `check.rs` and `module.rs` (the cost
  estimate, `cost_understated`, the groups' `over_budget`).

## Old test, new test, criterion

| First draft (`tests/acceptance/486/warm-furnace.test.ts`) | Redraft (`warm-furnace.test.ts`) | Criterion |
|---|---|---|
| 1: "a material whose operator writes lobe outputs compiles its set at check: turning it on at frame 3 creates no pipeline, nor does any frame from the first, on the noop lane" | 1: "a material whose operator writes lobe outputs compiles its set at check: turning it on at frame 3 creates no pipeline, counted on the noop lane" | AC6, its first sentence |
| 2: "in a white furnace, every lobe at full strength from outputs of value 1 stays at or under 1 within 1%, drawn as the same lobes at full strength by their fields" | 2: "in a white furnace, every lobe at full strength from an output of value 1 stays at or under 1 within 1%, and reads as the same lobe at full strength from its field" | AC6, its second sentence |

**Test 1, on the noop lane** (`deep-gpu run --backend noop`, any platform the binary builds on). The material
`lacquer` has every lobe the issue's outputs need on at half strength (coat, sheen, anisotropy, translucency,
transmission, subsurface, iridescence, diffuse roughness, a specular color off white); its operator `lacquer_op`
writes each of the fourteen lobe outputs the issue lists as a constant. Its plate `lacquer_plate` is hidden by a toggle
`show` (role `switch`, bound to `items/lacquer_plate/visible`, default off) and turned on at frame 3 by an `input`
event. `live` plays it 6 frames at 30 fps. It passes when the session is admitted (`state: "live"`), frame 3 is drawn,
frame 3's `created` rows are empty, and no frame's `created` rows name the plate. The fixture holds only if the same
run under #432's planted `warms_in_use_at_t0`, a warm-up that holds nothing past the first scene, makes the plate's
pipelines at frame 3: so the toggle really turns the plate on there, and the count sees what the warm-up leaves out.

**Test 2, on the Metal device.** #422's white furnace (sky white at both ends, no ambient, the environment from the
sky at intensity 1), 640 × 320 under a 2 m orthographic view: eight white balls (roughness 0.5, radius 0.2 m), each
with one lobe: coat, sheen, anisotropy, translucency (thin), transmission, subsurface, specular level and diffuse
roughness. In `furnace-outputs` each ball's field sits at half strength and its own operator writes that lobe's output
at full strength, 1 (anisotropy's `[1, 0]`); in `furnace-fields` each ball's field is at full strength and it has no
operator. One `view3d` call draws both, and refuses the frame if an operator can't draw. The fixture holds only if
both backgrounds read radiance 1 within 1%. It passes when no pixel of any ball, in either drawing, reads above 1.01
in any channel, and each ball's mean luminance over its pixels 2 px inside it in both drawings is within 1% of the
same ball's from its field.

## Readings where the criterion leaves a choice

- **"Compiles its set at check"** is that no frame makes a pipeline for the part that draws the material: every one
  it needs was made by the warm-up, which `created` never lists. **"Turning that material on in a later frame creates
  0 pipelines"** is frame 3's `created` rows, every pipeline of the frame, empty. Other parts' pipelines in other
  frames are left to #432's suite.
- **"Every lobe at full strength"** is each lobe alone on its own ball at 1, as #428's and #481's furnaces hold
  field-driven lobes one at a time. The lobes are those of the issue's outputs that carry a strength: coat, sheen,
  anisotropy, translucency, transmission, subsurface and specular level, and diffuse roughness, whose 1 is its full.
  Each field sits at half strength so that a ball reading the output in one term and the field in another, its
  compensation or the base it dims, shows.
- **"At or under 1 within 1%"** is no channel above 1.01, the bound #428 and #481 hold field-driven lobes to, on every
  pixel the ID target gives the ball. **"As field-driven lobes do"** is the same furnace with each lobe at full strength
  from its field: held to the same bound, and the output-driven ball's mean within 1% of it, so a ball drawn dark or
  losing energy from its output fails too.
- The outputs are in effect: `view3d` at the base refuses a frame whose material operator can't draw
  (`operator_compile`), and `runGpu` fails on any refused call.

## Run them

`npm ci` once if `node_modules` is missing. The file builds `deep-gpu` through `scripts/lease` into this checkout's
`target/` and copies it out; it draws on the Metal device, so the folder runs alone (`lane.json`).

```sh
node scripts/throttle.mjs test --wait 600 -- npx vitest run --root tests/acceptance/486-redraft-264d
node node_modules/typescript/bin/tsc -p tests/acceptance/486-redraft-264d/tsconfig.json
```

Off macOS, test 2 fails with a message starting `INCONCLUSIVE:`, never passes; test 1 runs anywhere the binary builds.
Each test writes into its own temporary folder and deletes it. The base run is in `BASE-RUN.txt`.
