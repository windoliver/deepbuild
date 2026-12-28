# Blind redraft for #3865: #149's strokes family fixture, in a form every reader takes

A blind redraft of `tests/acceptance/149/fixtures/families/strokes.json` for AC10 (`#149.affd8de8`, budgets), written
from issues #149 and #462 (bodies, no comments), the design and base commit `342eae04a` only. No implementation of
#3865 was seen. Nothing outside this folder changed; `../149/` and the other redraft folders stay as they are.

## Why

`benchmarks/canvas.mjs`'s `drawn-frames` mode, and so AC10's family-budget test, draws every family fixture both as
`film2d` and as `view3d`, each with its look laid over `../149/fixtures/look.json`. The first draft's strokes look says
`"orient": "flow"`, a bare string. At the base the 2D reader (`deep-canvas-drawn`'s `spec::strokes`) doesn't read
`orient`, but the 3D reader of look@1's strokes on surfaces (`deep-canvas-scene3d`'s `strokes::read`, reached from
`view3d` through `Look3::read`) takes `orient` only as an object, `{"surface": "u" | "v"}` or `{"flow": …}`, and refuses
a string with `strokes/orient`, so `view3d` answers `look: strokes/orient` and the mode can't time the strokes family in
3D. Its `{"flow": …}` form is refused too: it names a vector field item, and no module at the base registers one
(`strokes/orient/flow: no vector field kind to read`).

## What was read

- AGENTS.md; issues #149 and #462 (bodies).
- `docs/canvas-primitives.md`: Look `look@1`: strokes on surfaces (its one line of fields, `orient: field (a surface
  direction or a flow field)`, `palette: {region → [palette name]}`); light; paper; line profiles.
  `node scripts/design-section.mjs --issue 149` and `--issue 462` print nothing at this base (both issues are closed),
  so the sections were read from the links in the issues' bodies.
- `tests/acceptance/149/`: README, `helpers.ts`, `budgets.test.ts`, `fixtures/look.json`, `fixtures/families/`.
  `../149-redraft-ac10/`, `../149-redraft-1830/` (README, `budgets.test.ts`), `../149-redraft-ac5/` for the house style
  of the swapped redrafts; `../980-redraft-ac9/` and `../968-redraft-1830/` for provenance.
- `tests/acceptance/462/README.md`, "Document fields (the shapes the issue leaves open)", and its `helpers.ts` stroke
  looks.
- At the base, for what the readers take: `crates/deep-canvas-scene3d/src/{strokes,look}.rs`,
  `crates/deep-canvas-drawn/src/spec.rs` (`strokes`), `crates/deep-canvas-marks/src/drawn.rs` (`strokes_medium`),
  `crates/deep-gpu-layer/src/view3d/parse.rs`, `benchmarks/canvas.mjs` (`drawnFamilies`, `drawn-frames`),
  `packs/art-1.0.0/pack.json` (art@1's brush, dab and dot looks), `docs/parallel-proof.md` ("A suite's own lane file"),
  `scripts/lanes-lists.mjs`.

## What it replaces

- `../149/fixtures/families/strokes.json`, by `fixtures/families/strokes.json` here, for every AC10 reader that draws
  the strokes family.
- The whole of `../149-redraft-1830/budgets.test.ts` (itself in `../149/budgets.test.ts`'s place), by `budgets.test.ts`
  here, since `scripts/lanes-lists.mjs`'s `redrafted` swaps whole files. Its three tests keep their titles, criterion
  ID, modes, checks, limits and lane judgement with each run's load. Only the family-budget test changes: the strokes
  family's two entries must name this folder's fixture. The budgets.json and paper-cost tests are 1830's, unchanged.
  `../149-redraft-ac10/` reads no strokes fixture and stays as it is.

The one field changed:

| Field | First draft | Here | Why |
|---|---|---|---|
| `look.strokes.orient` | `"flow"` | `{"surface": "u"}` | The design leaves the form open ("a surface direction or a flow field"). The documented form is #462's: `{"surface": "u" \| "v"} \| {"flow": "<vector_field@1 ID>"}` (`../462/README.md`, Document fields), which the 3D reader takes and art@1's looks use. A flow field needs a vector field item the base can't read and the subject has none, so the surface direction is the form left. `u`, the face's first tangent, is the reader's own default and the direction art@1's `flow_brush` look names for its flowing strokes. |

Kept as written: the family, the subject ("A wheat field"), both documents, the ground and every other strokes field
(`on: crop`, `density`, `size`, `palette`, `layers`, `dry`, `seed`). `palette: {"all": ["ochre", "moss"]}` is
accepted by both readers and is the form art@1's shipped looks use; both names are palette names and roles of
`../149/fixtures/look.json`.

## The surface under test

`node benchmarks/canvas.mjs drawn-frames`, as `../149/README.md` ("AC10's reports") and `../149-redraft-1830/README.md`
give its report, with one change: the strokes family is this folder's fixture, laid over `../149/fixtures/look.json`
as the others are, and both its `2d` and `3d` entries name
`tests/acceptance/149-redraft-3865/fixtures/families/strokes.json` as `fixture`. Every other family names its first
draft's path. Each report run carries `loadStart` and `loadEnd`.

## What the tests prove

| Test | Proves |
|---|---|
| `AC10 #149.affd8de8 budgets.json has both tasks, with the issue's numbers, the lane's margin against the merge base, and passes the lane's validator` | As in `../149-redraft-1830/`: both tasks, their commands and the issue's numbers, margin 0.5, an initialReason naming #149, and `validateBudgets` against the merge base's file. Runs anywhere. |
| `AC10 #149.affd8de8 each family's fixture, in 2D and 3D at 1080p, plays within the showpiece budget: worst p95 per run, in five runs` | `drawn-frames`' report on any Mac: a release build, five runs, the eleven families in 2D and 3D at 1920 × 1080 with at least 300 drawn frames each, the strokes family from this folder's fixture. Then the worst family's p95 CPU and GPU per run, judged by `scripts/benchmark.mjs`'s `judgeLimit` against 4 ms and 10 ms with the fingerprint and each run's load. |
| `AC10 #149.affd8de8 paper adds under 0.2 ms of GPU a frame at 1080p, in five runs` | As in `../149-redraft-1830/`: `paper-cost`'s report, two sides with different pixel hashes, paper's median GPU less the flat ground's per run, judged against 0.2 ms with each run's load. |

PASS passes; FAIL fails; INCONCLUSIVE or BLOCKED fails `INCONCLUSIVE:` with its reason. The family-budget test fails on a mode that plays
the first draft's strokes fixture (the 3D side is refused, or the entry names the wrong fixture), on a family left
undrawn, and on a budget over its limit. Off macOS the two timing tests fail `INCONCLUSIVE:` before a mode runs.

## Run it

```sh
npm ci
scripts/lease node scripts/throttle.mjs build -- cargo build --locked --release --bin deep-gpu
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/149-redraft-3865 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/149-redraft-3865/tsconfig.json
```

`lane.json` runs the folder alone, its file timed. Importing `../149/helpers.ts` sets Vitest's timeouts to an hour.
Delete `tests/acceptance/149-redraft-3865/node_modules/.vite` after a run.

## The base run

Not run: it needs a release `deep-gpu` build, and this job builds nothing. At the base `drawn-frames` plays the first
draft's strokes fixture, so the family-budget test fails there.
