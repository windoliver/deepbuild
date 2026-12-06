# Acceptance tests for #960: strategic icons per unit kind when zoomed out, and bars that fill from logic over units

Written first, from issue #960 (its Scope, five acceptance criteria, its Proof line and its Oracle line), the design
sections it links and the base commit `c228d141b`, by a job that never saw an implementation; none existed, and no other
worktree, branch or pull request was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding). The Oracle line says no upstream test checks these criteria,
so there is no oracle lane.

## What was read

- The issue (`gh issue view 960`) and its design sections (`node scripts/design-section.mjs --issue 960`): Level of
  detail; Instance `instance@1`: logic columns; Marks in 3D; Mark set: logic columns; Frame budget. Also Camera
  `camera@1` (`fov` is across the wider side) and `docs/parallel-proof.md` section 12a (budget windows).
- At the base, only for surfaces and conventions: `AGENTS.md`; `scripts/proof-change.mjs` (`criterionId`),
  `scripts/budget-window.mjs`, `scripts/budget-tasks.mjs`, `scripts/lanes.mjs` (lane.json); `crates/deep-gpu-layer`
  (`view3d_args.rs`'s call fields, `fed.rs`'s `values` for `evaluate`, `view3d_reply.rs`'s `gpu_ms` and `cpu_ms`,
  `lod.rs`); `crates/deep-canvas-scene3d` (`slots.rs`'s `seen` under `match.me`, `scene.rs`'s `posed` and `project`);
  `crates/deep-canvas` (`camera.rs`'s `screen_basis`, `columns.rs`'s `match_me`, the view input `pixel_scale`); the
  suites `537/` (whose helpers, programs' layout and look this suite imports), `552/` (`seen`, `match.me`), `425/` (3D
  bands), `556/`, `1636/` and `3440/` (budget-window criteria).

Every expected value comes from the issue, the design and this suite's own programs and fixtures.

## Run them

```sh
npm ci --ignore-scripts                 # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/960 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/960/tsconfig.json
```

Each file builds `deep-gpu` (`cargo build --locked --bin deep-gpu`, honoring `CARGO_TARGET_DIR`) and #544's assembler
once, through `../537/helpers.ts`. Folders are temporary; only `ac5-taste.test.ts` writes outside them, its pictures to
`docs/evidence/960/`. Off macOS, or when `view3d` answers `unsupported_platform` or `gpu_unavailable`, a test that
draws fails `INCONCLUSIVE:`; neither is a pass. `lane.json` runs the folder alone (it draws on the GPU).

## The surface under test

Criteria 1 to 3 read the instancer's evaluated bands, projected sizes and centres, bar fills and picks, never pixels,
through `deep-gpu run`'s `view3d` call, which already runs logic (#537), reads `seen` through `match.me` (#552) and
reports `evaluate` paths, `clicks`, `selection`, `timings` and `final`. **Every field, reply field and planted name
below that the issue or the design doesn't give is this job's choice, the smallest the criteria need; the implementer
builds exactly these, or a dispute goes to a blind redraft.**

### Documents

A `view3d` document is a scene as a session holds it (#537's form: an `id`, one writer layer, `seed: 960`, camera `cam`,
`transport: {span: "12s", frame_rate: [60, 1]}`, `requires.modules: {scene3d, logic}`). The logic item `field` writes
`live` bool, `gen` i32, `pos` vec3, `kind` i32, `side` i32, `hp` f64 and `seen` i32, one element a unit, laid out as
#537's programs lay a write region. The look is #537's plain look with three more roles: `side_one`, `side_two` and
`health`.

