# Acceptance tests for #228: annotations that hold to their target: braces, boxes, crosses and angle marks

Written first, blind, from issue #228 (its opening paragraph, its Scope, both Fields blocks with their "It can never"
line, its six acceptance criteria and its Proof line), the five design sections it links and those they lean on, its
oracle map with the upstream files it pins, and base commit `58c845f6b`, by a job that never saw an implementation;
no other worktree, branch, pull request or session was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). The upstream tests the oracle
map links are re-expressed in `../228-oracle/` (its README).

**The base run.** Every test fails at the base at an assertion of its own (`BASE-FAILURE.txt`). The base's
`deep-canvas-render` in `<checkout>/target/` was missing when this job started and came back while it ran (this job
started no cargo build of its own), so the suite was first written from the base's source and then probed and run
against the binary; the probes changed one fixture (Readings: "Work" in a frame).

**Disclosure.** While checking that no compile ran in this checkout, one process listing showed a command line of
another worktree working on #228: its folder's name, that it wrote `tests/acceptance/228/twins`, and one twin's name,
equal to one this README had already chosen. Nothing else of it was seen and nothing here was taken from it. The
public text lane (`scripts/public-text.mjs`), run once over these files, reads the open issues from GitHub: its
output named 14 open issues by number with one listed word each, and found none in this change.

## What was read

- The issue as saved (title, state, labels, body; no comments, no `Runs on:` line), the epic #310, #136, and the six
  issues #228 depends on (#239, #489, #373, #398, #220, #221), which are closed and on the base.
