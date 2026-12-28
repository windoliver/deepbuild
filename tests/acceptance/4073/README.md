# Acceptance tests for #4073, criterion 2: what a `render_back` still draws after a landing and inside a replay

Written first, by a job that never saw an implementation, from issue #4073 (title, opening line, Scope, both
acceptance criteria, Proof line), PR #4064's description, the design sections the issue links and base commit
`cbd26928e` (main on 2026-12-15). The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job (design: Dogfooding).

**Criterion 1** (`#4073.ce790cc1`, the screenshots and the taste call) is held by `tests/acceptance/164/ac16-taste.test.ts`,
as the issue's Proof line says, and has nothing here. **Criterion 2** (`#4073.610d7adc`, `scripts/budget-window.mjs`'s
`criterionId` of its text) is this folder: one test per sentence and one for its planted program.

## Files

| File | Holds |
|---|---|
| `render-back.test.ts` | criterion 2 `#4073.610d7adc`, 3 tests |
| `helpers.ts` | the runner, the still and picture readers, the two judges; imports `../164/helpers.ts` for the rest |
| `twins.json` | the criterion's ID to its planted program |
| `lane.json` | the folder runs alone: it draws on the GPU |
| `BASE-FAILURE.txt` | the file run once at the base |

The house form is #164's: this folder imports `../164/helpers.ts` (and through it `fixtures.ts` and `judges.ts`) for
the launch lab (`labDoc`), the `Script` of calls, the build, the reply readers and the PNG decoder, and copies nothing.

## What was read

- Issue #4073 and PR #4064's description (its Open list: "In `render_back`'s stills after the landing the readout
  still reads `0 m` and the chart draws no point, while `eval` reads 10.19 m and one row. `render_back` also draws no
  replay").