| Field | As written | Source |
|---|---|---|
| The instancer | `army: instance@1 {of: ["unit"], live, gen, pos, seen}` from `field`, `unit` a hidden `mark.box@1` of 4 × 2 × 6 m | #537, #552 |
| The icon band | on `army`: `lod: {bands: [{below_px: 12, show: "icon", params: {image: {array: "field.kind", as: "u8", assets: [<sha256>, <sha256>]}, tint: {array: "field.side", as: "u8", roles: ["side_one", "side_two"]}, size: 16}}], margin: 0.1}` | the issue's Scope (`image: per kind column → asset`, `tint: side role`, `size: px`); `assets` lists one PNG a kind, by kind value |
| The bar | `health: mark.bar@1 {anchor: "army", offset: 12, fill: {array: "field.hp", as: "f32"}, hide_at: 0.99, role: "health"}`: one bar a slot of `army`, at `army#<slot>` | the issue's Scope; `anchor` this job's name for "anchored at `<instancer>#<slot>`" |

The icons' PNGs and the program are in `view3d`'s `assets` map `{sha256: path}`.

### `view3d`: what this suite adds

| Field | Meaning |
|---|---|
| `pixel_scale: 1 \| 2 = 1` (call) | Device px per view px, as the core's view input `pixel_scale`: `size` stays the view's px and the final target is `size × pixel_scale`. "The same view at 1080p and at 4K" is `size: [1920, 1080]` at `pixel_scale` 1 and 2. Bands, projected sizes, centres, icon sizes and bar rects are in the view's px |
| `evaluate: ["items/<instancer>/bands"]` | Per frame, one entry per slot in slot order: null for a slot not live or not seen on this copy; else `{slot, id: "<instancer>#<slot>.<gen>", bands, px, centre: [x, y], icon}`. `bands`: the bands it draws, `"full"` above the first band, `["full", "icon"]` inside a margin. `px`: its projected size in the view's px, the measure the band reads. `centre`: its element's position projected, in the view's px. `icon`: `{at: [x, y], size}` (view px) where its icon draws, else null. Every live seen slot has an entry whether or not it is inside the frame |
| `evaluate: ["items/<bar>/bars"]` | Per frame, one entry per slot of the bar's instancer, in slot order: null for a slot not live or not seen on this copy; else `{slot, id, shown, rect: [x, y, w, h], fill_px}`: whether the bar draws, the whole bar's rect in the view's px, and the length of its fill in px |
| `--planted <name>` | `band_by_camera_distance`, `bar_reads_previous_step` (below) |

`clicks` (each frame's `[{pick}]`), `selection` (the call's initial selection), `capture`, `targets: ["final"]`,
`timings` (`gpu_ms`, `cpu_ms` per frame) and `from` stand as the base has them. An icon is picked as its unit, so a
click on a seen unit's icon picks `army#<slot>.<gen>`.

### This copy's player

A piece played alone reads `match.me` as 1 (#552: `deep_canvas::columns::match_me`), so this copy is player 1 and a
unit whose `seen` lacks bit 0 is hidden here. No document writes `match.me`.

### Planted twins

Each is a value of `deep-gpu run --planted`, reachable only there, and changes nothing else; `twins.json` maps each
criterion to its twin's name. At the base an unknown name is refused (`bad_input`).

| Name | Criterion | The wrong program | Fails |
|---|---|---|---|
| `band_by_camera_distance` | 1 | the icon band is chosen by the unit's distance from the camera alone: the distance at which it would project to `below_px` under the default field of view (40° across the wider side) in a view 1,920 px wide, whatever the camera's field of view or the view's size, so it switches the same units at both fields of view; the reported projected size stays the unit's true one | `ac1-icons.test.ts`'s planted-band test, naming the first unit in slot order, `army#<slot>.1`, whose projected size is above 12 px while it draws its icon at the halved field of view |
| `bar_reads_previous_step` | 2 | a bar's fill and its shown state read its column as the step before the frame's left it | `ac2-bars.test.ts`'s planted-bar test, naming slot 17 at step 300, whose bar stays hidden at the hp of 0.99 step 299 left |

Criterion 3 names no twin; its test fails a program that draws or picks a hidden unit by its own readings.

## Fixtures

`fixtures.ts`. Units stand at y = 1 m on a grid; slot i at (x0 + spacing (i mod width), 1, z0 + spacing ⌊i ÷ width⌋),
`kind` i mod 2, `side` 0 for the first half and 1 for the second. Cameras are perspective, `fov` 40° across the wider
side (a vertical field of view of 23.14° at 16:9), near 1, far 5,000; "from H m up" is straight down from (0, H, 0) at
the origin, whose screen basis keeps +X right and +Z down, so a unit's projected centre is (960 + x f ÷ (H − 1),
540 + z f ÷ (H − 1)) with f = 960 ÷ tan 20°.

