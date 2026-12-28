# Acceptance tests for #1260: plans from drawings, a plan sheet calibrated from a printed dimension and a check that lays the built walls back over the drawing's ink

Written first, from issue #1260 (its opening paragraph, Scope, Fields, "It can never", seven acceptance criteria, Proof
line and Not in scope), the design sections it links and base commit `725132a902` ("Merge pull request #5867 …", main),
by a job that never saw an implementation, a plan or anyone's notes for this issue. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1260, live (`gh issue view 1260 --repo windoliver/deepbuild`), `AGENTS.md` and `GLOSSARY.md`.
- `node scripts/design-section.mjs --issue 1260`: Building module, Asset job: imports, Check input: asset kinds,
  Geometry audit: scenes, Units and axes.
- At the base, only to find the surfaces: `crates/deep-canvas-scene3d/src/building.rs` and `spec/building.rs` (the
  kinds' params: a wall's `a`, `b`, `thickness`, `height`, `cut_height`; an opening's `wall`, `type`, `at_along`,
  `width`, `height`, `sill`; a level's `elevation` and `height`; the module's `house` fixture);
  `crates/deep-canvas-loop/src/lib.rs`, `exposure.rs` and `framing.rs` (a check kind registered with `check_report`, its
  input's numbers "which a brief may only tighten"); `crates/deep-show/src/main.rs` (the scenario's `planted`, which
  answers `bad_input` for a name no list holds); `crates/deep-show/src/verdict.rs` (`judge`: a kind no module
  registers is BLOCKED `module_missing`; a report check's input gains `assets` by hash and the scenario's `planted`;
  its `results`, `refused` → INVALID with the refusals in `blocked`; an issue's `ids`, `path`, `check`);
  `crates/deep-canvas/src/certainty.rs` and `crates/deep-show/src/verdict/certainty.rs` (#1216's marks
  `certainty: {kind, cite, accuracy}` on items and assemblies); `scripts/proof-change.mjs` (`criterionId`),
  `scripts/twins-lint.mjs`, `scripts/lanes.mjs` (`lane.json`), `scripts/alone-lint.mjs`.
- For conventions and reused tools only: `tests/acceptance/1216/`, `420/`, `1219/` and `169/`. This suite imports
  `1219/helpers.ts` (the build, `run`, the scenario, `deep_show`, `verdict`, `presented`) read-only.

Code was read only to learn the surfaces. Every expected value comes from the issue.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1260 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1260/tsconfig.json
rm -rf tests/acceptance/1260/node_modules/.vite
```

Each file builds `deep-show` once (`cargo build --locked --bin deep-show --no-default-features --features full`,
#1219's `useBins`, honouring `CARGO_TARGET_DIR`) and drives it through `deep-show run` (#393: one scenario line in, one
answer line out): the working agent's `deep_show` of each fixture, then `verdict` on a claim whose one requirement is
`plan.overlay`. Everything is CPU work on the sheet's pixels and the evaluated geometry, so it runs on any machine.
`lane.json` runs the folder alone, since every file starts cargo on this checkout's target. `sheets.ts` imports nothing
of vitest, so the fixtures can be drawn with plain node (`node -e "import('./tests/acceptance/1260/sheets.ts')…"`).

## Criteria, files and tests

| AC | ID | File | Tests |
| --- | --- | --- | --- |
| AC1 | `#1260.1bd74754` | `ac1-calibrated-sheet.test.ts` | `… the scale reads within 0.1% of 1:100 and the plan built from the known numbers passes both passes with a share of at least 0.95 and a fit within 0.01 m`; `… a read calibrated 5% off fails, naming the wall farthest from ink, east` |
| AC2 | `#1260.92cbcb76` | `ac2-moved-walls.test.ts` | `… one 4 m wall moved 0.30 m fails, naming partition and its distance of 0.30 m`; `… every wall moved 0.12 m together passes with the fit reading 0.12 m within 0.01 m` |
| AC3 | `#1260.77684787` | `ac3-hatch-control.test.ts` | `… a build on the hatch that follows no wall line has a share within 0.2 of its best control and fails, naming the control` |
| AC4 | `#1260.e4f78935` | `ac4-door-section.test.ts` | `… under the planted builder the plan pass passes and the section pass fails, naming each door` |
| AC5 | `#1260.ddec0905` | `ac5-inferred-values.test.ts` | `… the level's height carries inferred and is listed with the result`; `… a planted read that marks the ceiling height documented is refused, naming items/ground/params/height` |
| AC6 | `#1260.0a03e8ff` | `ac6-brief-thresholds.test.ts` | `… a brief that sets share_min 0.5 is refused, naming share_min; one that sets 0.8 is used` |
| AC7 | `#1260.eec801e4` | `ac7-taste.test.ts` | `… the check run writes the plan pass, the section pass, the moved-wall failure and the section cut from its overlay output, and the recorded call on exactly these says they look right; without it the run is INCONCLUSIVE` |

Every test name starts with its criterion's ID (`#1260.` and the first 8 hex digits of the SHA-256 of the criterion's
text, as `scripts/proof-change.mjs` computes it).

