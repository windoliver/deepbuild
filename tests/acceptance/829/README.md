# Acceptance tests for #829: paper pop-ups, glued cards that fold flat through the page's whole swing, and a dieline export you print, cut and fold

Written first, blind, from issue #829 (its opening paragraph, its Scope, its three Fields blocks with their "It can
never" lines, its twelve acceptance criteria, its Proof line and what it leaves out of scope), the six design sections
it links and those they lean on, and base commit `c2c032b1f` ("Merge pull request #3908"), by a job that never saw an
implementation; no other worktree, branch, pull request or session was read. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

**The base run.** The suite ran whole on the base's debug `deep-show`, which this job built at the base under a test
grant, the last time after its last change. All 15 tests fail there, each at an assertion of its own and for the
missing feature (`BASE-FAILURE.txt`). No implementation existed, so no test was run against one: the test-side
reader and refolder were run on sheets this job drew itself (`exampleSheet` in `sheets.ts`), and every fixture's
arithmetic runs inside its test before the binary is asked anything.

**Disclosure.** Nothing about an implementation of #829 was seen. Outside the three inputs: the throttle's own lines
about grants (`INCONCLUSIVE no grant`), which name no other session's work. This job's first command wrote the
issue's JSON to a file at the checkout's root and removed it in the same command; `scripts/design-section.mjs --issue`
wrote its cache `target/open-issues.json`, deleted at the end with this job's scratch folder; and the build left
the base's `deep-show` under `target/` (5.0 GB).

## What was read

- The issue, live (`gh issue view 829 --repo windoliver/deepbuild`): title, state, labels and body. The epic and the
  five issues it depends on were not opened; their suites on the base were.