- **The field** (criteria 1, 4, 5): 2,000 units, 50 × 40, 28 m apart, from (−700, −560); slot 1,025 at the origin.
  `hp` 1 for i mod 3 = 0, else 0.25 + 0.7 ((13 i + k) mod 64) ÷ 64; every unit seen. From 3,000 m up every unit is in the
  frame; the oblique view looks from (0, 900, 1,200) at (0, 0, −400), so the units' depths run from about 1,023 m to
  1,975 m and the switch falls inside the field at 40°.
- **The squad** (criterion 2): 64 units, 8 × 8, 10 m apart, from (−35, −35), seen from 200 m up. `hp` by i mod 4: 1;
  0.99 (exactly the line: hidden), and slot 17 0.25 from step 300 (the unit hit); 0.2 + 0.7 ((7 i + k) mod 64) ÷ 64; 0.985.
  Slot 8 (full) is selected.
- **The scouts** (criterion 3): 16 units, 4 × 4, 40 m apart, from (−60, −60), seen from 2,500 m up (icons). `seen` 3
  except slot 5, 2 (player 2 alone) from step 100; `hp` 0.5 for slot 5 and even slots, else 1.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: `#960.` + the first 8 hex digits of the SHA-256 of each criterion's text, trimmed,
white space collapsed. Each test's name starts with `AC<n> #960.<id>`.

| ID | File (tests) | What it asserts |
|---|---|---|
| AC1 `#960.8a7feccc` | `ac1-icons.test.ts` (3) | From 3,000 m up at 1080p and at 4K (`pixel_scale` 2, a 3,840 × 2,160 final target): all 2,000 units draw their icon alone, 16 px, each icon's `at` within 0.5 px of the unit's projected centre computed here. At 50 m every unit draws its full mesh alone. In the oblique view, which holds units on both sides of the switch, every unit draws the same bands at both resolutions, with the same projected size in the view's px (within 0.1%) and 16 px icons. With the vertical field of view halved (`fov` 20.42°, the same oblique view): at both fields of view, every unit whose projected size is below 12 px by more than the 10% margin draws its icon alone and every one above it its mesh alone; each unit's projected size, and so the distance at which it switches, grows twice (within 0.05; the exact projection gives 2.02); some units that draw icons at 40° draw meshes when halved. `band_by_camera_distance` fails the side check, its message naming `army#<slot>.1` and its projected size above 12 px |
| AC2 `#960.91380b90` | `ac2-bars.test.ts` (2) | Steps 290 to 310: each slot's bar is shown exactly when its `hp` is below 0.99 or it is selected (slot 8), its bar at least 4 px long, its fill within one pixel of `hp` × the bar's length. `bar_reads_previous_step` fails, a failure beginning `slot 17 at step 300` |
| AC3 `#960.e5e5901e` | `ac3-seen.test.ts` (1) | Steps 98 and 99: slot 5 draws its icon and its health bar, and a click at its centre at step 99 picks `army#5.1`. Steps 100 and 101: no icon and no bar for it; at step 101 a click at its last position hits nothing, and one on slot 6 picks `army#6.1` |
| AC4 `#960.d85790c1` | `ac4-budget.test.ts` (1) | `benchmarks/budgets.json` holds the task `canvas-battlefield` (`node benchmarks/canvas.mjs battlefield`, margin 0.5, `targets: {battlefield_gpu_ms: 10, battlefield_cpu_ms: 4}`), naming `#960.d85790c1` in `criteria` and #960 in `initialReason`, which the lane's validator accepts against the merge base's budgets. The battlefield (the field from 3,000 m up at 1080p with health bars) draws 2,000 icons and a bar on each of its 1,333 damaged units, and every one of 120 frames carries `gpu_ms` and `cpu_ms`. Then it is `INCONCLUSIVE:` with the debug reading: the limits are measured only by the scheduled budget window, never PASS here |
| AC5 `#960.31c47fa0` | `ac5-taste.test.ts` (1) | The check run (below) writes the five pictures and prints their SHA-256s, then reads `TASTE.json`: none, or a call on other pictures, fails `INCONCLUSIVE:`; `looks_wrong` fails; `looks_right` on exactly these pictures passes. It judges no picture |

