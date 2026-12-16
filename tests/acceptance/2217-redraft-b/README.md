# #2217's blind redraft b: criterion 4's first sentence

Written blind at base `8e14a71eb6` from issue #2217 (its Scope, criteria and Proof line), the design sections it links
(Light and the light policy; Material; Light without history), AGENTS.md's Proof section and the surface contract the
issue's first blind draft chose for the `penumbra` relation, by a job that never saw an implementation of #2217,
another worktree, branch or pull request. It covers one sentence: the first of criterion 4, the twins. Criteria 1 to 3
and criterion 4's other two sentences are not here, and this folder plants nothing.

| Criterion | Clause | File | Test |
|---|---|---|---|
| AC4 `#2217.daa67e1b` | "With soft shadows off … the criterion doesn't apply" | `ac4-soft-shadows-off.test.ts` | 1: BLOCKED, naming the count the row takes; the soft fixture judged |
| AC4 `#2217.daa67e1b` | "With soft shadows off the penumbra takes 2 values" | `ac4-soft-shadows-off.test.ts` | 2: the row takes 2 values, and `penumbra` counts 2 |

## What was read

- The issue and `node scripts/design-section.mjs --issue 2217`.
- The surface contract: `relation` with `relation: "penumbra"`, one side `ground`, the target `linear`, and the reply
  fields `row`, `lit`, `values` and `between` beside #458's `relation`, `result`, `reason`, `sides` and `first`;
  BLOCKED when the document's key sun casts no soft shadow (no `light_policy.soft`), its reason naming the count as
  `<n> values`; the first draft's fixture and its soft-shadows-off twin, the same document naming no `light_policy`.
- `tests/acceptance/458/relations/` (README, `helpers.ts`): #458's `relation` call, `deep-gpu run`'s protocol, the
  look and the document forms. Its helpers are copied here and cut down, not imported.
- `tests/acceptance/448-redraft/README.md` and `tests/acceptance/5530-redraft-a/` (the build through `scripts/lease`,
  `lane.json`, `tsconfig.json`).
