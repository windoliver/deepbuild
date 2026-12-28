# Acceptance tests for #5838: the window draws the launch lab's chart point as `render_back` does, and its readout clear of the name badge

Written first, by a job that never saw an implementation, from issue #5838 (title, What was seen, Scope, both
acceptance criteria), PR #5830's description, the design section the issue links and base commit `dd5bb7de3a` (main
on 2026-12-16). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

| Criterion | ID (`scripts/budget-window.mjs`'s `criterionId`) | File |
|---|---|---|
| `deep-show screen` of #164's launch lab after a fire draws the chart's point at the panel position `render_back` draws it for the same revision and time, within 1 px | `#5838.fb2866b3` | `chart-point.test.ts`, 2 tests |
| In that window, at scales 1 and 2, the readout's box and the name badge's box don't intersect | `#5838.5290154e` | `badge-clear.test.ts`, 3 tests |

## Files

| File | Holds |
|---|---|
| `chart-point.test.ts` | criterion `#5838.fb2866b3` and its planted program |
| `badge-clear.test.ts` | criterion `#5838.5290154e`, one test a scale, and its planted program |
| `helpers.ts` | the launch lab as drawn here, the `deep-show screen` runner and reply reader, the still reader, the pixel and box judges; imports `../164/helpers.ts` for the rest |
| `twins.json` | each criterion's ID to its planted program |
| `lane.json` | the folder runs alone: it draws on the GPU and in a window |

The house form is #164's and #4073's: this folder imports `../164/helpers.ts` (and through it `fixtures.ts`) for
`labDoc`, the `Script` of calls, `scenarioOf`, the build (`useBins`), the PNG decoder and `blocked`, and copies
nothing.

## What was read

- Issue #5838 and PR #5830's description (how #4073 drove `deep-show screen` and `render_back`).
- `docs/canvas-primitives.md`: Overlay (`node scripts/design-section.mjs --issue 5838`).
- At the base, for surfaces and house form only: `tests/acceptance/164/` (`helpers.ts`, `fixtures.ts`,
  `ac16-taste.test.ts`, `lane.json`), `tests/acceptance/4073/` (all files), `tests/acceptance/393/helpers.ts`'s
  `screen`, `tests/acceptance/506/ac1-screen-masked.test.ts`; `crates/deep-show/src/` `answer.rs` (the `screen`
  line: `out`, `t`, `scale` 1 to 4, a scenario `window`), `screen.rs`, `window.rs` (`draw`: the reply's `ok`,
  `width`, `height`, `replies`, `items`, `placeholders`; the name tab at the panel's top-left; a 3D panel's 2D items
  from `window_drawn`), `hub/bands.rs` and `hub.rs`'s `agent_name` (the badge shows the session's name);
  `crates/deep-show/tests/render_back_world.rs` (the window's ball box against `render_back`'s `visible` box, within
  1 px); `scripts/budget-window.mjs` (`criterionId`).
- Nothing was run: `deep-show screen` is macOS-only and this job ran on a Linux machine with no grant to build.

## The lab and the run

The launch lab is #164's `labDoc` with the launcher (`from`), the computed readout `landed`, the point chart `chart`
(`marks@1`, rows from the `lab` world's `landings` occurrence list), the replay `again` and the controls panel, as
`ac16-taste.test.ts` presents it. One `deep-show screen` line holds #164's scenario (`scenarioOf`: session
`sess-alpha`, named "Agent alpha: physics labs", the doc in panel `p1` at `[0, 0, 960, 540]`) plus `window: [960,
540]`, `out` (a PNG path), `t` = 7.45 s in flicks and `scale`, and, for a planted test, `planted`. Its calls: the
show, speed 10 at 0.3 s, angle 45 at 0.5 s, fire at 2 s, and `render_back` of revision 1 at 7.45 s, 960 × 540. 7.45 s
is #4073's time: 4 s into the replay of the 3.45 s landing.

## What each test reads

**Criterion `#5838.fb2866b3`, by pixels only, through surfaces the base has.** Two `screen` runs at scale 1, the lab
with its chart and the same lab without it. The chart's point in `render_back` is the bounding box of the pixels
where the two runs' stills (`replies[back].snapshots[0]`, from the evidence store) differ; the test first requires
that box to exist. The chart's point in the window is the bounding box of the pixels where the two windows' PNGs
differ. Each of the window box's four edges must lie within 1 px of the still's. A pixel differs when any channel
differs by more than 8 (`TOLERANCE`), so a GPU's rounding between two runs isn't read as a drawing. The panel's
origin is the window's origin and the document's size is the panel's, so a still pixel and a window point at scale 1
are the same place. A window that draws no point (the base: its 3D panel draws the session's own drawing, which has
none) gives no box and fails naming "the chart's point"; one at another place fails naming both boxes.

