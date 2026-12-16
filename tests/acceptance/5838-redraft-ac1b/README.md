# Acceptance tests for #5838, criterion 1 (blind redraft B): the window draws the launch lab's chart point where `render_back` draws it

Written blind, by a job that never saw an implementation, from issue #5838 (title, opening line, What was seen, Scope,
both acceptance criteria), PR #5830's description (how #4073 drove `deep-show screen`), the design section the issue
links and base commit `dd5bb7de3a` (main on 2026-12-16). The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

**Criterion 1** (`#5838.fb2866b3`, `scripts/budget-window.mjs`'s `criterionId` of its text) is this folder: one test for
the criterion and one for its planted program. Criterion 2 (the readout and the name badge) has nothing here.

## Files

| File | Holds |
|---|---|
| `chart-point.test.ts` | criterion 1 `#5838.fb2866b3`, 2 tests |
| `helpers.ts` | the `deep-show screen` runner, the still reader, the box of differing pixels and the judge; imports `../164/helpers.ts` for the rest |
| `twins.json` | the criterion's ID to its planted program |
| `lane.json` | the folder runs alone: it draws on the GPU |

The house form is #164's: this folder imports `../164/helpers.ts` (and through it `fixtures.ts` and `judges.ts`) for
the launch lab (`labDoc`), the `Script` of calls, `scenarioOf`, the build, the reply readers and the PNG decoder, and
copies nothing.

## What was read

- Issue #5838 and PR #5830's description (its window fix and the window's ball box `[364.80, 246.69, 13.02, 12.85]`).
- `docs/canvas-primitives.md`: Overlay (`node scripts/design-section.mjs --issue 5838`).
- At the base, for surfaces and house form only: `tests/acceptance/164/` (`helpers.ts`, `fixtures.ts`, `judges.ts`'s
  head, `ac16-taste.test.ts`, `lane.json`, `twins.json`), `tests/acceptance/4073/` (README, `helpers.ts`,
  `render-back.test.ts`, `lane.json`, `twins.json`), `tests/acceptance/393/helpers.ts` (its `screen`),
  `crates/deep-show/src/` `screen.rs`, `answer.rs` (the `screen` command's `out`, `t`, `scale`) and `window.rs`
  (`draw`, its reply's `ok`, `width`, `height`, `replies`, `items`, `placeholders`), and
  `crates/deep-show/tests/render_back_world.rs` (a window scenario with a `render_back` call in it).

## The surface under test, and how the point is placed

No new surface. Each run is one `deep-show screen` of #164's scenario (`scenarioOf`: one panel `p1` at
`[0, 0, 960, 540]`) with `window: [960, 540]`, `scale: 1`, `t` = 7.45 s and an `out` PNG. Its calls present #164's
launch lab as `ac16-taste.test.ts` does (`from`, the computed readout, the `marks@1` chart whose rows come from the
world's `landings` occurrence list, the replay, the controls panel), enter speed 10 at 0.3 s, angle 45 at 0.5 s and
fire at 2 s, and ask `render_back` for revision 1 at 7.45 s, 960 × 540. So the window and the still come from one
process, one revision and one time.

- **Where each draws the point**: the same run is made twice, once with the chart and once with the same lab without
  it. The chart is the only difference, so the pixels where the two windows differ are the window's point, and the
  pixels where the two `render_back` stills differ are `render_back`'s. Each is read as the box of those pixels.
- **The judge**: the window's box, less the panel's origin `[0, 0]`, must lie within 1 px of `render_back`'s box on
  every edge. A window that draws no point (its two windows equal) fails, naming `render_back`'s box. A `render_back`
  that draws no point fails too: the criterion's reference is missing, and nothing missing passes.
- Nothing is judged by a colour or a threshold of difference; `render_back`'s `visible` table and the window's `items`
  aren't read, since the issue doesn't say either lists a chart point.

## Readings where the issue leaves a choice

1. **"After a fire"** is the issue's own time: 7.45 s, 4 s into the replay of the landing of a fire at 2 s (speed 10,
   angle 45), as #4073 recorded it.
2. **"The same revision"** is revision 1, the lab's show; the test first holds the show's `rev` to 1.
3. **"The panel position"** is window points less the panel's origin; at scale 1 and a 960 × 540 lab in a 960 × 540
   panel a window point is a panel pixel.

## Planted program

| Name | The wrong program | Fails |
|---|---|---|
| `window_draws_session_items` | The window draws a 3D panel's 2D items from the session's own drawing (`window_drawn` → `live_drawn`), as the base does. `render_back` and everything else unchanged | the criterion's test, whichever way: no point in the window, a point elsewhere, or a refusal |

Reachable only through the scenario's `planted`; the base answers the unknown name `bad_input`, which the twin's test
reports as `NOT PLANTED:`, never a pass. The twin's test runs the criterion's test under the plant and passes exactly
when that fails, by its judge or by any assertion before it, except `BLOCKED:`, `INCONCLUSIVE:` and `NOT PLANTED:`,
which it passes on as its own failure. `twins.json` maps `#5838.fb2866b3` to it.

## Run them

```sh
npm ci                          # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/5838-redraft-ac1b --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5838-redraft-ac1b/tsconfig.json
```

- **Build.** `cargo build --locked -p deep-show --bin deep-show` (the full set), started by the file through #164's
  `useBins` and copied to a temporary folder. With no cargo the test is `BLOCKED:`.
- **GPU and platform.** `deep-show screen` draws with GPUI's offscreen Metal renderer, macOS only. Off macOS it answers
  `unsupported_platform`, and with no GPU `gpu_unavailable` (as the answer's `code`, a placeholder's or
  `render_back`'s); either makes a test `BLOCKED:`, never a pass. The folder runs alone (`lane.json`).
- **Runs.** Four `deep-show screen` processes, two a test, each baking one 16 s world; evidence folders are temporary
  and deleted.

## Not run, and not tested

Written on a Linux machine with no grant to build or test: only `tsc` was run (it passes). No test has run, at the base
or anywhere, and the planted program has not run. Not tested: scale 2, the readout and the name badge (criterion 2),
other times, a 2D panel.