### Criterion 4's limits (the owner's answer)

The issue left one ask: the showpiece class as the design states it, or 10 ms of GPU and 4 ms of CPU a frame at 1080p
as the issue's own budget. **The owner chose the issue's own budget: 10 ms of GPU and 4 ms of CPU a frame at 1080p on
the reference Mac.** So the criterion is no longer BLOCKED on the ask. It is measured by the scheduled budget window
(`docs/parallel-proof.md` 12a) on a reference Mac at the merged commit against its merge base, through the task above
(`benchmarks/canvas.mjs battlefield`, which the implementer adds: the battlefield drawn by a release `deep-gpu` at
1,920 × 1,080, each round's p95 `gpu_ms` and `cpu_ms`); the window closes the issue. The test proves the record and the
surface the task reads, and stays `INCONCLUSIVE:` otherwise; the PR says `Part of #960` until the window closes it.

## The taste call

`ac5-taste.test.ts` draws the field with its health bars through `view3d` and takes each picture from the frame's final
target, re-encoded so the same pixels always give the same bytes, into `docs/evidence/960/`:

- `field-3000m-1080p.png`, `field-3000m-4k.png`: from 3,000 m up at `pixel_scale` 1 and 2;
- `field-50m-1080p.png`, `field-50m-4k.png`: at 50 m;
- `zoom-3000m-to-50m.apng`: 30 frames at 1080p from 3,000 m to 50 m, heights evenly spaced in log, 10 frames a second.

`tests/acceptance/960/TASTE.json`, written by whoever records the call after the pictures are attached to the PR and
shown in the session: `{"issue": 960, "criterion": "#960.31c47fa0", "verdict": "looks_right" | "looks_wrong", "who",
"when": ISO 8601, "screenshots": {<each of the five names>: sha256}, "note"?}`. A call stands while this run's five
hashes equal the ones it names. No agent records a call it wasn't given; this job wrote none.

## Readings where the issue leaves a choice

- **"Sizes are in the view's px"** read as the core's `pixel_scale`: 4K is the same 1,920 × 1,080 view at two device px a
  view px, so the same units switch and icons are 16 view px at both.
- **"Halved vertical field of view"**: `fov` is across the wider side, so the halved view's `fov` is the one whose
  vertical field is half of 40°'s at 16:9 (23.14° → 11.57°, `fov` 20.42°). Its focal length is 2.02 times, so
  "twice the distance" holds within 0.05.
- **The band margin**: within 10% of 12 px a unit may draw either band or both; the tests read no band there.
- **Projected size** is the implementation's measure (`px`); the tests hold its side of 12 px against the band drawn,
  its ratio across fields of view, and its equality across resolutions, never an absolute size.
- **"Draws no icon and no bar"**: its `bands` entry null or with no icon, and its `bars` entry null or not shown.

## Not tested, because no criterion reaches it

The icons' images and tints (one per kind, by side), the build bar and stacking up to 4 bars, a bar's offset and its
facing the camera, a hidden unit not announced, the strong defaults written out (`below_px` 12 and `size` 16 are written
here), and the assumption row. They are follow-ups for the implementer's own tests.

## What the implementer adds outside this folder

- In `deep-gpu`'s `view3d`: `pixel_scale`, `evaluate`'s `items/<instancer>/bands` and `items/<bar>/bars`, icons picked
  as their units, and the two `--planted` names.
- In scene3d: the `icon` band on an instancer fed by logic and `mark.bar@1`.
- `benchmarks/budgets.json`'s task `canvas-battlefield` and its mode `battlefield` in `benchmarks/canvas.mjs`.

`BASE-FAILURE.txt` is the run at the base.