- `docs/canvas-primitives.md`: Constraint (the popup module's `glued`, "a parallel fold, whose fold lines run parallel
  to the gutter, and a V-fold, whose fold lines meet at it"; "`INVALID` at check, naming the card"; "the geometry
  audit sweeps a spread's angle with bounds held between samples"; "at 0° every card lies inside the closed spread,
  and the stacked calipers fit the spine gap"); Geometry audit; Control sweep ("samples start the search; between
  them a range is bounded, never assumed"); Material (`alpha_mode: mask`); Export (the `dieline` field and its
  sentence, `export.target@1 {name, writer, fidelity, reader, hidden}`, "all or nothing … writes to a temporary name
  and renames on success", the receipt's `timing.wall`); the registry tables' rows for constraint kinds and export
  targets, which name popup.
- `docs/technical-design.md`: Films and figures on the canvas; Dogfooding; Criteria to tests, both ways; Criteria in a
  checked shape; Wrong programs.
- At the base, for call shapes and conventions only: `AGENTS.md`, `GLOSSARY.md`; `crates/deep-show` (`main.rs`: the
  call list; `geometry.rs`: `geometry`'s rows by kind; `geometry_audit.rs`: `sweeps`, `sweep: {control, value}`,
  `support.floating`, `tolerance`; `verdict.rs`: a row's result, "a deliverable the hub doesn't hold is INVALID",
  `timing.check_ms`; `time.rs` and `export.rs`: the `export` call's fields; `export/run.rs`: how a codec names a
  target, the reply's `outcome` and `receipt`; `export/pdf.rs` and `page.rs`: their headers; `registries.rs`;
  `query.rs`; `Cargo.toml`'s features), `crates/deep-canvas/src/outline.rs`, `crates/deep-canvas-scene3d`
  (`"outline": [[x, y], …]` in `building.rs`), `scripts/proof-change.mjs` (`criterionId`, `spans`),
  `scripts/benchmark.mjs` (`judgeLimit`, `validateBudgets`), `scripts/taste.mjs`, `scripts/twins-lint.mjs`,
  `scripts/lanes-lists.mjs` (lane files), `scripts/throttle.mjs` (its header), `benchmarks/budgets.json`, and the
  suites `228/` (the model for this folder), `405/`, `405-redraft-ac4/`, `501/`, `489/` and `423/` (their READMEs and
  helpers). `308/` was not opened: no fixture here uses a control.
- The base's binary, probed with six scenarios through `deep-show run` (BASE-FAILURE.txt lists what it answered).

## What the base already does, which these tests don't credit

- `deep-show run` answers `deep_show`, `geometry` (for scene3d's kinds), `play`, `eval` with `pixels`, `verdict`,
  `export`, `registry` and `registries`. `geometry.audit` (#405) audits a scene's true shapes at rest and over a
  control's range, reports `geometry.overlap` with `sweep: {control, value}`, and times itself in `timing.check_ms`.
  `export` writes a target of `export.target@1` (lottie, pptx, video, png) named by `video.codec`, with a receipt
  holding `timing.wall`, all or nothing.
- There is no popup module: a document that requires it is refused when shown (`module_missing`), `spread@1` and
  `card@1` are unknown kinds, `constraint@1` holds no `glued`, `export.target@1` no `dieline`, and a `dieline` export
  is `blocked` with `no_encode_tool`. A claim on a document the hub doesn't hold already reads `INVALID`, which is why
  criterion 5's test first requires the two-line card to be presented and to play.
- `benchmarks/budgets.json` holds no task for pop-ups.

## Run

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/829 --no-file-parallelism --testTimeout=3600000 <file>
node node_modules/typescript/bin/tsc -p tests/acceptance/829/tsconfig.json
```

Each file builds `deep-show` once, in `beforeAll` (`cargo build --locked --bin deep-show --no-default-features
--features full`, debug, `CARGO_TARGET_DIR` honored), copies it into a temporary folder that also holds each
scenario's evidence store and exports, and deletes the folder after. A test whose build failed fails.
`ac11-budgets.test.ts` also builds the release binary, but only on a machine where the lane can judge a timing. The
folder runs alone and `ac11-budgets.test.ts` is a timed file (`lane.json`). Node built-ins and the test runner only;
`ac11-budgets.test.ts` imports `scripts/benchmark.mjs` as the lane's own. `ac12-taste.test.ts` draws 3D frames, so it
needs what `eval` with `pixels` needs on the machine, and it writes `target/acceptance/829/` and keeps it. A run with
`--root` leaves the runner's cache in `tests/acceptance/829/node_modules/.vite`; delete it.

## The surface under test

The issue names kinds, fields, a constraint, a check and an export target, and no command. These tests drive the
base's `deep-show run` (one scenario line in, one answer line out) and add **no binary, no subcommand and no call**:
what is new is two kinds, one constraint, rows of `geometry`, fields of the audit's input and issues, and one export
target with its files and receipt. Each name is the issue's or the base's unless marked *(chosen)*, which is this
job's choice and the least the criterion needs; the implementer builds exactly these, or disputes them.

### Documents (`helpers.ts`, `popupDocument`)

The working agent's `deep_show` of a whole revision, as #405's scenes: `{format: 1, profile: "scene", title,
description, size, requires: {modules: {popup: "^1"}}, transport: {span: "200s"}, items, channels, constraints}`,
items `{id, name, order, kind, params}`. The reply is `outcome: "presented"` with no `unknown_kind` or
`module_missing` among its notices and issues.

| What | As the tests write it |
|---|---|
| Spread | an item of kind `spread@1` *(chosen: the kinds carry a major, as every kind does)*: `params: {pages: ["s1-left", "s1-right"], size: [300, 200], angle: 0, spine_gap?: 3}` |
| Its angle | one channel per spread, `{target: "items/<spread>/params/angle", type: "f32", keys: {k0: {t: "0s", value: 0, interp: "linear"}, k1: {t: "180s", value: 180, interp: "linear"}}}`, so the angle in degrees is the time in seconds |
| Card | an item of kind `card@1`: `params: {outline: [[x, y], …], folds: [{line: [[x, y], [x, y]], kind: "valley" \| "mountain"}], tabs: [{path: [[x, y], …], to: <page or card ID>}], art: {front: <sha256>}, paper?: {caliper: 1.2}}`; `back` and `paper` left out take their defaults |
| Glue | `constraints.<card>-glue: {kind: "glued", card: <card ID>, tabs: [{to: <page or card ID>, line: [[x, y], [x, y]]}]}`, one entry for each of the card's tabs, in the card's order |
| Art | a PNG (8-bit RGB) in the scenario's evidence store at `<2 hex>/<62 hex>` of its SHA-256 |

All lengths are mm. See Readings for the frame they are written in.

### `geometry {doc, items: [ID], t}`: the evaluated poses *(chosen rows)*

As at the base, `{items: [row]}`, one row for each ID asked, at time `t` (`"30s"`). New rows:

- a card: `{id, kind: "card@1", corners: [[x, y, z], …]}`, where the `glued` constraint puts each corner of
  `outline`, in `outline`'s order, in mm;
- a spread: `{id, kind: "spread@1", angle, pages: [[c, c, c, c], [c, c, c, c]]}`: the angle its channel gives at `t`
  in degrees, and the four corners `[x, y, z]` of each page in mm, the pages in `pages`' order and each page's corners
  top left, top right, bottom right, bottom left as it lies in the open spread, so the left page's are outer top,
  gutter top, gutter bottom, outer bottom and the right page's gutter top, outer top, outer bottom, gutter bottom.

The frame the points are in is free: the tests read the gutter and the two page directions from the spread's row and
compare every card in that frame, so nothing depends on which way is up, on handedness or on which page moves. They
do hold the pages to their size, to a shared gutter and to standing `angle` apart, each within 0.01 mm or 0.01°.

### The fold check: `geometry.audit` as a claim's requirement

`{kind: "geometry.audit", scope: "scene", tolerance: {sunk: 0.0001, touch: 0.0001, land: 0.0001}, sweeps: {<spread
ID>: 19}, support: {floating: [every spread and card ID]}}`, judged by `{"call": "verdict", "claim"}`. `sweeps`
*(chosen: keyed by the spread's ID)* sweeps that spread's angle over 0° to 180° with 19 samples, every 10°, both ends
included. The row is #405's: `{id, kind, result, issues, timing: {check_ms}}`. Its issues, each an error with the
design's shape; a field sits on the issue or in its `actual`:

| Code | The fault | `ids` | Fields |
|---|---|---|---|
| `geometry.overlap` (the base's) | two cards pass through each other | both cards | `sweep: {control: <spread ID>, range: [lo, hi]}` *(chosen: `range`, in degrees, beside #405's `control`)* |
| `geometry.closed_footprint` *(chosen)* | a card sticks out past the closed spread's footprint | the card | `outside`: how far, in mm; `sweep: {control: <spread ID>, value: 0}` |
| `geometry.spine_gap` *(chosen)* | the cards' calipers don't fit the spine gap | the spread (its cards may be there too) | `gap` and `sum`, in mm |

A notice decides nothing and may appear anywhere; any other error or warning fails the test that reads the row.

### A card with no closed form

Shown, its document is `outcome: "refused"`; an error among the reply's issues names the card in `ids`, and no error
names anything else. No code is held *(chosen)*. `play {doc, display_hz: 60, to}` then doesn't answer `played`, and a
verdict on a claim whose deliverable is that document reads `INVALID`, its row too.

### `export {doc, out, video: {codec: "dieline"}, dieline: {sheet?, margin?, bleed?, dpi?, format?}}`

The base's delivery form; `dieline: {}` takes every default. Replies:

- `{outcome: "exported", receipt: {sheets: [{pieces: [{card, at: [mm, mm], rotation}]}], order: [card], art: [{card,
  dpi}], timing: {wall}, …}}`;
- any other `outcome` for an export that isn't written (the base says `refused`, `blocked` or `stopped`). For art
  under `dpi` the reply names the card's ID in some field other than its prose (`card`, `ids`, an issue's `ids`) and
  holds a number `dpi`, the art's own, at any depth *(chosen)*. For a spread whose fold check fails, only the outcome
  and the absence of any file are read.

**Files** *(chosen)*. With `format: "pdf"`, the default, `out` is one PDF file: one page per sheet and a last page
for the order, each page's `/MediaBox` the sheet's size in points, with `/Type /Page` and `/MediaBox` readable in the
file's plain objects (no object streams), as the base's own `pdf` writer leaves them. With `format: "svg"`, `out` is
a folder holding one SVG per sheet, whose names sort in the receipt's sheet order, and after them, last in that sort,
one SVG for the order page. Nothing else is left in `out`'s folder, and a temporary name sits in that folder or
inside `out`, so a file left behind is seen.

**A sheet's SVG** *(chosen)*, as `sheets.ts` reads it and as `exampleSheet` there writes the smallest one:

- the root `<svg>` has `width` and `height` with a unit (`210mm`) and a `viewBox`; lengths are read through both, and
  through every `transform` (`matrix`, `translate`, `scale`, `rotate`) on a `<g>` or on the element itself;
- a mark is a `<path>` whose `class` holds `cut`, `valley`, `mountain` or `glue`, its `d` written with `M`, `L`, `H`,
  `V` and `Z`. A piece's cut line is one closed path; a fold is one open path of two points; a glue area is one
  closed path. Every mark of a kind carries the same `stroke`, `stroke-dasharray` and `fill` attributes, and no two
  kinds the same three, so the marks differ on paper as well as by name;
- a label is a `<text>` with `x` and `y`. Inside each piece's cut line one label is the card's ID. Inside each glue
  area one label reads `glue <to> <x1> <y1> <x2> <y2>`: what the tab is glued to and its glue line there, the
  `glued` tab's `to` and `line`, in mm to at most three decimals;
- a piece's art is one `<image>` with `x`, `y`, `width`, `height` and a PNG as a `data:image/png;base64,` URI or as a
  file beside the sheet, drawn under the piece; a `clip-path` on it or on a group around it names a `<clipPath>` of
  straight edges.

**The order page**: one `<text>` per card, in gluing order, whose first word is the card's ID; any other text is
ignored.

### `registry` and `registries`

As at the base: `modules` holds `popup`; `kinds` maps `spread@1` and `card@1` to `popup`; `constraint@1` has an entry
`{name: "glued", module: "popup"}`; `export.target@1` has `{name: "dieline", module: "popup", writer, reader}` with
another reader than its writer, beside `lottie`.

### Outside the binary *(chosen)*

- `benchmarks/budgets.json`: a task `{"id": "popup-fold-and-dieline", "command": [the implementer's], "margin": 0.5,
  "limits": {…}, "initialReason": "… #829 …", "criteria": ["#829.bc21281b"]}`, which `validateBudgets` accepts
  against the merge base's file.
- `tests/acceptance/829/TASTE.json`, after the pictures are judged (The taste call).
- `tests/acceptance/829/twins/<name>/lines.json` and `twins.json`, after the work (Wrong programs).

## Fixtures

All made in code (`cards.ts`); every spread is 300 × 200 mm, so its gutter is at x = 150 and a page is 150 mm wide.
Art is a striped PNG drawn at test time, `ceil(mm ÷ 25.4 × 300)` px along each side of the card's bounding box.

| Fixture | What it holds |
|---|---|
| The parallel fold `tent` (criteria 1, 5, 12; the book) | glued to the left page along x = 100 and to the right page along x = 220, both for y 70 to 130, with its fold between them at x = 170: a left panel 70 mm long, 60 to 140 mm down the page, and a right panel 50 mm long, 50 to 150 mm, and a 10 mm tab outside each glue line. Sixteen corners. Closed, its fold is 120 mm from the gutter |
| The V-fold `vee` (criterion 2; the book) | apex on the gutter at y = 100, opening up the page: glue lines from 10 to 80 mm from the apex, each 60° from the gutter, a crease 80 mm long on the gutter, a 10 mm tab outside each glue line. Ten corners |
| The three-line card `tri` (criterion 5) | `tent` with a third tab under its right panel, glued to the right page along y = 150 from x = 180 to 210: two lines along the gutter and one across it |
| `ridge` and `dart` (criterion 3) | `ridge`, a parallel fold glued 60 mm each side of the gutter, 40 mm long down the page; `dart`, a V-fold at 60° with its apex at y = 110, opening up the page, glue lines 10 to 60 mm long, whose crease is `60 × (1 + 3cos²40.5°) ÷ √3` = 94.731 mm, so its tip reaches `ridge`'s fold at 81°; `ridge` starts at y = `110 + 60 × (3cos²42° − 1) ÷ √3` = 132.752, where the crease crosses the fold at 84°. Below 81° the tip is under `ridge`; from 81° to 84° the crease passes up through `ridge`'s fold at its near end; past 84° it clears that end. The twin has `ridge` 4 mm further down the gutter, away from the apex, where the tip never reaches it |
| `wide` and its twin (criterion 4) | a parallel fold glued 80 mm each side of the gutter, whose fold is 160 mm from the gutter when closed, 10 mm past the page's fore edge; the twin, glued 70 mm each side, stays inside |
| `inner` and `outer` (criterion 4) | two parallel folds, one inside the other (40 and 60 mm each side), which lie on each other when closed: calipers 1.2 mm each in the default 2 mm spine gap (sum 2.4), 0.9 mm each (sum 1.8), and 1.2 mm each in a declared 3 mm gap |
| The three-spread book (criteria 6 to 10) | `s1`: `step` then `tent`, `step` a parallel fold 20 mm each side of `tent`'s left glue line, glued to the left page along x = 80 and to `tent`'s left panel along x = 120, and listed before `tent` in the document; `s2`: `vee`; `s3`: `arch` (70 mm each side, 160 mm long) around `wall` (55 mm each side, 140 mm long). Five cards covering 62,223 mm², more than the 56,430 mm² inside one a4 sheet's margins |
| Ten cards, and 40 on six spreads (criterion 11) | parallel folds 20 to 40 mm each side, in a row down the gutter, none over another: ten of caliper 0.15 mm on one spread; 7, 7, 7, 7, 6 and 6 on six spreads |

Every expected value is computed in `folds.ts` from these numbers: a parallelogram on the two glue lines; a V-fold's
crease, which leans from the gutter by 2·atan(tan α · cos(angle ÷ 2)); where a closed card's points lie; a sum of
calipers. Each test first runs its judge on planted numbers (a pose turned about the gutter, a V-fold posed as a
parallel fold, an order with a card before its base, a sheet with a swapped fold or a dropped label) and checks its
fixture's own arithmetic (the stretch of angles where `ridge` and `dart` cross, found by this suite's own
triangle test every 0.05°; no crossing at any 10° sample; none for the twin).

## Criteria to tests

A criterion's ID is the first 8 hex digits of the SHA-256 of its text, trimmed, white space collapsed
(`scripts/proof-change.mjs`'s `criterionId`, checked against that script on the live issue). Each test's title starts
with `AC<n> #829.<id>`, a string constant of its file, so the trace lane's static scan reads it (checked with
`spans`); a test of a Scope or Fields line is titled by that line.

| ID | Criterion (short) | Tests: what each asserts, and what fails it |
|---|---|---|
| AC1 `#829.e539d6e4` | A parallel-fold card's corners match the closed form within 0.01 mm at 0°, 30°, 90°, 150°, 180°; flat at 0° and 180° | `ac1-ac2-ac5-glued.test.ts`: at each angle the spread's pages are their size, hinged at the gutter and `angle` apart; each of `tent`'s sixteen evaluated corners is within 0.01 mm of the parallelogram's; at 0° and 180° no corner is more than 0.01 mm off the page. Fails the base; a card turned about the gutter; a card that pops through the pages; a card that doesn't lie flat |
| AC2 `#829.7334ad66` | The same for a V-fold at 60° | same file: the same for `vee`'s ten corners against the V-fold's closed form. Fails the base; a V-fold posed as a parallel fold; a crease that doesn't lean |
| AC3 `#829.fd21a57d` | Cards that pass through each other only between 81° and 84° fail with samples every 10°, naming both and a range within 80° to 85°; moved 4 mm, they pass | `ac3-ac4-fold-check.test.ts`: the row is FAIL; an error `geometry.overlap` names exactly `dart` and `ridge` with `sweep: {control: book, range: [lo, hi]}`, 80 ≤ lo ≤ hi ≤ 85, reaching into 81° to 84°; nothing else is raised; the twin's row is PASS with nothing raised. Fails the base; an audit of the samples alone; an audit that names one card; a range outside the swing; an audit that fails every spread |
| AC4 `#829.bd582dd8` | A card past the page's edge when closed fails at 0°, naming the card and how far; calipers over `spine_gap` fail, naming the gap and the sum | same file: `wide`'s row is FAIL with `geometry.closed_footprint` naming `wide`, `outside` 10 within 0.01 mm, `sweep.value` 0, and nothing else; its twin passes. The 2.4 mm stack's row is FAIL with `geometry.spine_gap` naming the spread, `gap` 2 and `sum` 2.4, and nothing else; 1.8 mm passes; 2.4 mm in a declared 3 mm gap passes. Fails the base; a check of the open spread only; a sum that forgets a card; a gap that isn't the spread's |
| AC5 `#829.3c3a2419` | A card glued along three lines, neither parallel nor meeting, is `INVALID`, naming the card; the spread doesn't play | `ac1-ac2-ac5-glued.test.ts`: `tent`'s spread is presented and plays; `tri`'s is refused with an error naming `tri` and no error naming anything else, doesn't play, and its claim and the fold check's row read `INVALID`. Fails the base; a solver that guesses; a refusal that names the spread or nothing; a module that refuses every card |
| AC6 `#829.982d5a96` | A three-spread book exports with each card once; outlines within 0.1 mm at 1:1; marks told apart; no overlap; inside margins | `ac6-ac9-sheets.test.ts`: one SVG per sheet of the receipt, each a4; the reader finds no piece, mark or label it can't read, and the four kinds of mark differ in look; the receipt and the sheets each hold every card once, on the same sheets; each piece's cut outline is within 0.1 mm of its card's, turned by a quarter turn the receipt's `rotation` allows; each card fold is on the sheet with its kind and each tab with its labelled glue area; `at` lies on the piece; no outline crosses the 6 mm margin; no two pieces overlap; and the book takes at least two sheets. Fails the base; a writer that scales; a piece left out or drawn twice; a fold with the wrong mark; marks drawn alike; pieces packed over each other or over a margin |
| AC7 `#829.aad43c12` | The reader refolds the book from the sheets alone within 0.5 mm at 0°, 45°, 90°, 135°, 180° | same file: from the sheets' paths and labels alone, each piece is laid where its labels glue it, its mechanism is read off its fold and glue lines, and each fold's mark must be the way it folds; every card is refolded; at each angle every evaluated corner is within 0.5 mm of a corner the sheet refolds to, and every refolded corner within 0.5 mm of the evaluated outline. Fails the base; a swapped fold; a dropped or wrong glue label; a piece mirrored or stretched; a pose the sheet can't give |
| AC8 `#829.6bef862c` | Art at 300 dpi or more with bleed past the cut line; low art fails the export, naming the card and its dpi | same file: the receipt lists each card's art at 300 dpi or more and no more than the art given; on the sheet each piece has one image at 300 dpi or more (to the nearest dpi) over its placed size, and 2.9 mm past every 2 mm of its cut line there is art, inside the image and inside its clip. The book with `wall`'s art at 150 dpi is not exported; the reply names `wall`, no other card, and a `dpi` within 1 of the art's 150. Fails the base; art cut at the cut line; art stretched; an export that prints low art; a refusal that names nothing |
| AC9 `#829.777e653f` | The order page lists every card after anything it is glued to | same file: the receipt's `order` and the order page's labels each list every card once, `tent` before `step`, and agree. Fails the base; a list in the document's order; a card left off |
| AC10 `#829.d0f7a980` | A stopped export leaves no file; the same revision twice gives the same bytes | `ac10-file.test.ts` (2): the book exported twice as PDF and twice as SVG in one process, and again in another process with another evidence store, gives one set of bytes; the PDF starts `%PDF-`, has a page per sheet and one for the order, each a4 in points; every export's receipt lays the same pieces. The book whose last card has low art leaves nothing at `out` and no file beside it, as PDF and as SVG, while the whole book's export leaves its file. Fails the base; a date or a random ID in a file; a partial file or a temporary name left behind |
| AC11 `#829.bc21281b` | The fold check on ten cards under 2 s; a 40-card book exports under 10 s | `ac11-budgets.test.ts`: BLOCKED and INCONCLUSIVE legs, below |
| AC12 `#829.73046235` | Screenshots at 0°, 90°, 180°, the sheets and a recording; one taste call, else INCONCLUSIVE | `ac12-taste.test.ts`: The taste call, below |

Tests of Scope and Fields lines no criterion reaches:

| Line | Test |
|---|---|
| `popup` is a canvas module; it owns `card` and `spread`, `glued` in constraint@1 and `dieline` in export.target@1 | `ac1-ac2-ac5-glued.test.ts`: `registry` and `registries`, as above |
| It can never: export a spread whose fold check hasn't passed | `ac10-file.test.ts`: `ridge` and `dart` are not exported and leave no file; their twin is |
| `spine_gap: mm = 2`, `caliper: mm = 0.25`, `sheet = a4`, `margin = 6`, `bleed = 3`, `dpi: 300`, `format = pdf` | `ac3-ac4`: the gap named is 2 when the spread leaves it out. `ac6-ac9`, `ac10`: the export that leaves them out writes a4 sheets with 6 mm margins and 3 mm of bleed, refuses art under 300 dpi, and writes a PDF |

### Wrong programs

The merge base fails every test (`BASE-FAILURE.txt`). After the work, the implementer plants the seven twins the
criteria name under `twins/<name>/lines.json` and lists them in `twins.json`; each is the work with one fault, reached
by no environment variable and no name the shipped program takes. Where the export's own fidelity check refuses a
twin's delivery first, the test fails at `the book's dieline export is exported:` with that refusal, which must name
the same thing.

| Criterion | Twin, in a sentence to plant from | The test that fails, and what its message names |
|---|---|---|
| AC1 `#829.e539d6e4` | `solver-turns-about-gutter`: `glued` poses each point of a parallel-fold card by turning it about the gutter with the page it lies over when the spread is flat | `ac1-ac2-ac5` "at 0°, 30°, 90°, 150° and 180° …": `the parallel-fold card against its closed form:` whose first line is `card tent: at 0° corner <k> (… on the flat card) is … mm from the closed form` |
| AC2 `#829.7334ad66` | `v-fold-as-parallel-fold`: `glued` solves a card whose glue lines meet at the gutter as a parallel fold | `ac1-ac2-ac5` "a V-fold whose fold lines meet the gutter at 60° …": `card vee: at <angle>° corner <k> … is … mm from the closed form` |
| AC3 `#829.fd21a57d` | `audit-checks-samples-only`: the fold check audits a spread at its sweep's samples and bounds nothing between them | `ac3-ac4` "two cards that pass through each other …": `the spread whose cards pass through each other between 81° and 84° is PASS, not FAIL` |
| AC6 `#829.982d5a96` | `writer-scales-pieces-to-fit`: the dieline writer scales the pieces until they fit one sheet | `ac6-ac9` "a three-spread book exports …": `the sheets against the book's cards:` whose first line is `sheet 1, piece <the first piece>: its cut outline is … mm from the card's outline at 1:1 (it spans … mm, the card … mm)` |
| AC7 `#829.aad43c12` | `writer-swaps-one-fold`: the writer marks one fold valley where its card says mountain, or mountain where it says valley | `ac6-ac9` "the reader rebuilds each piece …": `card <card>: the fold from (x, y) to (x, y) is marked <kind> on its sheet and folds as a <other kind> when the card stands between what it is glued to` |
| AC7 `#829.aad43c12` | `writer-drops-glue-label`: the writer leaves the label off one glue area | the same test: `sheet <n>, piece <card>: a glue area carries 0 glue labels, not one` |
| AC9 `#829.777e653f` | `writer-orders-card-before-base`: the order lists the cards as the document holds them | `ac6-ac9` "the order page and the receipt …": `the order lists step before tent, which it is glued to` |

Criteria 4, 5, 8, 10, 11 and 12 name no twin; the trace lane's mutants cover what the issue leaves to them.

## BLOCKED and INCONCLUSIVE legs

- **AC11's timings** read `INCONCLUSIVE:` with one debug reading and the load wherever `judgeLimit` doesn't pass a
  reference Mac at rest, and when the five release runs are neither all within a limit nor all over it by the
  margin. It never passes by skipping. On every machine it first requires the ten cards' fold check to PASS with a
  `timing.check_ms`, the 40-card book to export all 40 pieces with a `timing.wall`, and the task in `budgets.json`.
  The fold check's time is the row's `timing.check_ms` against 2,000 ms; the export's is the receipt's `timing.wall`
  against 10 s; five release runs after a warm-up, each a fresh process. The release build was not built for this job.
- **AC12** reads `INCONCLUSIVE:` until `TASTE.json` records a call on exactly this run's pictures.

## The taste call

`ac12-taste.test.ts` shows one spread with `tent`, a `camera@1` (orthographic, aimed at the origin from azimuth 30°
and elevation 35°, 0.9 m wide) and a `light.sun@1`, at 960 × 540. It asks `eval` with `pixels` for the frames at 0°,
90° and 180° and for 37 more, every 10° from 0° to 180° and back to 10°, exports the dieline as SVG, and writes
`target/acceptance/829/`: `spread-0.png`, `spread-90.png` and `spread-180.png`, each the PNG the evidence store
holds, byte for byte; `sheet-1.svg` and `order.svg`, the exported files, byte for byte; and `spread-opening.apng`,
the 37 frames as an animated PNG of those frames' own bytes. It prints each SHA-256. Before that it checks that the
frames are the document's size, that the three stills are three pictures and each recorded frame differs from the
one before, that the card takes one sheet, and that no other file of the suite asks for a picture or reads the call.
It then reads `tests/acceptance/829/TASTE.json`, the form `scripts/taste.mjs` reads: `{"issue": 829, "criterion":
"#829.73046235", "verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601, "maker": {"person": …} | {"agent":
{"model", "session"}}, "screenshots": {name → sha256 for the six files}, "note"?}`. No file, or a call on other
SHA-256s, is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly these passes. Attaching the pictures to the
PR and showing them in the session is the implementer's.

## Readings where the issue and the design leave a choice

- **`size`** is the open spread's, `[width, height]`: a page is half the width, and the closed spread's footprint is
  one page.
- **`pages`** are the IDs the spread gives its two pages, the left one first; no other item carries them, and a tab's
  `to` names one of them or a card.
- **The frame of every mm.** A page's points are written in the open spread's flat frame: origin at its top left
  corner, x to the right, y down, the gutter at x = width ÷ 2. A card's `outline`, `folds` and `tabs` are in the
  card's own flat frame, and a `glued` tab's `line` is in the frame of what it is glued to. In every fixture a card is
  drawn where it lies on the open spread at 180°, so all three frames are one, and each tab's `line` is, point for
  point, the fold along which that tab is hinged.
- **`path`** is a closed polygon written as its corners, `[[x, y], …]`, as `line` is its two ends and as the base's
  building outlines are; no fixture has a curve. Every fold line ends at two corners of its card's outline, so the
  outline's corners are where a folded card bends.
- **Tabs and fold kinds.** Each tab lies outside its glue line, away from the card's middle fold. Seen from the
  card's front, the face up at 180°, the fold at each glue line is a valley and the fold between them a mountain,
  which is how a card that stands up between its glue lines folds. `glued` reads no fold's kind.
- **`glued`** has no `owner`: `card` names it. The parallel fold: each point is a sum of a length along the left
  base and a length along the right base, from the line where the two meet; for two pages that line is the gutter,
  and for a page and a card's panel (`step`) it is the card's glue line. The V-fold: both glue lines at one angle to
  the gutter, the crease in the plane that halves the spread.
- **The angle** is a number at `params.angle` that a channel keys. No fixture drives it from a control or a stage.
- **"Evaluated corners"** are `geometry`'s rows, in mm though a scene's world is metres, since every popup field is
  mm. "Lies flat" is every corner within 0.01 mm of the page's plane.
- **The fold check** is the geometry audit with the spread's angle among its `sweeps`, keyed by the spread's ID,
  "samples every 10°" being 19 with both ends. It is asked with `scope: "scene"`, tolerances of 0.1 mm written in
  metres, so that a crossing 1 to 3 mm deep counts, and every spread and card declared floating, so that the scene
  audit's support rule, which no criterion here is about, decides nothing.
- **"Pass through each other"** is one card's sheet crossing the other's. Cards that lie on each other when the
  spread is closed or flat, or a tip tucked under another card, don't. The found `range` must lie within 80° to 85°
  and reach into 81° to 84°, where the cards do cross. **"Moved 4 mm along the gutter"** moves `ridge` away from
  `dart`'s apex; moved the other way it would cross for longer.
- **"How far it sticks out"** is the largest distance of a closed card's point past the page's edge; the fixture
  passes one edge only. **"The sum"** is the sum of `paper.caliper` over the spread's cards, each once; the fixture's
  two cards lie on each other when closed.
- **`INVALID`** is what a claim on the refused document reads; "naming the card" is the refusal's error; "doesn't
  play" is `play` answering anything but `played`.
- **Art** fills the bounding box of its card's outline, since `bleed` is the export's and a card is drawn without
  one; its dpi is its pixels over that box in inches, the lower of the two sides. The export extends it past the cut
  line. No `assets` entry and no license is written for it.
- **The reader reads the SVG form.** A reader that shares nothing with the writer can read paths and labels from an
  SVG with Node's built-ins; the PDF is held to its header, page count, page size, bytes and to the same receipt.
- **Marks** are told apart by `class` and must also differ in look; which dash is which is not held.
- **A glue label carries its glue line.** The sheets hold no page, so only the label can say where on a page a tab
  goes; without it the sheets alone refold a card only up to a slide along the gutter.
- **What the test-side refolder folds**: a card glued along two lines, on two pages or on a page and a parallel
  fold, as a parallel fold when its three folds are parallel (the gutter read off them) and as a V-fold when its glue
  lines meet on its middle fold; a fold's mark must be a valley at a glue line and a mountain between.
- **`at`** is a point of the sheet on its piece, within the piece's outline grown by the bleed; **`rotation`** is a
  quarter turn in either sense. No more is held, since the issue says only `[mm, mm]`.
- **"Stopped part way"** is the export that fails at the book's last card for art under 300 dpi; no call stops a
  writer in mid-file.
- **"Compared with the merge base"** is the perf lane's and the budget window's, through the task.

## Not asserted, since no criterion says so and the design gives no value

A control or a stage driving the angle; `back` art and the back of a sheet; `sheet: letter` or a custom size, and
`margin`, `bleed` and `dpi` other than their defaults; curved outlines; a card glued to a V-fold or to two cards; a
V-fold whose lines meet the gutter at two angles; the interval forms behind the bound, estimates and refusals of a
range the bound can't settle; the audit's `fix`; any code of a refusal; which dash, color or fill a mark has, and the
size and face of a label; how pieces are packed beyond not overlapping and staying inside the margins; where on the
sheet `at` is measured from; the PDF's paths, marks and labels; the text of the order page beyond each line's card;
the product's own fidelity check and its reader's name, beyond not being its writer; the pixels of anything
(criterion 12: no criterion reads a picture); the cost of `glued` per frame and the constraint kit's verdict on it;
binding spreads into a book block, pull tabs and the other mechanisms the issue leaves out.

## What the implementer adds outside this folder

- The feature, in the crates.
- The task `popup-fold-and-dieline` in `benchmarks/budgets.json`, as above, with whatever its command needs.
- After the work: `tests/acceptance/829/twins/<name>/lines.json` and `tests/acceptance/829/twins.json`, and after
  the taste call `tests/acceptance/829/TASTE.json`. Nothing in `scripts/lanes-lists.mjs`: `lane.json` says how the
  folder runs.