- At the base: `crates/deep-canvas-scene3d/src/light/shadowing.rs` and `sets.rs` (a document naming no `light_policy`
  keeps the sun's tent; naming one turns PCSS on), `crates/deep-scene3d-render/src/sun_plane.wgsl`
  (`receiver_plane_filter`), and `crates/deep-canvas/src/camera.rs` (`screen_basis`: looking straight down keeps +X
  as the frame's right).

## The surface

`deep-gpu run`, one JSON line in and one out. `view3d` exists at the base and draws both documents; `relation` exists
at the base for #458's eight names, and `penumbra` is new, so the base answers it `bad_input`.

## The fixture

The first draft's, generated in `helpers.ts` (`penumbraDoc`) and written to a temporary folder:

| | |
|---|---|
| Frame | 512 × 64, frame 0 at 30 fps, `class: "export"`; the look is #458's physical look (tone map none, exposure 0, one sample, a 1 px box filter, no bloom) |
| Camera | `camera@1`, orthographic, from (0.7, 5, −1) to (0.7, 0, −1), `view_width` 2: straight down, 2 m across 512 px, +X to the right |
| Ground | `mark.box@1` 8 × 0.2 × 8 m at (0, −0.1, 0), its top at y = 0; `material@1` white, `specular_level` 0, roughness 1, metallic 0 |
| Plate | `mark.box@1` 1 × 0.02 × 1 m at (0, 1, 0), the same material |
| Sun | `key`, `light.sun@1`, 3 lx, white, `shadow: true`, `angle: 5`, `at.rot` (−45, 0, 0): 45°, shining toward −Y and −Z |
| Sky | `sky@1` black, no ambient |
| Soft shadows | on: `light_policy: {soft: {method: "pcss"}}`; off (the twin): no `light_policy` |

The plate's shadow falls 1 m toward −Z. The middle row, row 32, runs along +X at z = −1 from x = −0.3 to 1.7 m,
starting under the shadow and crossing its side edge at x = 0.5 m at right angles. Every field is one the base's
`view3d` takes: the test's first step draws both documents through `view3d` before it asks for the relation.

## What the test asserts

The row is read here from `view3d`'s own `linear` target of the twin (f32 RGBA, row 32, R), the frame `penumbra` reads,
since `penumbra` draws each side as `view3d`'s `class: "export"` does. That holds whether or not a `BLOCKED` reply
returns its targets, which #458's rule asks only of PASS and FAIL.

1. **The criterion doesn't apply.** One `deep-gpu run`: `view3d` of the twin and of the soft fixture, then `penumbra` on
   each. Both documents draw (one frame, `final` written). The twin's reply names `penumbra`, its `result` is
   `BLOCKED`, its `row` 32, its `values` the number of distinct values row 32 takes, and its `reason` names that count
   as `<n> values`. The soft fixture's reply is judged, `PASS` or `FAIL`; which one is criterion 1's, not this test's.
2. **The penumbra takes 2 values.** One `deep-gpu run`: `view3d` of the twin, then `penumbra` on it. Once `penumbra`
   answers, row 32 takes exactly 2 distinct values, the darker below 10% of the brighter, and the reply's `values` is 2
   and its `reason` names `2 values`.

## How the sentence is read

- **"Soft shadows off"** is the contract's twin: the same document naming no `light_policy`, so its key sun keeps the
  default filter and casts no soft shadow. At the base `light_policy: {}` already turns PCSS on (`Shadowing::named`),
  so naming a policy without `soft` would not turn soft shadows off.
- **"The penumbra takes 2 values"** counts what the issue counts in criterion 1's planted twin, where "a planted filter
  of 4 fixed taps takes 5 values": every distinct value of the row, the shadow and the lit ground included (0, ¼, ½,
  ¾ and 1 make 5). So 2 values is a row that is shadow, then lit ground, with nothing between: this test's own count
  of the row and the reply's `values` are both 2.
- **"The criterion doesn't apply"** is `BLOCKED`, never `PASS` (AGENTS.md, invariant 2) and never `FAIL`: a row of 2
  values would fail criterion 1's count of 16, and the twin must not be judged by it. The reason names the count, as
  the contract says. The soft fixture in the same run is judged, so `BLOCKED` follows the soft shadows alone.
- **The two clauses are two tests.** The first holds the relation's rule whatever count the frame gives; the second
  holds the issue's number. They part only if the twin's frame doesn't take 2 values, which the relation can't change:
  the Scope keeps how shadows draw out of this task (Readings on the base, below).

## Readings on the base

A probe, run once on the base under a test grant, drew both documents through `view3d` and read row 32's R in `linear`
(the probe is not part of this folder; its numbers are recorded here only):

| Document | Distinct values in row 32 | Strictly between 10% and 90% of lit | Lit (mean of the brightest 32) | Where it changes |
|---|---|---|---|---|
| Soft shadows (PCSS) | 29 | 22 | 0.6748 | x = 190 to 218 |
| Soft shadows off (no `light_policy`) | 4: 0, 0.0613, 0.3682, 0.6748 | 1 | 0.6748 | x = 203 to 205 |

Lit is 3 lx × cos 45° ÷ π = 0.675, the white ground's linear value. With soft shadows off the edge is the sun's 3 × 3
texel tent (`receiver_plane_filter`), two pixels wide at 3.9 mm a pixel, so the twin's row takes 4 values, not the 2
of a hard edge. So on a build that keeps the base's shadows, as the Scope says this task does:

- test 1 can pass: `BLOCKED`, `values` 4, its reason naming `4 values`;
- test 2 fails on the row's own count, 4 values where the issue says 2, whatever `penumbra` does.

Test 2 is kept as the issue's number. Its failure is the owner's call, not the implementer's: the twin's frame takes 2
values only if soft shadows off draws a hard edge, a change to how shadows draw that the Scope leaves out; otherwise the
issue's 2 is a starting value to be set on the reference Mac, which only the owner can move (AGENTS.md: never drop or
move criteria without approval).

## Run it

The file builds `deep-gpu` with `scripts/lease cargo build --locked --bin deep-gpu` into this checkout's `target/`
(`CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`), copies the binary out and draws on the Metal device, so it runs
alone (`lane.json`).

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
scripts/lease npm ci --ignore-scripts
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2217-redraft-b --testTimeout=1800000 --no-file-parallelism
npx tsc -p tests/acceptance/2217-redraft-b/tsconfig.json
```

Off macOS it fails with a message starting `INCONCLUSIVE:`. On the base it fails on `bad_input`
(`BASE-FAILURE.txt`).
