# Acceptance tests for #1370: classed maps: breaks you name, a no-data key that always shows, a two-variable color matrix, and quantile and natural-break scales

Written first, blind, from issue #1370 (its opening paragraph, Scope, Fields with its "It can never", seven acceptance
criteria, Proof and Not in scope), the two design sections it links, and base commit `513165b9d` ("Merge pull request
#4208 …"), by a job that never saw an implementation; none existed, and no other worktree, branch, pull request or
session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

## What was read

- Issue #1370, whole; #898 (its parent, for "map" and the regions mark) and #167 (its dependency) briefly.
- `docs/canvas-primitives.md`: Scale and encode `scale@1`, `axis@1`, `legend@1` (Fields and Semantics: "A classed scale
  puts null and NaN in `missing` and zero in its class …", "Legend rows are written from the intervals and the column's
  unit, never typed, and the missing row always shows", "`data.classes` recounts the classes from the table on its own");
  Honest numbers. `AGENTS.md`.
- At the base, for call shapes only: `crates/deep-marks-render` (`lib.rs`: `check`, the role-map look, `planted`;
  `raster.rs`: `raster`'s `texts`, `geometry`'s `rows`, `domain`, `ticks`), `crates/deep-canvas-marks/src/data.rs`
  (`Scale::read`, `quantize`, `rows_report`, `legend`, `numbers`), `check.rs` (`number_unsourced`, `roles_too_close`),
  `look.rs` (Machado 2009 matrices), `crates/deep-canvas/src/document/rules.rs` (`shows_number`), and the suites `167/` and
  `915/`, whose form and helpers these follow. Every expected value comes from the issue's text.

## What the base does, and what it lacks

At the base `scale@1` takes `linear | time | log | symlog | ordinal | quantize`; any other `type` is refused
`scale_type`. A NaN in a column is a missing value whose row doesn't draw, but no scale keys it. A legend is drawn only for
an ordinal scale. `geometry` of a mark set answers `rows` with `columns`, `opacity`, `place` and, for a role, `oklab`; of a
scale, `domain`. Nothing of #1370 is built: no `classes`, `matrix`, `quantile` or `natural`, no `class` on a row, no key,
no `data.classes`. Every test fails first at the check, which refuses `type: classes` (or `matrix`, `quantile`,
`natural`) as `scale_type`.

## Run

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1370 \
  --no-file-parallelism <file>.test.ts        # one file at a time
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1370/tsconfig.json   # exits 0
rm -rf tests/acceptance/1370/node_modules
```

Each file builds `deep-canvas-render` once (`cargo build --locked --bin deep-canvas-render`, honoring `CARGO_TARGET_DIR`)
and copies it out of `target/debug`, so `lane.json` runs the folder alone; nothing is timed and nothing is slow. Every
test passes a 1,800,000 ms timeout. Temporary folders are deleted after each test. Node built-ins and vitest only. No test
reaches the network. `taste.test.ts` writes `docs/evidence/1370/`. "Pixels on the reference Mac" (Runs on): `raster` is
Vello CPU and runs anywhere; these tests read pixels only where a role must be drawn exactly.

## The surface under test

The issue names fields but no code API. These tests extend `deep-canvas-render` in its JSON-lines convention (one object
in per stdin line, one out per line, in order, exit 0) and add no binary. **Every name below that the issue or the design
doesn't give is marked *(chosen)***; the implementer builds exactly these, or a dispute goes to a blind redraft.

### Documents

Built in `helpers.ts`: `{format: 1, id, profile: "figure", title, description, size, layers, transport, items}`, items as
`{id, kind, layer, name, order, params, at?}`, under #391's role-map look `{light: {ground, ink, muted, c1…c5, nodata,
m00…m22}}`.

- **Classes**, as the issue writes them: `scale@1` `{type: "classes", breaks: [50, 150, 300, 600], closed: "left" |
  "right", roles: ["c1", …, "c5"], missing: {role: "nodata", label: "No data"}}`, placed by its item's `at.pos` *(chosen:
  where the key draws)*.
- **Quantile and natural**: `{type: "quantile" | "natural", k: 3, roles: ["c1", "c2", "c3"], missing}` *(chosen: `k`,
  `roles` and `missing` on the scale's params, as `classes` has them; no `breaks`)*.
- **Matrix**: `{type: "matrix", x: {breaks: [10, 20]}, y: {breaks: [1, 2]}, roles: [[…3], [… 3], [… 3]], missing}`
  *(chosen: an axis's classes inside a matrix give `breaks` and `closed = left`, and its roles and missing come from the
  matrix)*, indexed `[y][x]`.
- **A classed map** is a `marks@1` `rect` set, one 40 u cell per row, its `role` encoded `{column: "v", scale: "cls"}`, as
  #397's quantize cells are. A matrix map encodes `role: {x: <column>, y: <column>, scale: "bi"}` *(chosen)*.
- **Values** are `f64` columns; NaN is the f64 NaN bit pattern. **The column's `unit`** is a field of the column object:
  `{dtype: "f64", len, data, unit: "people"}` *(chosen)*.
- **A typed legend** (criterion 2's planted document) is `labels: [string × 5]` on the classes scale *(chosen)*.

### `check {doc, look}`

As at the base (`issues` with `code`, `severity`, `ids`, `path`). It adds `classes: {<scale ID>: {set, rows, counts,
missing}}` *(chosen)*: `data.classes`'s own recount of each classed scale from the table of the set colored through it —
the set's ID, its row count, a count per class in order, and the missing rows. A failing recount is an error issue of code
`data.classes` *(the issue's name)* naming each row it finds in no class or in more than one as `<set>#<key>`. Typed
legend rows are `number_unsourced` *(the base's code for an unsourced number)* naming the scale.

### `geometry {doc, item, t, look}`

- Of a **mark set** colored through a classed scale, each row of `rows` adds `class` and `role` *(chosen)*: `class` is
  the 1-based class number (`classes`, `quantile`, `natural`), `[y, x]` for a matrix (0-based, the `roles` index), or
  `"missing"`; `role` is the palette role the row is drawn in.
- Of a **classed scale**: `breaks: [f64]` *(chosen)*, the evaluated breaks (as written for `classes`, computed for
  `quantile` and `natural`, k − 1 of them), and `key: [{id, role, box: [x, y, w, h]}]` *(chosen)*, each swatch the key
  draws, in document u: `<scale>#class<k>` (k from 1) and `<scale>#missing` for `classes`, `quantile` and `natural`;
  `<scale>#cell-<y>-<x>` and `<scale>#missing` for a matrix.

### `raster {out, doc, look, t}`

As at the base; its `texts` adds each key text *(chosen)*: `<scale>#class<k>` the class's legend row, `<scale>#missing`
the missing row's label, and for a matrix `<scale>#x` and `<scale>#y`, its axis labels. Each legend row reads
`<lower> ≤ x < <upper> <unit>` for `closed: left` (the Scope's example), with `< <first break> <unit>` and
`≥ <last break> <unit>` at the ends; only class 2's text is pinned.

## Criteria to tests

IDs are `#1370.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed with white space collapsed
(`criterionId` in `scripts/proof-change.mjs`). Each test's name starts with its ID.

| Criterion | File (tests) | What it holds | Wrong programs it fails on, and what the message names |
|---|---|---|---|
| 1 `#1370.8a1cda60` | `classify.test.ts` (2) | rows 49.9, 50, 150, 600, 0, NaN: closed left → 1, 2, 3, 5, 1, missing; closed right → 50: 1, 150: 2, 600: 4, 0: 1, NaN: missing; each by `class`, `role` and the cell's pixel | **the planted reader that turns NaN into 0** (`row map#nan (NaN) … is in class missing`, got 1); a scale that reads `closed` backwards or ignores it (`row map#at50 … closed left is in class 2`); zero read as missing (`row map#zero`) |
| 2 `#1370.9234f15a` | `legend.test.ts` (2) | `cls#class2` reads `50 ≤ x < 150 people`; **the typed legend row**, a document, is `number_unsourced` naming `cls` | a legend without the unit or with `≤` on the wrong side; a check that lets typed rows through (`typed legend rows are number_unsourced, naming cls`) |
| 3 `#1370.35d88640` | `missing-key.test.ts` (1) | no NaN row: the key lists `cls#missing` in role `nodata`, `raster` shows `No data`, the swatch is drawn in the role | a key that lists missing only when a row is missing (`the key lists cls#missing`); a swatch listed but not drawn |
| 4 `#1370.83af15ef` | `matrix.test.ts` (2) | (15, 2.5) → `[2, 1]` and `roles[2][1]`, (20, 1) → `[1, 2]` and `roles[1][2]`, NaN in y → missing; the key's cells: `[y+1][x]` above `[y][x]`, `[y][x+1]` right of it, the top right `[2][2]` drawn in its role, axis labels naming `income` and `age` | **the planted transposed matrix** (`row map#mid_high (15, 2.5) is in cell roles[2][1]`, got `[1, 2]`); a key with y falling downward (`… stands above …: y rises upward`); a row missing only when both axes are |
| 5 `#1370.7df492ea` | `computed.test.ts` (2) | natural k = 3 → 1–3, 10–12, 100–102 in classes 1, 2, 3, with 2 evaluated breaks between the groups; quantile k = 3 → 3, 3, 3 rows, classes not falling with value, 2 evaluated breaks | equal-interval breaks under `natural` (`10 is in class 2`); breaks computed but not written into the evaluated scale (`breaks` absent) |
| 6 `#1370.7e67e03c` | `recount.test.ts` (1) | closed left and right: `data.classes` raises nothing, its recount is `map`, 7 rows, counts [1, 2, 1, 1, 1] and [2, 1, 1, 1, 1], 1 missing, adding up to 7 | **the planted scale that puts one row in two classes** (`the classed map closed left passes the check: [data.classes map#at50]`); a recount that reads the scale's classes instead of the table (its counts then agree with the twin's) |
| 7 `#1370.252f2c74` | `taste.test.ts` (1) | `raster` draws `classed-map.png` and `matrix-map.png` into `docs/evidence/1370/`; then `TASTE.json` | a call recorded on other pictures (INCONCLUSIVE, naming both hashes) |

No other file reads a picture to judge it; criteria 1, 3 and 4 read one pixel per cell or swatch only to see a role drawn.

### The planted programs

- **A typed legend row** is a document; it is in `legend.test.ts`.
- **A reader that turns NaN into 0**, **a transposed matrix** and **a scale that puts one row in two classes** are wrong
  implementations: the implementer adds each as a twin (`twins.json` and `twins/<name>/lines.json`, as #915's), under
  criteria 1, 4 and 6. Each fails these tests at an assertion whose message names the row or the cell, as the table says.
  For criterion 6 the twin is the scale's own classing (the one `geometry` and the drawing read), so an honest
  `data.classes`, which recounts from the table on its own, must refuse it as an error of code `data.classes` naming
  `map#at50`, the row at the break; `passes` prints that error in its failure.

## Readings where the issue leaves a choice

1. **"class 1 … class 5"** are 1-based in break order; `roles[k − 1]` is class k's role.
2. **`closed: left`** is `[a, b)`: a value equal to a break opens the next class; `right` is `(a, b]`. The first class is
   unbounded below and the last above, so 0 is class 1 under both.
3. **A NaN "goes to `missing`"** in the row's `class` and in its drawn role, the missing role. The criterion's "fails,
   naming the row" for the planted reader is read as the twin failing these tests with a message naming `map#nan`.
4. **"(15, 2.5) takes `roles[2][1]`"** is read through `x: income`, `y: age`, closed left, so x class 1 and y class 2.
5. **"The key's top right is high/high"**: the key cell with the greatest x centre and, among those, the least y (y
   down in document u) is `roles[2][2]`; every row of the key stands above the one before it.
6. **"natural, k = 3, classify as (1–3), (10–12), (100–102)"**: where the breaks sit within the gaps isn't pinned, only
   that each lies between the groups' ends.
7. **"`quantile`, k = 3, puts 3 rows in each class"**: and classes don't fall as values rise.
8. **"A planted scale that puts one row in two classes fails `data.classes`"**: the planted scale is a twin, so the
   suite's test is the honest one passing with a recount that adds up and names no row; see The planted programs.
9. **"A table with no missing row still shows the missing key"**: listed by `geometry`, labelled in `raster`'s `texts`,
   and its swatch drawn inside the frame in the missing role.

## BLOCKED, INCONCLUSIVE and not tested

- `taste.test.ts` is `INCONCLUSIVE:` until a call is recorded on exactly the run's pictures (below).
- Not tested, because no criterion asks: null as distinct from NaN (an f64 column has no null), `k` above the distinct
  values being refused, a matrix up to 5 × 5 and its refusal past it, the 0.03 OKLab distance under deuteranopia between
  a matrix's adjacent roles (Scope, not a criterion; the look's roles here keep at least 0.10), the key's exact layout and
  the legend text of classes other than 2. These are the PR's proof, not assertions here.

## The taste call

`taste.test.ts` writes `docs/evidence/1370/classed-map.png` (the classed map with its key, a zero row and a NaN row) and
`docs/evidence/1370/matrix-map.png` (the matrix map with its 2D key and a NaN row), and prints each SHA-256. They are
attached to the pull request and shown to the owner in the session; that is the implementer's. The answer goes in
`tests/acceptance/1370/TASTE.json`, as #167's:

```json
{"issue": 1370, "criterion": "#1370.252f2c74", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"classed-map.png": sha256, "matrix-map.png": sha256}, "note"?: string}
```

With no call recorded the test is INCONCLUSIVE; a call on other SHA-256s is INCONCLUSIVE; `looks_wrong` fails;
`looks_right` on exactly this run's files passes.

## At the base

Not run: the base build waited its whole hour for a throttle grant and was stopped, so the base run is INCONCLUSIVE.
`BASE-FAILURE.txt` gives the failure each file meets, read from `513165b9d`'s code (`scale_type` at the check), not
observed. The first run on an implementation's merge base should replace it.
