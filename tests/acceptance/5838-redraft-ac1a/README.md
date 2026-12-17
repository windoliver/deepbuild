# Acceptance tests for #5838, criterion 1 (blind redraft A): the window draws the launch lab's chart point where `render_back` draws it

Written by a blind job that saw only issue #5838, PR #5830's description, the design section the issue links and base
commit `dd5bb7de3a` (main on 2026-12-16). It never saw an implementation or another draft. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

**Criterion 1** (`#5838.fb2866b3`, `scripts/budget-window.mjs`'s `criterionId` of its text) is this folder: one test
for the criterion and one for its planted program. Criterion 2 (the readout's box and the name badge's box) is not
here.

## Files

| File | Holds |
|---|---|
| `chart-point.test.ts` | criterion 1 `#5838.fb2866b3`, 2 tests |
| `helpers.ts` | the `deep-show screen` runner, the still reader, the pixel-difference edges and the judge; imports `../164/helpers.ts` for the rest |
| `twins.json` | the criterion's ID to its planted program |
| `lane.json` | the folder runs alone: it draws on the GPU |

The house form is #164's and #4073's: this folder imports `../164/helpers.ts` (and through it `fixtures.ts` and
`judges.ts`) for the launch lab (`labDoc`), the `Script` of calls, `scenarioOf`, the build, the reply readers and the
PNG decoder, and copies nothing.

## What was read

- Issue #5838 (What was seen, Scope, both criteria) and PR #5830's description (how #4073 drove `deep-show screen`
  and `render_back` on the launch lab).
- `docs/canvas-primitives.md`: Overlay (`node scripts/design-section.mjs --issue 5838`).
- At the base, for surfaces and house form only: `tests/acceptance/164/` (`helpers.ts`, `fixtures.ts`,
  `ac16-taste.test.ts`, `lane.json`, `twins.json`), `tests/acceptance/4073/` (all of it),
  `tests/acceptance/393/helpers.ts` (its `screen`), `crates/deep-show/src/screen.rs`, `window.rs`, `answer.rs`,
  `main.rs`'s `read_line`, `crates/deep-show/tests/render_back_world.rs`, `scripts/budget-window.mjs`
  (`criterionId`).
- Nothing was run: `deep-show screen` is macOS-only and this job had no build grant.

## The surface under test

No new surface. `deep-show screen` (the scenario's calls run, then the window drawn at `t` and `scale` to the PNG at
`out`, its answer carrying the calls' `replies`) over #164's scenario with `window: [960, 540]`, `t` 7.45 s and
`scale` 1. One scenario holds the lab, `deep_show`, the three inputs (speed 10 at 0.3 s, angle 45 at 0.5 s, fire at
2 s), an `eval` of the chart's rows and a `render_back` at 7.45 s, revision 1, 960 × 540. So the window and its
reference still come from one process, one revision and one time.

**The lab** is #164's taste lab, as #4073 recorded it in the window: `labDoc` with the launcher, the computed readout,
the point chart (`marks@1`, rows from the world's `landings` occurrence list), the replay and the controls overlay.

**Where a picture draws the point** is read by pixels, not by a box list: the same scenario is drawn twice, once with
the lab and once with the same lab without its `chart` item. Everything else in the two pictures is the same
document at the same time, so the pixels that differ are the chart's point. Their edges (left, top, right, bottom,
right and bottom exclusive) are where it is drawn:

- in `render_back`'s two stills: the reference. It must differ (the still draws the point), or the test fails at a
  precondition, never passes;
- in the two window PNGs, less the panel's origin (0, 0, the scenario's one panel over the window): what is judged.

**Pass**: each window edge is within 1 px of `render_back`'s. **Fail**: the two windows are identical (no point), an
edge is more than 1 px off, the window is not 960 × 540, the window draws its 3D panel as a placeholder, or `screen`
draws no window.

Preconditions, asserted before the judgement: both labs are `presented`; `eval` at 7.45 s reads one chart row, x
10.19 (within 0.05) and angle 45, the issue's numbers; `render_back` presents both stills.

## Readings where the issue leaves a choice

1. **"After a fire" and the time** are the issue's: fire at 2 s with speed 10 and angle 45, the window at t =
   7.45 s, 4 s into the landing's replay, scale 1.
2. **"The panel position `render_back` draws it"** is the edges of the pixels the chart adds to `render_back`'s
   still. The window's `items` list is not used: at the base it lists a 3D panel's 3D boxes only, and the criterion
   names a drawn position.
3. **Within 1 px** is per edge: the largest of the four edge offsets is at most 1.

## Planted program

| Name | The wrong program | Fails |
|---|---|---|
| `window_draws_session_items` | the window draws a 3D panel's 2D items from the session's own drawing (`window_drawn` → `live_drawn`), as the base does | the criterion's test, in whatever way: the twin test passes when the judgement returns any failure or any step of the check stops, except `BLOCKED:` and a `bad_input` answer, which it rethrows, so neither passes |

Reachable only through the scenario's `planted`; the base answers the unknown name `bad_input`, so at the base the
twin test fails rather than passes. `twins.json` maps `#5838.fb2866b3` to it.

## Run them

```sh
npm ci                          # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/5838-redraft-ac1a --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/5838-redraft-ac1a/tsconfig.json
```

- **Build.** `cargo build --locked -p deep-show --bin deep-show` (the full set), started by the file through #164's
  `useBins` and copied to a temporary folder. With no cargo the test is `BLOCKED:`.
- **GPU.** The window and `render_back` draw on this Mac's GPU. Off macOS `screen` answers `unsupported_platform`,
  and with no GPU `gpu_unavailable` (as an answer or a placeholder): a test is then `BLOCKED:`, never a pass. The
  folder runs alone (`lane.json`).
- **Runs.** Four `deep-show screen` processes, two a test; evidence folders and PNGs are temporary and deleted.

## Not run, and not tested

Nothing has run: no test has been seen to pass or fail, at the base or after a fix, and the planted program has not
run. Only `tsc --noEmit` was run (it passes). Not tested: scale 2, the readout and the name badge (criterion 2),
other 2D items of a 3D panel, times outside the replay.