- `docs/canvas-primitives.md`: Path `path@1`: around and angle (all of it); Path `path@1` (its fields, `ends`, the
  tessellation cache "by (content key, bucket)"); Item and kind: relations (box points, `at.fit`, "`fit` scales about
  the pivot until the box's width or height is the target's plus 2 × pad"); Registries and closed lists (the row
  "Annotation shapes for `around`", closed: draw path; the two uses of "counterclockwise on screen"); Units and axes
  (u, y down, origin top left; degrees); ID and sub-address; Item and kind; Vector and formula `vector@1` (parts by
  id, the typeset job's ids); Text `text@1`; Honest numbers; The cost model.
- `docs/technical-design.md`: Films and figures on the canvas (Formulas and text); Dogfooding, Tests written first,
  Wrong programs. `docs/parallel-proof.md`: sections 6, 7 ("A suite's own lane file") and 12a. `AGENTS.md`,
  `CONTRIBUTING.md`.
- At the base, for call shapes and conventions only: `crates/deep-marks-render` (`check`, `geometry`, `raster`,
  `path` and `raster/path_answer.rs`: `rebuilt`, `build_ms`, `ends`), `crates/deep-marks-render/src/place.rs` (an
  item's box at t), `crates/deep-canvas-marks/src/relations.rs` and `scene/placed.rs` (a path's `d`),
  `crates/deep-canvas/src/document/check/item_fields.rs` (`at`), `crates/deep-canvas-vector/src/lib.rs` (parts, a
  formula's numbers), `scripts/benchmark.mjs` (`judgeLimit`, `validateBudgets`, the reference Macs),
  `scripts/taste.mjs`, `scripts/lanes-lists.mjs` (lane files), `benchmarks/budgets.json`,
  `packages/contracts/canvas-closures.json`, `docs/evidence/220/proof/ac2-a.svg` (the typeset job's ids for
  a² + b² = c²), and the suites `221/`, `505/`, `373/`, `160/`, `223/`, `226/`, `1826/`, `2777/`, `2014/`, `1428/`
  and `224-oracle/`.

## What the base already does, which these tests don't credit

From the base's source and probes of its binary:

- `check`, `geometry`, `raster` and `path` evaluate a document at `t`, place items by relation, import each
  `vector@1` from the line's `store`, and answer an item's `subpaths`, its `box`, its nine `points` and a vector's
  `parts` (#373, #398, #221). `path` answers `rebuilt` and, with `timing: true`, `build_ms` for each frame (#160).
- No code reads `around` or `angle` on a `path@1`. A `path@1` with one of them and no `d` is refused by `check` with
  a look as `bad_doc` at `items/<id>/params/d`, its `ids` the item alone; `geometry` answers that code and `path`
  answers `ref_unresolved`. Beside a `d` the field is read by nothing and the path draws its `d`.
- A path that only moves keeps its tessellation: `path` reports `rebuilt: true` in its first frame and `false` with
  `build_ms` 0 in every later one, moved or not.
- `at.fit` is refused by `check` as `unknown_field` at `items/<id>/at/fit`.
- The design's table and `packages/contracts/canvas-closures.json` already hold the row "Annotation shapes for
  `around`" (closed: draw path, instead: a `path@1` item drawn around its targets). No test here reads that row.
- `benchmarks/budgets.json` holds no task for annotations.

## Run

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/228 --no-file-parallelism --testTimeout=3600000 <file>
node node_modules/typescript/bin/tsc -p tests/acceptance/228/tsconfig.json
```

Each file builds `deep-canvas-render` once, in `beforeAll` (`cargo build --locked --bin deep-canvas-render`, debug,
`CARGO_TARGET_DIR` honored), copies it into a temporary folder that also holds the file's store and pictures, and
deletes the folder after. A test whose build failed fails. `ac5-budgets.test.ts` also builds the release binary
(`cargo build --locked --release --bin deep-canvas-render`), but only on a machine where the lane can judge a timing.
The folder runs alone and `ac5-budgets.test.ts` is a timed file (`lane.json`). Node built-ins and the test runner
only; `ac5-budgets.test.ts` imports `scripts/benchmark.mjs` as the lane's own. Nothing needs a GPU. `ac6-taste.test.ts`
writes `target/acceptance/228/` and keeps it. A run with `--root` leaves the runner's cache in
`tests/acceptance/228/node_modules/.vite`; delete it. At the base each file ends in 2 to 4 s once the binary is built.

## The surface under test

The issue names fields and no command, so these tests drive what the base already answers and add **no subcommand,
no call field and no reply field**. What the implementer must provide, exactly as the tests spell and read it; each
name is the issue's or the base's unless marked *(chosen)*, which is this job's choice and the least the criterion
needs.

### Documents

#221's envelope: `{format: 1, id, profile: "figure", title, description, size, transport: {span: "2s"}, layers: {main:
{writer: "agent-a", title, order}}, items, channels?}`; items `{id, kind, layer: "main", name, order, params, at?}`;
`rect@1 {box, paint}`, `path@1 {d, paint}`, `text@1 {text, font: "body", size, paint}`, `vector@1 {src, size, colors,
alt}`; channels `{target: "items/<id>/at/pos/<0|1>" | "items/<id>/at/scale/0", type: "f32", keys: {k0: {t: "0s",
value, interp: "linear"}, …}}`. The issue's fields, as the tests write them:

| Field | Where | Example |
|---|---|---|
| `around` | `params.around` of a `path@1`, in place of `d` | `{"target": "formula#t-a_5e2", "shape": "brace", "side": "down", "gap": 6, "label": "leg"}` |
| `around.target` | one `ID` or `ID#part`, or a list of up to 16 | `["a", "b"]` |
| `around.shape` | one of `brace`, `box`, `underline`, `cross`, `bracket` | `"box"` |
| `around.side` | `down`, `up`, `left`, `right` (degrees are not written here) | `"left"` |
| `around.gap`, `radius`, `sharpness`, `label_gap` | numbers, in u | `{"shape": "box", "gap": 8, "radius": 6}` |
| `around.label` | the ID of a `text@1` item of the document with no `at` | `"leg"` |
| `angle` | `params.angle` of a `path@1`, in place of `d` | `{"a": "line-a", "b": "line-b", "other": true}` |
| `angle.mark`, `radius` | `arc` or `elbow`; u | `{"a": "line-a", "b": "line-b", "mark": "elbow", "radius": 30}` |
| `ends` beside `angle` | `params.ends`, as on any path | `{"angle": {…}, "ends": {"end": "arrow"}}` |
| `at.fit` | `at.fit` of the item | `{"to": "formula#t-a_5e2", "dim": "width", "pad": 8}`, `{"to": "frame", "dim": "width"}`, `"mode": "stretch"` |

### `deep-canvas-render check {doc, look, store}`

As at the base: `{ok, issues: [{code, severity, ids, path, …}]}`. Every fixture that should draw passes it with no
error. The three refusals, read by `ids` and `path` and never by code or text *(chosen: no code is named)*:

| Refused | What the test reads | Example |
|---|---|---|
| an `angle` between paths that don't cross | `ok: false`, and one error whose `ids` hold both path IDs (the mark's may be there too) | `{"severity": "error", "ids": ["line-a", "line-b"], …}` |
| an `around` over more than 16 targets | `ok: false`, and one error whose `ids` hold the annotation and whose `path` is `items/<id>/params/around` or under it | `{"severity": "error", "ids": ["mark"], "path": "items/mark/params/around/target", …}` |
| an `around.shape` outside the list | the same | `{"severity": "error", "ids": ["mark"], "path": "items/mark/params/around/shape", …}` |

### `deep-canvas-render geometry {doc, item, store, t}`

As at the base (`t` in flicks): `{ok: true, subpaths: [{closed, verbs, points}], box, points, parts}`.

- For a `path@1` with `around` or `angle`, `subpaths` is the annotation's drawn outline at `t` in document u: the
  brace, the box, the cross, the arc or the elbow, geometry only. An arc is one open sub-path; an elbow's vertices
  are its two ends and its corner, joined by lines.
- For the brace's label (a `text@1`), `box` is where the brace put it at `t`.
- For an item with `at.fit`, `subpaths` and `box` are the fitted item's.

### `deep-canvas-render path {doc, item, store, times, timing: true}`

As at the base (#160): `{ok: true, frames: [{t, subpaths, rebuilt, build_ms, ends?}]}`, one frame per time, in one
process. For an annotation, the counters behind criterion 5:

- `rebuilt`: `true` in a frame that built the annotation's outline from its targets' bounds, `false` in one that
  reused it. *(chosen)* At the base the field says only whether the tessellation's digest is new to the process, so
  a build that gives the outline it gave before reads `false`; for an annotation it counts the build itself, so a
  brace built again in a still frame reads `true` there. That is what lets the issue's planted brace fail.
- `build_ms`: the time that build took, in ms, measured by the binary; `0` in a frame that reused it.
- `ends.end.tip`: with `ends: {end: "arrow"}` beside an `angle`, the head's tip, as on any path.

### `deep-canvas-render raster {out, doc, look, store, t}`

As at the base; only `ac6-taste.test.ts` calls it.

### Outside the binary *(chosen)*

- `benchmarks/budgets.json`: a task `{"id": "canvas-annotations", "command": [the implementer's], "margin": 0.5,
  "limits": {}, "targets": {"sixteen_over_one": 20, "still_rebuilds": 0}, "initialReason": "… #228 …", "criteria":
  ["#228.b54d92c7"]}`, which `validateBudgets` accepts against the merge base's file.
- `tests/acceptance/228/TASTE.json`, after the pictures are judged (The taste call).
- `tests/acceptance/228/twins/<name>/lines.json` and `twins.json`, after the work (Criteria to tests).

## Fixtures

`fixtures/pythagoras.svg`, written by this job: a² + b² = c² in a 240 × 60 viewBox, one `<path>` per term with the
ids the typeset job writes for `a^2 + b^2 = c^2` (`t-a_5e2`, `t-_2b`, `t-b_5e2`, `t-_3d`, `t-c_5e2`), each a few
filled rectangles standing in for glyphs; `t-a_5e2` covers x 10 to 46 and y 8 to 50. `fixtures/wrong-step.svg`:
a + b = c the same way, for the taste picture. Every document is built in `helpers.ts` and the test files:

| Fixture | What it holds |
|---|---|
| The braced term (`ac1`) | `formula`, the SVG at 480 × 120 (twice its viewBox) with no `at`, its `at.pos` x keyed 200 → 300 over 1 s (100 u right), so `formula#t-a_5e2` is the box [220 + dx, 16, 72, 84]; `leg`, a `text@1` "leg a"; `brace`, `around {target: formula#t-a_5e2, shape: brace, side: down, gap: 6, label: leg}`. At 0.5 s the part is 50 u right |
| The two items (`ac2`) | `a` = rect [100, 100, 80, 40], `b` = rect [220, 160, 60, 90], union [100, 100, 180, 150]; `mark`, `around {target: [a, b], shape: box, gap: 8, radius: 6}` |
| 16 and 17 items (`ac2`) | rects 50 × 40 in rows of six; `mark`, `around {target: [r0 … ], shape: box}`, every other field left out |
| The crossing paths (`ac3`) | `line-a` from (250, 300) to (550, 300); `line-b` through (400, 300), 150 u each way, its end 60° counterclockwise on screen from a's (to (475, 300 − 75√3)), or straight up (to (400, 150)) for the elbow with `radius: 30`; `mark`, `angle {a: line-a, b: line-b}` |
| The pair that doesn't cross (`ac3`) | `line-a` as above and `line-b` from (250, 360) to (550, 360), parallel to it |
| The near end (`ac3`) | `line-a` ending at (418, 300), 18 u past the crossing |
| The fitted brace (`ac4`) | `formula` at the origin, so the term is [20, 16, 72, 84]; `brace`, a `path@1` drawn with `d` (a brace 200 u wide and 40 u high, from (0, 20)) with `at.fit` |
| Still and moving (`ac5-rebuilds`) | `a` and `b` as above, `b` keyed 100 u right over 1 s and then still, so the union widens; `line-a` from (250, 400) to (480, 400) and `line-b` across it at 60°, keyed 20 u right over the same second, so the crossing slides from 30 u to 10 u short of a's end and the auto radius shrinks; `dot`, keyed for the whole 2 s; `brace` and `frame-box` around [a, b], `mark` between the lines; nine frames, a quarter second apart |
| 1 and 16 targets (`ac5-budgets`) | n rects in rows of four, the last scaled in x from 1 to 2 over 2 s about its `sw`, and a box around all n; 70 frames at 60 a second |
| The Pythagoras still (`ac6`) | a 3-4-5 triangle of three lines (`leg-a`, `leg-b`, `hyp`), a brace under `leg-a` and one left of `leg-b` with labels "a" and "b", an elbow of radius 18 in the right angle, the formula in a box (gap 8, radius 6), a + b = c under a cross; the triangle's three lines keyed 80 u right and 60 u up over 1 s |

Every expected value is computed from these numbers: a part's box from the SVG's numbers and the formula's size and
key; a union of boxes; a box grown by its gap; a corner cut of radius × (√2 − 1); where two lines cross and how far
apart they turn; radius × √2; a width plus twice the pad. The targets' own boxes are also read from the binary and
must equal the fixture's within 0.01 u, so a wrong fixture fails as a fixture.

## Criteria to tests

A criterion's ID is the first 8 hex digits of the SHA-256 of its text (`scripts/proof-change.mjs`). Each test's
title starts with `AC<n> #228.<id>`; a test of a Scope or Fields line is titled by that line. Each test that has a
judge of its own first shows it failing planted numbers, then asks the binary; a document that draws nothing fails it.

| ID | Criterion (short) | Tests: what each asserts, and what fails it |
|---|---|---|
| AC1 `#228.f140ecf5` | A brace under `#t-a_5e2` with gap 6 spans the part's width, its tip on the centre x, its label's top 4 u below the tip; the same at 0.5 s of the formula's move | `ac1-brace.test.ts` (2). At rest: the outline's x extent is the part's within 0.5 u at each end and in width, it starts 6 u below the part's box, its lowest point is on the part's centre x, the label's box top is 4 u below that point and the label spans the tip's x. At 0.5 s: the same against the part 50 u right, and the label sits across the tip as at rest. Fails the base; a brace fitted once; a brace on the box; a tip off centre; a label placed by hand |
| AC2 `#228.e51a1bfb` | A box around two items with gap 8 and radius 6 encloses both with an 8 u margin | `ac2-box.test.ts` (1). Each side of the outline is 8 u outside the union's side within 0.5 u, every corner of both items lies inside the outline, and each corner of the outline passes 6 × (√2 − 1) u from the corner point. Fails the base; a box around one target; another margin; sharp corners |
| AC3 `#228.9e5d0fbf` | A 60° arc within 0.1°, 300° with `other`; the elbow's corner radius × √2 from the crossing; paths that don't cross refused naming both | `ac3-angle.test.ts` (3). (1) The arc's points are one distance from the crossing, its ends on a and on b within 0.1°, and it turns 60° counterclockwise on screen from a to b; with `other: true` it turns 300° the other way round. (2) The elbow's farthest vertex is 30√2 u from the crossing within 0.5 u, and its vertices are its end on a, its corner between the lines and its end on b. (3) The parallel pair is refused with an error whose `ids` hold both paths, and the crossing pair passes. Fails the base; an arc on the wrong side; `other` ignored; a rounded or short elbow; a refusal that names the mark alone; a check that refuses every angle |
| AC4 `#228.132bc7df` | A brace with `fit {to: term, dim: width, pad: 8}` is the term's width + 16 u | `ac4-fit.test.ts` (1). The fitted brace's drawn width and its box's width are 72 + 16 = 88 u within 0.5. Fails the base; a fit that forgets the pad; a box that isn't where it draws |
| AC5 `#228.b54d92c7` | Rebuilt only in frames where a target moves; 16 targets at most 20 times one; the planted brace fails, naming the item | `ac5-rebuilds.test.ts` (1), on any machine: in frames 0 to 4, where a target moved, the brace, the box and the angle mark each report `rebuilt: true` and draw another outline than the frame before; in frames 5 to 8, where only the dot moved, each reports `rebuilt: false` and `build_ms` 0 and draws the same outline. Each failure starts with the item's ID. `ac5-budgets.test.ts` (1): one reading on the debug build (every timed frame rebuilt, with a time above 0); the task `canvas-annotations` in `budgets.json`, valid against the merge base; then, only on a reference Mac at rest, five release runs of median(16 targets) ÷ median(1 target) over frames 10 to 69, judged by `judgeLimit` against 20. Fails the base; a brace that rebuilds every frame; an annotation fitted once; no task |
| AC6 `#228.9ee1282e` | Screenshots before and after the triangle moves and a recording; one taste call, else INCONCLUSIVE | `ac6-taste.test.ts` (1): The taste call, below |

Tests of Scope and Fields lines no criterion reaches, each holding a value the design gives:

| Line | Test |
|---|---|
| `side = down`, `gap = 6`, `sharpness = 2`, `label_gap = 4` | `ac1`: the brace that leaves them out passes the judge at those values and draws the outline of the one that spells them |
| It can never: Read a target's earlier frame | `ac1`: in one `path` play at 0, 0.25, 0.5, 0.75 and 1 s, each frame's brace spans the part where that frame has it |
| around up to 16 targets, their union; It can never: span more than 16 | `ac2`: a box around 16 items encloses them at the default gap 6 with sharp corners (`radius = 0`); around 17 it is refused |
| a brace, box, underline, cross or bracket; a closed list | `ac2`: each of the five shapes passes the check and draws an outline; `shape: "cloud"` is refused |
| a cross runs corner to corner | `ac2`: with gap 0 the cross is on both diagonals of its target's box and on none of its sides |
| an auto radius of 24 u, or two thirds of the distance to the nearer line end | `ac3`: 24 u between long lines; 12 u where a's end is 18 u from the crossing |
| Paint, ops, ends and build apply as on any path | `ac3`: with `ends: {end: "arrow"}` the arc is unchanged and the head's tip is where the arc meets b |
| `at.fit` `dim: height` | `ac4`: the height is the term's 84 + 16 u |
| `at.fit` `mode: scale \| stretch = scale` | `ac4`: scaled, width 88 u and height 40 × 88 ÷ 200 u; stretched, width 88 u and height still 40 u |
| `at.fit` `to: frame` | `ac4`: the width is the frame's 960 u |

### Wrong programs

The merge base fails every test (`BASE-FAILURE.txt`). After the work, the implementer
plants one twin per criterion under `twins/<name>/lines.json` and lists them in `twins.json`; each is the work with
one fault, reached by no environment variable and no name the shipped program takes:

| Criterion | Twin, in a sentence to plant from | The test that fails, and what its message names |
|---|---|---|
| AC1 `#228.f140ecf5` | `brace-fitted-once`: an `around` builds from its targets' bounds at t = 0 and keeps that outline at every later t | `ac1` "when the formula moves …": `at 0.5 s: the brace spans x 220 to 292 (72 u), its target's box x 270 to 342` |
| AC2 `#228.e51a1bfb` | `box-leaves-out-last-target`: the union leaves out the last target of the list | `ac2` "a box around two items …": `the box's east side is at 188, 8 u outside its targets' east side is 288`, and target 1's corner outside the box |
| AC3 `#228.9e5d0fbf` | `arc-takes-other-side`: the arc turns clockwise from a to b, and counterclockwise with `other` | `ac3` "… draws a 60° arc …": `the arc turns 300° clockwise on screen from a to b, want 60° counterclockwise` |
| AC4 `#228.132bc7df` | `fit-forgets-pad`: `at.fit` scales to the target's width or height and adds no pad | `ac4` "a brace with fit …": `its drawn width is 72 u, want 88 u` |
| AC5 `#228.b54d92c7` | `brace-rebuilds-every-frame` (the issue's): a brace builds in every frame, moved target or not | `ac5-rebuilds`: `brace: frame 5, where no target moved, rebuilt (rebuilt true, build_ms …): a still frame gained work` |

## BLOCKED and INCONCLUSIVE legs

- **AC5's timing** reads `INCONCLUSIVE:` with its one debug reading and the load wherever `judgeLimit` doesn't pass
  a reference Mac at rest (one of the four reference models, on mains power, Low Power Mode off, thermal state
  nominal, the one-minute load at most the core count), and when the five runs are neither all within 20 nor all
  over it by the margin. It never passes by skipping. The release build it then needs was not built for this job.
- **AC6** reads `INCONCLUSIVE:` until `TASTE.json` records a call on exactly this run's pictures.

## The taste call

`ac6-taste.test.ts` draws the Pythagoras still with `raster` at 960 × 540 and writes `target/acceptance/228/`:
`pythagoras-before.png` (t = 0) and `pythagoras-after.png` (t = 1 s), each the PNG `raster` wrote, byte for byte, and
`triangle-moving.apng`, the 21 frames from 0 to 1 s as an animated PNG of those frames' own bytes; it prints each
SHA-256. Before that it checks that the five annotations each draw an outline in both frames, that the two braces
and the elbow moved with the triangle, that each frame is the document's size and carries ink, and that no other
file of the suite calls `raster` or reads the call. It then reads `tests/acceptance/228/TASTE.json`, the form
`scripts/taste.mjs` reads: `{"issue": 228, "criterion": "#228.9ee1282e", "verdict": "looks_right" | "looks_wrong",
"who", "when": ISO 8601, "maker": {"person": …} | {"agent": {"model", "session"}}, "screenshots": {name → sha256 for
the three files}, "note"?}`. No file, or a call on other SHA-256s, is INCONCLUSIVE; `looks_wrong` fails; `looks_right`
on exactly these passes. Attaching the pictures to the PR and showing them in the session is the implementer's.

## Readings where the issue and the design leave a choice

- **In place of `verbs` and `pts`.** At the base a document writes a path's geometry as `d`; the annotation is a
  `path@1` whose params hold `around` or `angle` and no `d`, as #505's `fn` is.
- **`side` with y down.** `down` is +y, the side below the target on screen; `up` is −y, `left` −x, `right` +x.
- **"Spans that part's box width."** The drawn outline's extent across the side (x for a brace under) starts and
  ends where the part's box does, each within 0.5 u, and is as wide within 0.5 u. The outline is `geometry`'s
  `subpaths`, measured on its curves, so a stroke's width doesn't count.
- **"With gap 6."** The brace's point nearest the target is `gap` beyond the box's side on `side`.
- **A brace's tip** is its farthest point along `side` (the lowest, for a brace under), as the upstream test of the
  oracle map words it. Where the outline is flat there, the middle of the flat.
- **"Its label's top 4 u below the tip."** The label's `box` (#221's, a text's evaluated bounds) has its side facing
  the brace `label_gap` beyond the tip, and spans the tip across, so it is beyond the tip and not beside it; nothing
  says it is centred, and none is asserted. "The same relation" at 0.5 s also holds the label's place across the tip
  to what it is at rest.
- **"Encloses both boxes with an 8 u margin."** Each side of the drawn box is 8 u outside the union's, and both
  items lie inside the outline. **"Radius 6"**: the outline passes radius × (√2 − 1) from each corner point, as a
  quarter circle does.
- **Counterclockwise** is as seen on screen, from +x toward −y, as the design's other two uses say ("counterclockwise
  on screen"). The base's `circle@1` `arc {from: 0, to: 60}` runs toward +y, clockwise on screen, and its design
  never says counterclockwise, so it settles nothing here. **a and b** are the rays from the crossing toward each
  path's last point (the default `quadrant`).
- **Where an arc's angle is read.** On the outline: the turn about the crossing from the outline's end on a to its
  end on b, summed along the outline, positive counterclockwise on screen. "A 60° arc" is +60° within 0.1°, with both
  ends on their rays within 0.1°; "300° with `other`" is the rest of the turn, 300° the other way round between the
  same two ends. The radius is whatever the mark draws, one distance within 0.5 u; a separate test holds the auto value.
- **"Its corner"** is the elbow's vertex farthest from the crossing; at 90° it is where the two segments meet.
- **"Paths that cross"** in the criteria cross inside both segments; **"paths that don't cross"** are parallel, so
  no reading finds a crossing. Whether two paths that only meet at an end cross is asked by nothing but the taste
  picture, whose legs share the right angle's corner as the Proof line's triangle does.
- **"Refused naming both."** `check` answers `ok: false` with an error whose `ids` hold both paths' IDs. No code is
  held.
- **"A brace with fit"** is a `path@1` drawn with `d`, fitted by `at.fit`, "a brace as wide as its term" (Item and
  kind: relations); `around` is not involved. **"0.5 px"** is 0.5 u: every document is read at zoom 1. The width is
  held on the drawn outline and on `box`, since the design says the box and a reader sees the outline.
- **`mode`.** `scale` changes both dimensions by one factor; `stretch` changes only the dimension named by `dim`.
- **"Work" in a frame** is what `path` already counts for any path: `rebuilt` and `build_ms` (#160). **A frame where
  a target moves** is one where a target's evaluated bounds differ from the frame before in the same play; frame 0
  is the first build. At the base a path that only moves reuses its tessellation and reports `rebuilt: false`, so
  every move here changes the annotation's shape: the union widens under the brace and the box, and the crossing
  nears a line's end, which shrinks the arc's auto radius. A target that moves and leaves the shape as it was is
  not asserted either way.
- **"A rebuild over 16 targets … at most 20 times one over a single target"** is the ratio of the medians of
  `build_ms` over frames 10 to 69 of two plays in which one target grows every frame, five runs after a warm-up.
  "Compared with the merge base" is the perf lane's and the budget window's, through the task.

## Not asserted, since no criterion says so and the design gives no value

`underline`'s and `bracket`'s shapes beyond drawing something; `side` up, left and right (the oracle folder holds
them on the upstream's cases) and by degrees (the design gives no zero and no sense); what `sharpness` does to the
curls beyond its default; `quadrant` other than its default; `dot`; `fit`'s `dim: both`; a label on a shape other
than a brace, its text and its place across the tip; more than two targets under a brace; `ops` and `build` on an
annotation, and paint beyond a stroke role; the annotation's `box` and box points; the registry row's text; the
pixels of anything (criterion 6: no criterion reads a picture); the annotation's cost in ns; `relation_cycle` through
an annotation.

## What the implementer adds outside this folder

- The feature, in the crates.
- The task `canvas-annotations` in `benchmarks/budgets.json`, as above, with whatever its command needs.
- After the work: `tests/acceptance/228/twins/<name>/lines.json` and `tests/acceptance/228/twins.json`, and after the
  taste call `tests/acceptance/228/TASTE.json`. Nothing in `scripts/lanes-lists.mjs`: `lane.json` says how the
  folder runs.