## The surfaces (chosen)

Each is this job's choice where the issue leaves the interface open; an implementation that needs another disputes it
by blind redraft.

- **The sheet (chosen).** `plan.sheet` is an item kind of the building module, `plan.sheet@1`, in a `scene` document
  that requires `{scene3d: "^1", building: "^1"}`: `{"kind": "plan.sheet@1", "params": {"image": <the PNG's SHA-256>,
  "license": {…}, "calibrate": {"a": [px, px], "b": [px, px], "length": 5} | {"bar": [[px, px], [px, px]], "length": 5},
  "origin": [px, px], "level": "ground"}}`, `ink_below` left at its default 0.5. The document's `assets` holds the same
  SHA-256 with its license, and the PNG's bytes are in the evidence store before the show. Pixel coordinates are in
  the image, x right and y down, pixel (i, j) covering [i, i + 1) × [j, j + 1).
- **Plan axes (chosen).** `origin` is the pixel of plan point [0, 0]. A plan point [x, z] (a wall's `a` and `b`, the
  document's world x and z, as the building module reads them) lies at pixel `origin + [x, z] ÷ m_per_px`: +x to the
  right of the sheet, +z down it (the plan seen from above, −z up the sheet).
- **The check (chosen).** A claim's requirement `{"kind": "plan.overlay", "sheet": "sheet", "items": [ID], …}`; a
  brief's thresholds are fields of the same object (`"share_min": 0.8`). `items` names the walls and the doors; a door
  is checked by its jambs. `verdict` on the claim answers its row (`requirements[]`, by the requirement's ID).
- **The row (chosen).** `result` is `PASS` or `FAIL` (or `INVALID` for a refusal); its `results` holds one entry per
  pass, the Fields' result with these fields read: `{pass: "plan" | "section", holds: bool, share, offset: [m, m],
  control_share, control, worst: [{item, at, distance}], m_per_px, share_min, inferred: [{item, path, value}], overlay,
  cut}`. `holds` is whether that pass passes; `m_per_px` is the sheet's scale as calibrated, metres per pixel;
  `share_min` the threshold the pass judged by; `control` names the best of the eight controls by the plan axes its
  shift of `control_shift` runs along and their signs, one of `+x`, `+x+z`, `+z`, `-x+z`, `-x`, `-x-z`, `-z`, `+x-z`;
  `inferred` lists each value the drawing doesn't give, `path` relative to its item. "The fit" is the length of `offset`. "The wall farthest from ink" is the `worst` entry with the largest
  `distance`.
- **Fails, naming (chosen).** The row is `FAIL` and an issue of severity `error` on it holds the name in a field other
  than the prose `what` and `fix`: an item by its ID (exactly, or as `<id>#…` or `<id>/…`, as #1216's suite reads one),
  a control by its name.
- **Refused, naming (chosen).** The row is `FAIL` or `INVALID`, and an error issue in `issues` or an entry in `blocked`
  holds the name the same way: a value by its document path `items/<id>/params/<field>`, a brief's field by its name
  `share_min` (or a path ending `/share_min`).
- **The pictures (chosen).** Each result's `overlay` is the SHA-256 of a PNG in the evidence store: the sheet with that
  pass's samples drawn over its ink. The section result's `cut` is the SHA-256 of a PNG of the section cut through the
  evaluated geometry at `section_height`. AC7 writes `plan-pass.png` and `section-pass.png` (the right build),
  `moved-wall.png` (the plan pass of AC2's moved partition) and `section-cut.png` (the right build) to
  `docs/evidence/1260/`, which git ignores; `scripts/evidence-media.mjs` puts them on `refs/evidence/1260`.
- **Planted wrong programs (chosen names, the scenario's `planted`, which the verdict puts in the check's input):**
  - `plan_read_scale_5pct_off`: the sheet's calibration reads its scale 5% large, metres per pixel 1.05 × `length` ÷
    the printed dimension's span in pixels, the origin kept; both passes read the sheet through it.
  - `door_built_0_40_along`: the opening builder cuts each `type: door` opening's hole in its wall's evaluated geometry
    with its centre 0.40 m farther along the wall, from `a` toward `b`, than `at_along`; the opening's params and the
    plan pass's declared lines are unchanged.
  - `plan_read_marks_inferred_documented`: the check's read of the values its items and the sheet's level carry marks
    each value the drawing doesn't give `documented` instead of `inferred`; nothing else changes, so the check's own
    rule (It can never: mark a value documented that the sheet doesn't show) has to refuse it.

  At the base each is an unknown name, so the scenario is refused `bad_input`.

## The fixtures

All drawn in `sheets.ts` at test time, black ink (0) on white (255), 8-bit grey PNG, every line 2 px wide and centred
on its true position. Each PNG carries a `pHYs` chunk that states 72 dpi, so a sheet read by its dpi reads the wrong
scale; the drawing is at 300 dpi.

- **The plan sheet** (`planSheet()`): 1500 × 1000 px, 1:100 at 300 dpi (118.11 px a metre), origin [200, 300]. The
  known two-room plan, wall centre lines in metres: `north` [0, 0] → [9, 0], `east` [9, 0] → [9, 4], `south` [9, 4] →
  [0, 4], `west` [0, 4] → [0, 0], `partition` [5, 0] → [5, 4] (the 4 m wall AC2 moves), each 0.2 m thick and 2.7 m high.
  `front-door` in `west`, `at_along` 2, 0.9 m wide; `inner-door` in `partition`, `at_along` 2, 0.8 m wide; both 2.1 m
  high, sill 0. Ink: the outline of the walls' union (each wall's rectangle reaching half its thickness past its ends,
  less its doors' gaps), so a face is a line, a junction merges and a door's jambs close its gap; each door's leaf and
  swing arc; and the printed dimension: a line from plan [0, −1] to [5, −1] with 45° ticks and extension lines at both
  ends, and "5.000" printed in stroked digits above it. The sheet's `calibrate` is `{a, b, length: 5}`, `a` and `b` the
  ticks' centres in pixels to 0.001 px.
- **The landscape sheet** (`landscapeSheet()`): 1800 × 1400 px, 1:100 at 300 dpi, origin [180, 250]. A paved area from
  plan [0, 0] to [12, 8], outlined and hatched with 45° lines 0.10 m apart (each point within 0.05 m of a line, within
  `tolerance` and nowhere a wall line), and a 5 m scale bar from [0, −1.3] to [5, −1.3], 0.2 m high in alternate
  metres; its `calibrate` is `{bar: [the bar's ends], length: 5}`. No wall is drawn on it.
- **The documents** (`planDoc()`): the level `ground` (`arch.level@1`, elevation 0, height 2.7, marked
  `certainty: {kind: "inferred"}`), the sheet item `sheet`, the five walls and the two doors (each its wall's child and
  naming it). AC2 moves `partition` by [0.30, 0], or every wall by [0.12, 0], its door going with it. AC3's build is the
  same five walls, no doors, moved by [1.5, 1.5] onto the landscape sheet's hatch, every wall and every control shifted
  by 0.5 m (and fitted by 0.16 m) still on the hatch.

## Assumptions the issue leaves open

- The ceiling height is the level's `height`, 2.7 m, which the sheet names as its `level`; the walls' own heights are
  the same number.
- The issue's "a read calibrated 5% off" and "a read that marks an inferred value documented" are planted programs in
  the check's read of the sheet and of the values, not documents: no machine reads the walls off the sheet (Not in
  scope), and the brief for this job asks for planted twins.
- "Naming the wall farthest from ink": under the 5% scale about the sheet's origin at plan [0, 0], `east` (9 m out) is
  displaced 0.43 m, more than any other item even after a fit of up to 0.16 m.
- "Its distance" for the moved partition is 0.30 m within 0.03 m: a face moved 0.30 m off a 2 px line reads 0.29 m to
  the line's nearest ink pixel.
- "The fit reading 0.12 m" is the length of `offset`, whatever its sign convention.
- "Used" for a brief's `share_min: 0.8`: the row is PASS and each result reports `share_min: 0.8`.
- "Listed with the result": at least one result's `inferred` holds the level's height.
- "Refused": FAIL or INVALID, either holding the name; the issue doesn't say which.

## Twins

- AC1: `plan_read_scale_5pct_off` (the Proof line's read calibrated 5% off): the check fails, naming `east`.
- AC4: `door_built_0_40_along` (the Proof line's builder that moves a door): the plan pass holds, the section pass fails,
  naming both doors.
- AC5: `plan_read_marks_inferred_documented` (the Proof line's read that marks an inferred value documented): the row
  is refused, naming `items/ground/params/height`.
- AC2's moved partition, AC3's build on the hatch and AC6's loose brief are wrong builds and briefs, the criteria's own
  cases; the base, which has no `plan.sheet@1` and no `plan.overlay`, fails every test.

No `twins.json`: the twins are planted names the implementation adds to deep-show's planted list, not twin folders.

## The taste call

`ac7-taste.test.ts` judges no picture. It writes the four pictures the check's own `overlay` and `cut` outputs name to
`docs/evidence/1260/` and reads `tests/acceptance/1260/TASTE.json`: `{issue: 1260, criterion: "#1260.eec801e4",
verdict: "looks_right" | "looks_wrong", who, when, screenshots: {<file>: <sha256>}, note, maker}`. No record, or a record
on other pictures, is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly this run's pictures passes.

## At the base

`BASE-FAILURE.txt` is each file's run at the base on this Mac: 10 tests in 7 files, all failing, each for a missing
surface. The building module has no `plan.sheet@1`, so every show skips the sheet item with the notice `unknown_kind`
and the test stops at "is presented" (or, for a wrong build, "no item skipped as a kind the build doesn't know"), and
the planted runs are refused `bad_input` as unknown planted names. Probes of the base's binary (listed there) show the
fixtures are otherwise valid: without the sheet item every document is presented with no notice and no issue, the
building module's kind rules hold on both doors, and the `plan.overlay` row is BLOCKED `module_missing`, since nothing
registers the kind.