- `docs/canvas-primitives.md`: Overlay and Time remap (`node scripts/design-section.mjs --issue 4073`).
- At the base, for surfaces and house form only: `tests/acceptance/164/` (README, `helpers.ts`, `fixtures.ts`, the
  head of `judges.ts`, `ac04-landings.test.ts`, `ac16-taste.test.ts`, `lane.json`, `twins.json`,
  `BASE-FAILURE.txt`), `tests/acceptance/164-redraft-replay/README.md` (how a landing's flick tc is read), the
  READMEs of `tests/acceptance/1722/` and `3017/` and 1722's `ac1`; `crates/deep-show/src/` `main.rs` (the
  `render_back` and `eval` calls), `ask.rs` (`render_back`), `probe.rs` (`render_back_3d`), `scene3d.rs` (`Shown`,
  the visible table), `over3d.rs` (`items2d`), `frames.rs` (`eval`'s `pixels`, `texts`, `rows`), `kinds.rs` and
  `defaults.rs` (`marks@1`'s fixed columns), `deep-canvas-marks/src/data.rs` (a point's size);
  `scripts/budget-window.mjs` (`criterionId`), `scripts/lanes.mjs` and `scripts/alone-lint.mjs` (a lane file's
  reason).
- Two probes on the base's `deep-show`, not committed (below).

## What the base does (probed)

The launch lab of #164 (`labDoc` with the launcher, the computed readout and the point chart), pressed at 0.3 s
(speed 10), 0.5 s (angle 45°) and 2 s (fire), drawn at 960 × 540:

- `eval` at 5 s reads the readout `10.18605899810791 m`, `items/chart/params/n` 1 and the row x 10.186, angle 45.
  The landing's hit is at step 414 (tc = 3.45 s).
- **`eval` with `pixels: true` and `render_back` draw the same frame bit for bit when they read the same values**:
  before the press both give PNG `76f4b25d…`. After the landing they differ in 932 px, all inside the readout's
  text (x 12 to 145, y 15 to 25): `eval`'s picture says `10.18605899810791 m`, the still `0 m`.
- **`eval`'s picture draws no point for a chart whose rows come from an occurrence list**, though `eval` reads one
  row. A `marks@1` point with fixed columns (`n`, `columns` in `{dtype, data}` form) is drawn by both, identically,
  and `render_back` lists it in its `visible` table with its box. Overlay text and an empty chart get no row there.
- Inside the replay (the lab with `time_remaps.again`) `eval` at tc + 4 s reads the ball where it reads it at
  tc − 1 s, child time, and the readout and chart at parent time (10.19 m, one row). `render_back` at tc + 4 s draws
  the frame it draws at tc + 10.5 s (the ball off the frame in both), and not the ball in flight it draws at tc − 1 s.

## The surface under test, and how a still "shows" a value

No new surface. Everything goes through `deep-show run` (#393's scenario on the virtual clock), its `input`, `world`,
`eval` (`paths`, `pixels`, `size`) and `render_back` (`snapshots`, `visible`) calls, as #164's suite drives them. The
stills are read by their pixels, decoded from the evidence store, and compared bit for bit with a picture the same
build draws through an existing path; nothing is judged by a threshold or a colour.

- **The readout**: the still at 5 s equals `eval`'s own picture of the same document at the same time and size
  everywhere outside the chart's point. `eval`'s picture is `eval`'s drawing of the values it reads, and the probe
  shows the two paths agree bit for bit when the values agree. A still that draws `0 m`, or any text but the one
  `eval` reads, differs in the readout's pixels.
- **The chart's point**: since `eval`'s picture draws no point for a chart fed by an occurrence list, the reference is
  a second document, the same lab whose chart holds the row `eval` read (`x` and `angle` as `eval` returns them) as
  fixed columns, `n: 1`, with the same `encode` and `paint`. Its `render_back` still lists `chart` in `visible`, and
  that row's box is where the point is judged: the lab's still must have the reference's pixels inside it. A still
  that draws no point, or a point at another place, differs there. A reference that lists no `chart` row fails the
  test rather than passing it.
- **The replay**: the still 4 s into the replay of the landing (tc + 4 s, tc the hit's step × the step's flicks, as
  #164's redraft reads it) must equal the still at its child time tc − 2 s + 4 s ÷ 4 = tc − 1 s, bit for bit, and
  differ from the still at tc + 10.5 s, after the replay's 10 s. `eval` is held to the same reading first: its ball
  at tc + 4 s equals its ball at tc − 1 s. A still drawn at parent time fails both (on the base the ball is off the
  frame at tc + 4 s and at tc + 10.5 s, so those two stills are equal).

## Readings where the issue leaves a choice

1. **"After a landing"** is 5 s, 1.55 s after the 45°, 10 m/s landing of a press at 2 s; `eval` must read 10.19 m within
   0.1 m and one row there first (the issue's numbers).
2. **"Shows the readout's value"** is drawn as `eval`'s picture draws the readout at that time; "**the chart's
   point**" is drawn as the chart draws that row when it holds it as columns (above).
3. **The replay test's lab has no readout and no chart.** Inside a replay `eval` reads them at parent time while the
   ball shows child time, so with them in the lab "the frame at child time" would ask the still to show `0 m` where
   `eval` reads 10.19 m. Without them the sentence reads one way: the still is the frame at child time.
4. **The controls overlay** (`overlay.controls@1`) is left out of both labs: it is criterion 1's, and the base skips it
   with `unknown_kind`, which would stop these tests before their own assertions.

## Planted program

| Name | The wrong program | Fails |
|---|---|---|
| `render_back_draws_unplayed` | `render_back` draws a 3D revision as the base does: each driver's target at the revision's own value (the readout `0 m`), a chart whose rows come from an occurrence list with none, and parent time inside a replay. `eval` and everything else unchanged | both tests: the first naming 5.0000 s, the readout and the chart's point; the second naming the still 4 s into the replay |

Reachable only through the scenario's `planted`; the base answers the unknown name `bad_input`. `twins.json` maps
`#4073.610d7adc` to it.

## Run them

```sh
npm ci                          # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run \
  --root tests/acceptance/4073 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/4073/tsconfig.json
```

- **Build.** `cargo build --locked -p deep-show --bin deep-show` (the full set), started by the file through #164's
  `useBins` and copied to a temporary folder. With no cargo the test is `BLOCKED:`.
- **GPU.** `render_back` and `eval`'s pixels draw on this Mac's GPU. With none (`unsupported_platform`,
  `gpu_unavailable`) a test is `BLOCKED:`, never a pass. The folder runs alone (`lane.json`).
- **Runs.** Six `deep-show run` processes, two a test, each baking one 16 s world; evidence folders are temporary and
  deleted. On the base the file took 12 s once `deep-show` was built.

## Not run, and not tested

No implementation exists, so no test has been seen to pass and the planted program has not run. Not tested: the
controls overlay (criterion 1), a replay's `.active` and `.progress`, a readout drawn during a replay, seeks.
