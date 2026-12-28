# Acceptance tests for #5815: a rough see-through part's faint blur tail and its roughest columns

Written first, blind, from issue #5815 (its two faults, its Scope, its three acceptance criteria and its Proof line), the
design section it links (Material), and base commit `135a4d570d` ("#2217 evidence: the three light fixtures …"), the
head of #2217's open pull request, which #5815 depends on, by a job that never saw an implementation; none existed. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- Issue #5815, whole.
- `docs/canvas-primitives.md`: Material (`roughness`, `transmission`, `ior`; transmission "samples a copy of the opaque
  scene, taken with mips …, at a level its roughness sets").
- At the base: AGENTS.md; `crates/deep-gpu-layer/src/relation.rs` (the `relation` call, its eleven relations, its
  reply) and `relation/light.rs` (#2217's `penumbra`, `surface-back` and `blur-ramp`); `tests/acceptance/2217/` (README,
  helpers, `blur-ramp.test.ts`, `twins.test.ts`, `twins.json`, `lane.json`, `tsconfig.json`: the contract this suite
  extends, its helpers copied and cut down here); `crates/deep-scene3d-render/src/colored.rs` (`PLANTED`),
  `colored.wgsl` (`mip_level`, #2217's `transmission_nearest_level`), `scene3d.wgsl` (`transmitted`), `glass.rs` (the
  copy's mips, 2 × 2 box means down to 1 × 1).

## What the base does, which these tests don't credit

A probe drew `blurRampFixture(true)` and `blurRampFixture(false)` through the base's `blur-ramp` relation, and the ramp
again under `--planted transmission_nearest_level`, and read each returned `linear` target with this suite's own
readings (`readTail`, `readSpan` in `helpers.ts`). They give the issue's numbers:

| Frame | Reading | The base |
|---|---|---|
| ramp | 1% row at columns 340, 352, 400, 401, 402, 416 | 225, 198, 182, 182, 155, 135: it moves 27 rows between columns 401 and 402 |
| ramp | 5% row at columns 409, 410 | 192, 182: it moves 10 rows at column 410 |
| ramp | largest moves among columns 0 to 459 (those that keep 90% of the step) | 1% row: 27, at column 402; 5% row: 10, at column 410 |
| ramp | every move above 3 rows, at its column | 1% row: 232:4, 288:6, 344:12, 346:6, 348:5, 400:11, 402:27, 404:7, 406:4, 510:129; 5% row: 354:5, 356:4, 410:10, 412:6, 414:5, 416:4, 418:5, 510:140 |
| ramp | top and bottom rows at columns 0, 459, 460, 480, 511 | 0 and 1; 0.0390625 and 0.9609375; 0.0546875 and 0.9453125; 0.234375 and 0.765625; 0.5 and 0.5 |
| ramp | the full step; the first column spanning under 90% of it | 1 (column 0's); column 460, spanning 0.890625 (column 459 spans 0.921875) |
| ramp, nearest level | largest moves among columns 0 to 459 | 1% row: 63, at column 426; 5% row: 58, at column 426 |
| ramp, nearest level | every move above 3 rows | 1% row: 200:4, 256:8, 312:15, 370:32, 426:63, 482:130; 5% row: 256:7, 312:15, 370:29, 426:58, 482:140 (from column 482 the nearest level is the 1 × 1 one, and the column reads 0.5 top to bottom) |
| constant 0.5 | 1% and 5% rows; spans | 241 and 243 in every column; every column spans 1, from 0 to 1 |

So the base's `blur-tail` would fail at column 232 (the 1% row moves 4 rows) and its `blur-span` at column 460; the
twin passes both readings at the base. #2217's `blur-ramp` passes on the ramp at the base (498 columns measured).

There is no `blur-tail` or `blur-span` relation and no `transmission_coarsest_past_last` program, so every test fails at
the base on `bad_input` (BASE-FAILURE.txt).

## Criteria to tests

IDs are the first 8 hex digits of the SHA-256 of each criterion's text, trimmed and with white space collapsed
(`scripts/proof-change.mjs`). Each test's name starts with `AC<n> #5815.<id>`.

| AC | ID | File | Tests |
|---|---|---|---|
| 1 | `#5815.66233b0b` | blur-tail.test.ts | (1) `blur-tail` on the ramp: this file's reading finds no column whose 1% row or 5% row is more than 3 rows from its neighbour's, the reply's `rows1` and `rows5` are the rows this file reads, and the lane answers PASS. (2) `--planted transmission_nearest_level`: both the 1% row and the 5% row move more than 3 rows at some column; the lane answers FAIL, its `first.column` and its reason naming a column where this file finds the row `first.share` names moving more than 3 rows |
| 2 | `#5815.0e455c9e` | blur-span.test.ts | (1) `blur-span` and `blur-ramp` on the ramp: the full step reads 1 within 2⁻⁹ (the white backdrop behind clear glass), no column's top and bottom span under 90% of it, the reply's `full` and `spans` are what this file reads (within 2⁻⁹ of the full step), and the lane answers PASS; #2217's `blur-ramp` rule, read here, finds no column that narrows or jumps, and the lane answers PASS. (2) `--planted transmission_coarsest_past_last`: a column spans under 90% of the full step; the lane answers FAIL, its `first.column` and its reason naming the first such column |
| 3 | `#5815.da5fead4` | twins.test.ts | `blur-tail` and `blur-span` on the pane at a constant roughness 0.5: every column's 1% row is the same row, and every column's 5% row; the full step reads 1 within 2⁻⁹ and every column spans it within 2⁻⁹; the lane answers PASS on both |

## Run them

Each file builds `deep-gpu` once (`cargo build --locked --bin deep-gpu` into this checkout's `target/`, or
`CARGO_TARGET_DIR`), copies the binary out and draws on the GPU, so the folder runs alone (`lane.json`).

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
scripts/lease npm ci --ignore-scripts      # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5815 --testTimeout=1800000 --no-file-parallelism
scripts/lease node node_modules/typescript/bin/tsc -p tests/acceptance/5815/tsconfig.json
```

Off macOS every test fails with a message starting `INCONCLUSIVE:`. Nothing times a budget. Each test writes into its
own temporary folder and deletes it.

## The surface under test

The issue reads its two faults through #2217's blur-ramp fixture in linear light before the tone map, and names no
call, relation, side, target or reply field: **every name below is this job's choice, and the implementer builds
exactly these.** They extend the `relation` call of `deep-gpu run` as #2217 left it (tests/acceptance/2217 README: The
surface under test), with its call, its protocol and its reply unchanged:

```json
{"call": "relation", "relation": name, "size": [w, h], "frame": 0, "fps": 30,
 "sides": {side: {"doc": path, "look": look@1}}, "assets"?: {sha256: path}}
```

Each side is drawn once as `view3d`'s `class: "export"` draws it. The reply keeps #2217's fields (`relation`, `result`,
`reason`, `sides.<side>.<target>` naming each returned target's file under `out`, `first`) and adds the fields each row
below lists. Every rule reads `linear`'s R, as f32 values compared in f64, before the tone map. `blur-ramp`, its fixture
and its rule stay exactly as #2217 left them (the issue's Scope), and `relation` knows thirteen names.

| `relation` | Sides | Targets returned | Reply fields beside #2217's | The rule |
|---|---|---|---|---|
| `blur-tail` | `pane` | `linear` | `columns`, `rows1`, `rows5` | below |
| `blur-span` | `pane` | `linear` | `full`, `spans` | below |

- **`blur-tail`.** A column's profile is its R in `linear`, read from its darker end: top to bottom, or bottom to top
  when its bottom row reads lower than its top row. Its step is its largest value less its smallest. Its 1% row is the
  first row of the profile whose value is at least its smallest value + 0.01 × its step, and its 5% row the same at
  0.05, each given as the frame's row number counted from the top (0 to h − 1). Every column is measured: `columns` is
  w, `rows1` and `rows5` the w columns' rows, column 0 first. A row moves at column x by |row(x) − row(x − 1)|.
  **PASS** when neither row moves by more than 3 at any column. **BLOCKED** when every column's step is 0 (the frame
  shows no edge). **FAIL** otherwise, at the first column x where either row moves by more than 3, the 1% row judged
  before the 5% row: the reason reads `blur-tail: column <x>: the <1|5>% row moves <n> rows, from <a> at column <x − 1>
  to <b>, more than 3`, and `first` is `{target: "linear", pixel: [x, b], column: x, share: 0.01 | 0.05, rows: n}`.
- **`blur-span`.** A column's span is |its bottom row's R − its top row's R| in `linear`, and the full step the largest
  span of any column (on the ramp, column 0's, where roughness 0 leaves the edge sharp: the white backdrop's 1 less the
  black sky's 0). `full` is the full step and `spans` the w columns' spans, column 0 first. **PASS** when every column
  spans at least 0.9 × `full`. **BLOCKED** when `full` is 0 (the frame shows no edge). **FAIL** otherwise, at the first
  column x whose span is under 0.9 × `full`: the reason reads `blur-span: column <x>: its top reads <t> and its bottom
  <b>, a span of <s>, under 90% of the full step <full>`, and `first` is `{target: "linear", pixel: [x, 0], column: x,
  top: t, bottom: b}`.

## Planted programs (`deep-gpu run --planted <name>`, each reachable only there)

| Name | The wrong program | Criterion |
|---|---|---|
| `transmission_nearest_level` | #2217's, at the base already: a rough see-through part reads the opaque scene's mip copy at the nearest whole level to the one its roughness sets, not blending the two around it, so the blur's faint tail jumps at each level | 1 (issue-named) |
| `transmission_coarsest_past_last` | The blur isn't held at its last level: the level a rough see-through part's roughness sets runs on past the last level the blur reads, to the copy's coarsest level (1 × 1, the frame's mean) at roughness 1, as the base's does. On the ramp the columns at roughness 1 (510 and 511) read the frame's mean from top to bottom, and those before them wash toward it | 2 (issue-named) |

## The fixtures

Every document and asset is generated in `helpers.ts` and written to a temporary folder. Each draws through the base's
`view3d` (each test's first step; BASE-FAILURE.txt).

| Fixture (`helpers.ts`) | What it is | Size |
|---|---|---|
| `blurRampFixture(true)` | #2217's: a pane (a 2 m square glTF quad facing the camera, uv0 across it) of white, `transmission` 1, `ior` 1.5, metallic 0, `specular_level` 0, roughness 1 with a `maps.metallic_roughness` image 512 × 2 whose G in column x is round(255 x ÷ 511); behind it an unlit white box filling the frame's lower half under a black sky, so the edge between black and white is the frame's horizontal middle line; an orthographic camera looking along −Z, 2 m across 512 px | 512 × 512 |
| `blurRampFixture(false)` | The twin: the same pane at a constant roughness 0.5 and no map | 512 × 512 |

## Readings where the issue leaves a choice

- **"The row where each column first reaches 1% of its step"** walks the column from its dark end (the black sky above
  the edge) toward the white backdrop, and "its step" is the column's own largest less smallest value, so the 1% row
  is where the blur's faint tail starts. Rows are whole rows; "move by at most 3 rows" compares neighbouring columns'
  rows.
- **"Along the ramp"** is every column, 0 to 511, the columns where the base's edge washes out included: once every
  column keeps 90% of the step (criterion 2), every column has a tail to read. The issue's "today they move 27 and 10
  rows" are the largest moves among the columns that still keep 90% of the step (0 to 459); past them the base's rows
  fall to row 0 where the edge is gone (129 and 140 rows at column 510, the readings above).
- **"Its top and bottom rows"** are the frame's rows 0 and h − 1 of the column, and "the full step" the largest span of
  any column, the sharp edge's. A frame with every column washed would make that step small, so the tests also read the
  full step as 1 within 2⁻⁹: the white backdrop's 1 less the black sky's 0, as the base's column 0 reads it.
- **"#2217's blur-ramp relation still passes"** is the `blur-ramp` relation's PASS on the same fixture, and #2217's rule
  read again here.
- **"Every column's 1% and 5% rows are the same"** is one row for all 512 columns, exactly; **"keeps the full step"**
  is every column's span within 2⁻⁹ of the full step (two steps of a 16-bit float, #458's tolerance).
- **"A planted blur that samples the coarsest level past the last one"** is `transmission_coarsest_past_last` above:
  the base's wash brought back on the fixed program.

## Not covered, and why

- Whether the full lane's fixture list reads the two relations on `parity/relation/blur-ramp.scene`, and the release
  preflight's run of them: the lane's runner and its report are #458's suite group's.
- Path-traced finals: out of the issue's scope. A blur ramp at other frame sizes or other IORs: the issue reads one
  fixture.