**Criterion `#5838.5290154e`, from two reply fields, the drawing checked by pixels.** The base reports no box for the
badge or for the readout (its 3D panel's `items` rows are the 3D scene's boxes only), so the test expects two reply
fields of `deep-show screen`, in window points (the unit `items` already uses), `[x, y, w, h]`:

- the readout as a row of `items`: `{"id": "landed", "layer": …, "box": [x, y, w, h]}`, the form `items` already has
  for a 2D layer's items. The issue's "the readout's box" names it.
- `badges`: a new list, one row a name badge the window draws, `{"name": "Agent alpha: physics labs", "box": [x, y, w,
  h], …}`; only `box` is read, `name` is only quoted. The issue's "the name badge's box" names it. The test needs
  exactly one row (one agent panel).

Then, at scale 1 and at scale 2 each: two `screen` runs, the lab with its readout and without it. The readout's pixels
are the bounding box (in device px ÷ scale, so in points) of where the two PNGs differ; it must exist and lie inside
the reported readout box, 1 pt slack, so a reported box that isn't where the readout draws fails. The readout's box
and the badge's box must not intersect (their overlap has zero area). A window that draws the readout under the
badge reports intersecting boxes and fails naming "intersect" and the scale.

## Readings where the issue leaves a choice

1. **"#164's launch lab after a fire"** is the lab as #164's taste test presents it, controls panel included, fired at
   2 s with speed 10 and angle 45; **"the same revision and time"** is revision 1 at 7.45 s, the issue's numbers.
2. **"Draws the chart's point at the panel position"** is read as the box of the chart's drawn pixels, in both
   pictures, found by removing the chart; if `marks@1` draws more than the point (an axis, say), the box covers that
   too, in both, which keeps the comparison the same. If the badge hides the point in the window, the point isn't
   drawn there and the test fails, as the criterion reads.
3. **Criterion 1 is judged at scale 1 only**, as the issue's numbers are; criterion 2 names both scales.
4. **"The readout's box"** is the box the window reports for it, not its visible pixels: under a badge, the covered
   part of the readout draws nothing, so its visible pixels alone could sit beside the badge and never intersect.
   The pixels are held only to lie inside the reported box.
5. **The badge's box isn't checked against its pixels**: the base gives no way to draw the window without it. A box
   reported away from where the badge draws would pass this test; the twin below is the wrong program the test
   is sized against.

## Planted programs

| Name | The wrong program | Fails |
|---|---|---|
| `window_draws_session_items` | the window draws a 3D panel's 2D items from the session's own drawing (`window_drawn` → `live_drawn`), as the base does, not from `items2d` over the document with its outputs as `render_back` does; everything else unchanged | `chart-point.test.ts` test 2: no chart's point at 7.4500 s |
| `window_badge_over_readout` | the window lays the readout where the base does, under the name badge at the panel's top-left, at both scales; it still reports both boxes | `badge-clear.test.ts` test 3: the readout's and the badge's boxes intersect, at scale 1 and at scale 2 |

Reachable only through the scenario's `planted`; the base answers an unknown name `bad_input`. `twins.json` maps each
criterion's ID to its program.

## Run them

On macOS, the window drawn with GPUI's offscreen Metal renderer:

```sh
npm ci                          # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/5838 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5838/tsconfig.json
```

- **Build.** `cargo build --locked -p deep-show --bin deep-show`, started by each file through #164's `useBins` and
  copied to a temporary folder. With no cargo the test is `BLOCKED:`.
- **GPU and window.** `deep-show screen` answers `unsupported_platform` off macOS; it or `gpu_unavailable`, in the
  answer, a placeholder or `render_back`'s reply, makes a test `BLOCKED:`, never a pass. The folder runs alone
  (`lane.json`).
- **Runs.** Each test runs two `deep-show screen` lines, each baking one 16 s world (the twin of criterion 2 four);
  temporary folders are deleted.

## Not run

No test here has run: no implementation exists, and the base can only be run on a Mac. There is no
`BASE-FAILURE.txt`; the first Mac run at `dd5bb7de3a` writes it. Expected there: `chart-point.test.ts` test 1 fails
with no chart's point in the window, `badge-clear.test.ts` tests 1 and 2 fail with no readout box and no badge, and
both twins answer `bad_input`.
