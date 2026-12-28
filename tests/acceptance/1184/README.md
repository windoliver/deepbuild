# Acceptance tests for #1184: a reading lens for text on 3D surfaces

Written first, blind, from issue #1184 (its opening paragraph, its `Runs on:` line, every line of its Scope, its three
Fields lines with "It can never", its seven acceptance criteria, its Proof line and Not in scope), the five design
sections it links and those they lean on, the epic #310 and the six issues it depends on (#298, #506, #1174, #407,
#383, #421), and base commit `91f756592` ("Merge pull request #4049 …", main), by a job that never saw an
implementation: no other worktree, branch, pull request, session or note for this issue was read. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

Lean: one file per criterion, one test per sentence a criterion makes, and one file, `fields.test.ts`, for the Scope
and Fields lines no criterion reaches that the issue or the design gives a value for.

**The base run.** Every test fails at the base at an assertion of its own, 16 of 16, and none passes there
(`BASE-FAILURE.txt`). The suite was written and type-checked before the base's binaries were built, then probed and
run against them: the caller built `deep-gpu` and `deep-show` in `<checkout>/target/`, and this job started no cargo
build. The probes changed three things: the book's halves became `display@1` items, since `deep-show`'s check
refuses the item anchors the first draft named the page's face by; the golden's 3D frame is read through
`render_back`, since `eval`'s picture of a 3D document holds its 2D items alone; and the taste run's panel took the
view's 16:9 shape inside the reference window.

## What was read

- The issue as saved (title, labels, body; no comments, no Oracle line), with each criterion's ID computed from the
  body as `scripts/proof-change.mjs`'s `criterionId` does; #310, #298, #506, #1174, #407, #383 and #421 for the words
  #1184 leans on.
- `docs/canvas-primitives.md`: Text `text@1` (its fields; the lens's three sentences at the end of its Semantics;
  "the shaped run is the only source for layout, hit tests, fit checks and drawing"; `list`: "each line after `\n` an
  item; `#line:n` anchors as code's"; "the item's line height alone spaces its lines"), Text `text@1`: code (its
  read-only anchors), keyed copy and entries; Overlay; Film audit; The closed function list (its View row and the
  Driver's `match.me`, "0 for none"); Scope and input classes; Units and axes; The path grammar; ID and sub-address;
  Inset ("It can never … shrink text below the look's minimum"); Vector and formula `vector@1`; Look `look@1` (`type:
  {title, body, small}`, "Nothing draws under 10 pt"); Control (targets join the Tab order "in reading order"); Driver;
  The cost model and its budget class table; One word per idea (inset, replica, snapshot).
- `docs/technical-design.md`: Wrong programs, Dogfooding, Criteria to tests, Criteria in a checked shape; the trusted
  ring's question card. `docs/parallel-proof.md`: 5 (binaries for tests), 7 (a suite's own lane file), 12a (budget
  windows and the reading rule for "in the local preflight"). `docs/adr/0001`. `AGENTS.md`, `CONTRIBUTING.md`,
  `GLOSSARY.md`.
- At the base, for call shapes and conventions only: `crates/deep-canvas-scene3d/src/inset.rs` (an inset's `content`
  as a 2D document in texels from the window's top left; a face named `ID#part`; the window 0.1 mm proud of its
  face), `builders.rs` (`display@1`: its `screen` part 0.1 mm proud of half its 0.04 m depth), `crates/deep-canvas-marks/src/scene.rs` and `lines.rs` (a text's `box.w`, `line_height`, `list`, `runs`,
  `#line:n`), `crates/deep-text/fonts/JetBrainsMono-Regular.ttf` (every glyph advances 600 of 1,000 units),
  `crates/deep-canvas-marks/looks/clean.json` (`type`: 15, 13 and 11 px), `crates/deep-canvas/src/scope.rs` (Tab
  stops, `state.focus`, `state.hover`, Escape, a key event's `cmd` and `alt`), `crates/deep-show/src/main.rs`,
  `input.rs`, `picks.rs`, `over3d.rs`, `frames.rs` (the scenario; `input`'s `mods`; `view`'s reply; `eval`'s `pixels`
  and `paths`), `crates/deep-show/src/film_audit.rs` and `crates/deep-canvas/src/film_audit.rs` (what the audit reads
  of a frame; `Readable`; `film.hold_short`), `crates/deep-canvas-motion/src/view.rs` (`hover_at` in a driver's
  `expr`), `crates/deep-gpu-layer/src/view3d.rs` and `view3d/parse.rs` (`viewer: [{frame, pointer}]`, `timings`,
  `pixel_hash`), `scripts/benchmark.mjs` (`judgeLimit`, `validateBudgets`, the reference Macs), `scripts/taste.mjs`,
  `scripts/proof-change.mjs` (how a test's name is read), `scripts/proof-runs.mjs` (`twinOverlay`),
  `scripts/lanes-lists.mjs`, `benchmarks/budgets.json`, and the suites `298/`, `506/`, `506-redraft-ac5/`, `539/`,
  `383/`, `407/`, `1174/`, `419/`, `379/`, `463/`, `3033/`, `548/`, `1215/`, `2014/` and `228/`.

Code was read only to learn the surface. Every expected value comes from the issue, the design and the fixture's own
numbers, worked out in `page.ts`.

## What the base already does, which these tests don't credit

From probes of the base's two binaries:

- `deep_show` presents the book, and the panel's `view`, `render_back`, `export` and the app's window draw it: the
  page's text sets on 8 rows, the lesson on 3, where `page.ts` puts them. The check doesn't read an inset's content
  entries, so `reading` and `lens` on the text are presented with no issue and change nothing.
- `view` answers `{snapshot}` and no `lens`. Tab, Shift-Tab and Escape leave `state.focus` null: the document holds
  no Tab stop. A key event's `mods` is parsed and `shift` in it ignored.
- The film audit reads no text in an inset: the page's row is PASS with no issue, with `reading` or without. So at
  the base the page doesn't fail the readable rule, where the issue expects that it does.
- A driver whose `expr` holds `text_at(page)` is refused, `ref_unresolved` at `drivers/spot/expr`; the same document
  with `hover_at` is presented, and `eval`'s `paths` reads its probe.
- A logic read of `drivers/spot`, or of `text_at(page)`, is refused already, `logic_refused` naming `brain`, for
  naming no control or logic item. The logic tests don't credit it: each first asks that the same piece, its logic
  item reading nothing, is presented, which the base can't do.
- `eval` with `pixels` draws a 3D document's 2D items alone; `render_back` of the revision at t = 0 is the 3D frame,
  byte for byte the panel's first view.
- `view3d` takes `viewer: [{frame, pointer}]` and draws nothing for it; each frame reports `pixel_hash`, and with
  `timings`, `gpu_ms` and `cpu_ms`.
- `benchmarks/budgets.json` holds no task for the lens.

## Run

```sh
export PATH="/opt/homebrew/opt/rustup/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1184 --no-file-parallelism --testTimeout=3600000 <file>
node node_modules/typescript/bin/tsc -p tests/acceptance/1184/tsconfig.json
```

Each file builds what it drives once, in `beforeAll` (#506's `useBins`): `cargo build --locked --bin deep-show
--no-default-features --features full` (every file but `ac6-budget.test.ts`) or `cargo build --locked --bin deep-gpu`
(`ac6-budget.test.ts`), debug, `CARGO_TARGET_DIR` honored, and copies the binary into a temporary folder. Each file
keeps its evidence stores, exports and pictures in a temporary folder of its own, deleted after it; processes are
started by `spawnSync` and stopped only by their own timeout. `ac7-taste.test.ts` writes its five pictures to
`target/acceptance/1184/` and keeps them. `ac6-budget.test.ts` also builds the release `deep-gpu`, but only on a
machine where the lane can judge a timing. A run with `--root` leaves the runner's cache in
`tests/acceptance/1184/node_modules/.vite`; delete it. The folder runs alone and `ac6-budget.test.ts` is a timed file
(`lane.json`). At the base the eight files end in 6 to 12 s each, 66 s together, on a machine at a load of 45.

Imports: Node built-ins and the test runner; `../506/helpers.ts` (the builds, `deep-show run` and `deep-gpu run`, the
evidence store, PNG reading, the pinhole the fixture's own is held to) and `../424/helpers.ts` (the plain physical
look `deep-gpu` draws with), as #298's suite imports them; `scripts/benchmark.mjs` as the lane's own judge.

Gates, none of them a pass: no cargo is `BLOCKED:`; a test that draws fails `INCONCLUSIVE:` off macOS and wherever a
reply says `unsupported_platform` (the issue's `Runs on:` line: the lens draws in the app's 3D renderer); the timing
is `INCONCLUSIVE:` off a reference Mac at rest; the taste test is `INCONCLUSIVE:` until its call is recorded.

## The surface under test

No new binary, no new subcommand and no new call. The lens is driven where the base already drives a pointer, keys, a
live view, a golden, an export and the film audit: `deep-show run` (the replica: one JSON scenario on stdin, one
answer line, one reply per call, on the scope's virtual clock) and `deep-show screen`; and, for frame times alone,
`deep-gpu run`'s `view3d`. **Each name marked *(chosen)* is this job's, the least its criterion needs; the
implementer builds exactly these, or a dispute goes to a blind redraft.** Frame px run from the frame's top left
corner, x right, y down; a panel whose rect is the document's size shows it 1:1, so a panel point is a frame point.

### Documents

| What | As the tests write it | Source |
|---|---|---|
| The text item | an entry of an `inset@1`'s `content`: `content: {page: {kind: "text@1", order, params, at: {pos}}}` | Inset (#506's form); Readings: a text item on a 3D surface |
| Its ID | the entry's ID, written bare: `page`; the fixtures keep it unique in the document *(chosen)* | Inset: `content: {ID → …}` |
| `reading` | `params.reading: "lens"` or `"none"`; absent is `none` | Fields |
| `lens` | `params.lens: {zoom, radius, card_size}`, each optional: `{"zoom": 3, "radius": 48, "card_size": 16}` | Fields |
| A block | each line of the text's source after `\n`; a paragraph, a list item, a heading and a formula are each one such line *(chosen)* | Readings: a block |
| A block's ID | `<item ID>#line:<n>`, n from 1 in source order: `page#line:3` *(chosen)* | Text: `#line:n`; ID and sub-address |
| A block's source bytes | the UTF-8 bytes of its line, without the `\n` | Scope: "from the same source bytes" |
| `text_at` in a driver | in `expr`, the item's ID bare, as `hover_at` takes one: `"200 + 40 * text_at(page)"`. A number: n over the block `page#line:n`; with no block open, one finite number that is no block's (which one isn't pinned) *(chosen)* | Fields; The closed function list |
| `text_at` in a logic read | `reads` entries `"drivers/<driver ID>"`, the path that driver writes (`"items/probe/at/pos/0"`) and `"text_at(page)"`: each refused *(the three spellings #298's suite holds for `hover_at`)* | Scope; Fields |

### `deep-show run`

| Call | What the tests send | What they read | New or existing |
|---|---|---|---|
| `deep_show` | `{session, doc, document, include: ["issues"], at}` | `outcome` (`presented`, `refused`), `issues` (`severity`, `ids`, `path`, own fields) | existing |
| `scope` | `{panel, at}` | `state.rect`, **`state.focus`** | existing; a block's ID as the focus *(chosen)* |
| `input` | `{panel, at, event}`: `{type: "move", pos: [x, y]}`; `{type: "key", key: "Tab"}`; **`{type: "key", key: "Tab", mods: ["shift"]}`**; `{type: "key", key: "Escape"}` | nothing | existing; `shift` in a key's `mods` *(chosen: the base's `mods` list, which a press already reads `shift` from)* |
| `view` | `{panel, at}` | `snapshot.sha256` (the panel's live view, a 1920 × 1080 PNG in the evidence store, the lens and the card drawn in it) and **`lens`** | existing; `lens` *(chosen)* |
| `eval` | `{doc, t: 0, pixels: true, paths?, at}` | `outcome: "evaluated"`, `snapshots[0].sha256`, `values`; a `lens` member, where the reply holds one, is `null` | existing |
| `render_back` | `{session, doc, t: 0, rev: 1, at}` | `snapshots[0].sha256`: the revision's own 3D frame, which `eval`'s picture leaves out at the base | existing |
| `export` | `{doc, out, video: {codec: "png_seq"}, frame_rate: [2, 1], at}` | `outcome: "exported"`, the PNGs in `out` | existing |
| `verdict` | `{claim}`, the claim's one requirement `{id, check: {kind: "film.audit", readable?: {min_size}}}`, its deliverable a document stored in the scenario | `result`, `requirements[].{id, result, issues, lens}` | existing; the row's **`lens`** and the issue's **`size`** *(chosen)* |
| `deep-show screen` | the scenario with `window: [1512, 982]`, `display`, `out`, `t`, `scale` | `ok`, the PNG at `out` | existing (#1162) |

**`view`'s `lens`** *(chosen)*: the lens the frame draws, as evaluated data beside its picture; `null` while no block
is open.

```json
{"snapshot": {"sha256": "…", "w": 1920, "h": 1080},
 "lens": {"item": "page", "block": "page#line:2", "at": [953.41, 414.59], "radius": 72, "zoom": 2,
          "card": {"text": "Water at the base of a kettle … one steady tone.", "size": 11, "box": [1040, 372, 420, 84]}}}
```

`item` is the text item's ID and `block` the open block's; `at` the lens's middle in frame px, the pointer's place
while the pointer opened it (not asserted where focus opened it); `radius` px and `zoom` as the item's `lens` gives
them or their defaults; `card.text` the string the card shows; `card.size` the px its text is set at; `card.box` the
card's `[x, y, w, h]` in frame px. The picture shows what the row says: inside `card.box` and inside the disc the
frame differs from the frame before.

**`state.focus`** *(chosen)*: while Tab or Shift-Tab has put the focus on a block, the block's ID (`"page#line:4"`),
as a row's ID is the focus of a pick control's rows (#539).

**The film audit's row** (`verdict`): for a text in an inset that fails the readable rule with no lens, an error with
`check: "film.audit"`, the item's ID in `ids` and its size on the frame, px, as `size` on the issue or in its
`actual` *(chosen: `size`; no code is pinned)*: `{"check": "film.audit", "code": "…", "severity": "error", "ids":
["page"], "size": 4.5, …}`. For an item read through its lens, the row holds `lens` *(chosen)*, one entry an item
with the blocks whose cards the audit read, in reading order: `"lens": [{"item": "page", "blocks": ["page#line:1", …,
"page#line:6"]}]`. A card that fails the readable rule fails the row with an error whose `ids` hold the item or the
block.

### `deep-gpu run`

`view3d` as the base has it: `{call: "view3d", doc, look, size, fps, frames, targets: ["final"], capture, timings,
viewer}`, each frame's `pixel_hash`, and with `timings: true` its `gpu_ms` and `cpu_ms`. `viewer: [{frame: 0,
pointer: [x, y]}]` is the base's viewer-only input (#419): the pointer at view px. No field is added. *(chosen)* A
`view3d` frame whose `viewer` pointer lies over a block of a text with `reading: lens` draws the lens and the card,
as the panel's live view does. The second way of placing a pointer has one reason: only `deep-gpu` reports a frame's
GPU and CPU time, which criterion 6 reads.

### Outside the binaries *(chosen)*

- `benchmarks/budgets.json`: a task `{"id": "canvas-reading-lens", "command": ["node", "benchmarks/canvas.mjs",
  "reading-lens"], "margin": 0.5, "limits": {}, "targets": {"lens_gpu_ms": 0.3, "lens_cpu_ms": 0.2},
  "initialReason": "… #1184 …", "criteria": ["#1184.87533a37"]}`, which `validateBudgets` accepts against the merge
  base's file. What the mode prints is the implementer's, as the lane needs it.
- `tests/acceptance/1184/TASTE.json`, after the pictures are judged (The taste call).
- `tests/acceptance/1184/twins/<name>/lines.json` and `twins.json`, after the work (Wrong programs).

## Fixtures (`page.ts`)

One scene document, `bookDocument`, drawn by `deep-show` in the shipped clean look: 1920 × 1080, `safe: 48`, budget
class showpiece.

- **The desk**: a box 1.6 × 0.04 × 0.9 m, its top at y = 0. **The book**: its two halves, `book-left` and
  `book-right`, each a `display@1` of 0.22 × 0.30 m with a 0.01 m bezel, 0.04 m thick, lying on the desk face up
  (`rot: [-90, 0, 0]`: the screen's x is the world's x and its y points away from the camera), side by side at
  x = −0.11 and 0.11 m. A display's `screen` part is #506's: 0.20 × 0.28 m, 0.1 mm proud of its body.
- **The page**: the inset `leaf` on `book-right#screen`, 0.2 × 0.28 m at 3,200 texels a metre, so 640 × 896 texels,
  its middle at (0.11, 0.0402, 0) m (a window stands 0.1 mm proud of its face). Its content: `paper`, a
  ground-colored rect over the whole page; `rule`, an accent-colored margin rule over texels x 20 to 44, y 48 to 228;
  and `page`, the text item. The left page, `verso`, on `book-left#screen`, holds paper and a plate. Texel (u, v) of
  the page lies at the world point (0.01 + u ÷ 3200, 0.0402, −0.14 + v ÷ 3200) m: u runs right and v toward the
  camera.
- **The camera**: at the page's middle plus 1.2 m × (0, sin 35°, cos 35°) = (0.11, 0.7285, 0.9830) m, aimed at the
  page's middle, `fov: 40` across the frame's wider side (focal length 960 ÷ tan 20° = 2,637.6 px). The page's corners
  project to (759.4, 378.9), (1160.6, 378.9), (1203.0, 735.1) and (717.0, 735.1) px.
- **The text**: `font: "mono"`, `size: 13`, `line_height: 17`, `box: {w: 518.7, h: 170}`, `list: {marker: "none",
  indent: 0}`, ink on paper, at texel (64, 64). The mono face advances 0.6 em a glyph, 7.8 texels, so the box wraps at
  66 columns. Six lines of printable ASCII with no digit, 268 graphemes without white space:

| Block | What it is | Source | Rows (columns) | v | Middle on the frame |
|---|---|---|---|---|---|
| `page#line:1` | the heading | `Why a kettle sings` | 1 (18) | 64 to 81 | (841.84, 403.03) |
| `page#line:2` | the lesson | `Water at the base of a kettle turns to vapor first. The bubbles rise into cooler water and collapse, and each collapse taps the metal wall. Many taps a second blend into one steady tone.` | 3 (63, 63, 58) | 81 to 132 | (953.41, 414.59) |
| `page#line:3` | a key word | `vapor: water as a gas` | 1 (21) | 132 to 149 | (847.78, 426.31) |
| `page#line:4` | a key word | `pitch: how high a tone sounds` | 1 (29) | 149 to 166 | (867.57, 432.23) |
| `page#line:5` | the formula | `pitch = taps / time` | 1 (19) | 166 to 183 | (841.95, 438.19) |
| `page#line:6` | the question to predict | `Predict: does the tone rise or fall as the water heats?` | 1 (55) | 183 to 200 | (932.97, 444.19) |

  The lesson's rows are broken greedily at spaces: each leaves 3 columns spare and the next word overshoots by 2 or
  more, so no break hangs on a rounding. On the frame a texel of the text is 0.63 to 0.65 px across and 0.34 to
  0.36 px down the page: the 13 texel text is 8.3 to 8.5 px by its width and 4.4 to 4.6 px by its height, under the
  look's 11 px minimum either way, and a row is about 5.9 px tall.
- **The line across the page** (criterion 4): from texel (70, 54) to (100, 210), a straight line on the frame from
  (802.2, 399.2) to (816.0, 450.1) px. Its 20 points: 3 texels (about 1 px) above and below each of the seven edges
  of the line boxes down the page (v = 64, 81, 132, 149, 166, 183, 200), the middles of the heading's row, of the
  lesson's three rows and of the question's row, and one 8 texels below the text. Expected: none, then
  `page#line:1` × 3, `page#line:2` × 5, `page#line:3` × 2, `page#line:4` × 2, `page#line:5` × 2, `page#line:6` × 3,
  then none × 2.
- **The lens probe** (`fields.test.ts`): the pointer at texel (70, 106.5), the start of the lesson's middle row, at
  (799.94, 414.59) px. The margin rule's middle lies 24.3 px left of it and shows 48.7 px left through a lens of zoom
  2; the rule 6 texels inside its edge shows 56.3 px left; the blank paper between the rule and the text shows 20.5 px
  left, where the frame without a lens shows the rule.
- **The driver and its probe** (criterion 5): `probe`, an accent-colored 8 px square of the document's 2D items at
  y = 1056 px, inside the bottom safe margin where no card may lie; the driver `spot` writes its x: `200 + 40 *
  text_at(page)`. Over block n it draws at x = 200 + 40 n. **The logic item** `brain`: a 107-byte WebAssembly program
  written out in `page.ts` (it counts its steps and reads nothing), with `reads` as each test gives them.
- **The audited documents** (criterion 1): the book with a 24 s span at 10 frames a second, since a hold needs
  1.5 s + 268 ÷ 15 = 19.4 s for the page's graphemes.
- **The document the budget reads** (criterion 6): the book with `reading: lens`, `lens: {zoom: 2, radius: 72,
  card_size: 13}` and a pencil that slides 0.15 m along the desk in front of the book over 12 s, so every frame draws another picture; class showpiece,
  1920 × 1080, 30 frames a second, in #424's plain physical look with a light ground and an accent.

Each test first checks the fixture's own numbers (`fixtureHolds`) and shows each judge failing planted rows
(`judgesFailPlanted`) before it asks a binary. Tests that read a picture first hold the drawn book to the fixture
(`pageIsDrawnFailures`): paper inside each edge of the page's projected outline and none outside it, the margin rule
where the layout puts it, ink on each of the 8 rows and none on the row under them, so a wrong fixture fails as a
fixture and a program that draws nothing fails.

## Criteria to tests

A criterion's ID is the first 8 hex digits of the SHA-256 of its text (`scripts/proof-change.mjs`). Each `describe`
and test title starts `AC<n> #1184.<id>`; a test of a Scope or Fields line is titled by that line.

| ID | Criterion (short) | Tests: what each asserts, and what fails it |
|---|---|---|
| AC1 `#1184.826d7a19` | The page fails the readable rule without a lens, naming the item and its size; with the lens, pointing at each block's center opens its card and every card passes; the audit records the item as read through its lens | `ac1-readable.test.ts` (3). (1) The audit of the page with no `reading`: the row is FAIL with a `film.audit` error whose `ids` hold `page` and whose `size` is from 3.96 to 9.31 px, under the look's 11. (2) Live: no card before the pointer comes; the pointer at each block's middle opens that block's card, the lens over the pointer; each card's text is set at 11 px or more inside the safe area; inside the card's box and the lens's disc the frame differs from the frame before, and the card holds dark and light pixels 80 codes apart. (3) The audit of the page with `reading: lens`: PASS with no error or warning, the row's `lens` recording `page` with its 6 blocks in reading order; the same page under `readable.min_size` 16 px, which its 11 px cards don't reach: FAIL, an error naming `page` or a block of it; with `lens.card_size` 20 px under the same input: PASS, recorded. Fails the base; an audit that never reads the cards; a card for another block; a card under the minimum or across the safe area's edge; a row that says a card is open and a frame that draws none |
| AC2 `#1184.44f94b34` | Each card's text equals its block's source bytes; a card that shows the first block for every block fails, naming the block | `ac2-source-bytes.test.ts` (1): the pointer at each block's middle; the UTF-8 bytes of `card.text` equal the block's line, byte for byte. Each failure names the block and the byte where they part. Fails the base; the issue's planted card; a card that trims, joins rows with `\n`, or normalizes |
| AC3 `#1184.2a77c9d1` | Tab reaches all 6 blocks in reading order and Shift-Tab returns through them, with the card on each; a lens with no keyboard path fails, naming the item | `ac3-keyboard.test.ts` (1 and one Scope test). A first run finds how many Tabs reach `page#line:1` (1 or 2). Then: no card before any key; after each of 6 Tabs `state.focus` is the next block in source order and the view's `lens.block` is that block; after each of 5 Shift-Tabs the block before, with its card. Fails the base; the issue's planted lens (`… the item page has no keyboard path`); blocks out of order; a card that stays on one block; a focus that moves with no card |
| AC4 `#1184.f3dda741` | Crossing a block's edge opens the next block's card on the first frame the pointer's center lies in it, by the line boxes, at 20 points along a line across the page | `ac4-edges.test.ts` (1): the pointer moved to each of the 20 points in turn, and the view asked on the first frame after each move: the card is the block whose line boxes hold the point, the lens over the pointer, and no card above the heading or below the question. Fails the base; a card chosen by the pointer's place on the frame; a card one frame late; rows taken for blocks (the lesson's three rows are one block); a card that stays open off the text |
| AC5 `#1184.ca0139f9` | A logic item whose read names a driver over `text_at` is refused at check, naming the item; the piece's golden and export show no lens and no card | `ac5-viewer-class.test.ts` (2, and one Scope and one Fields test). (1) The book with the driver `spot` and a logic item that reads nothing is presented with no error; reading `drivers/spot`, and reading `items/probe/at/pos/0`, each is refused with an error naming `brain`. (2) With the pointer over `page#line:5` and its card open live (checked by its row and its pixels), the golden (`eval`'s picture and `render_back`'s 3D frame) and every frame of the export equal, within 2 codes at every pixel above the probe's strip, the same picture of the same page with no `reading`; the golden's reply holds no open lens. Fails the base; a check that lets logic read the driver; an export or a golden that keeps the live lens; a lens drawn where no block is open |
| AC6 `#1184.87533a37` | On the reference Mac the lens and its card add under 0.3 ms GPU and 0.2 ms CPU a frame to the showpiece class | `ac6-budget.test.ts` (2). (1) Anywhere: the task `canvas-reading-lens` in `budgets.json`, valid against the merge base. (2) With a GPU: the frame with the pointer over the lesson differs from the frame with no pointer inside the lens's disc, and the frame with the pointer off the page is the frame with no pointer, hash for hash; then one reading on the debug build (300 timed frames a side after 30 warm ones, the difference of the sides' median `gpu_ms` and `cpu_ms`); then, only on a reference Mac at rest, five release runs after a warm-up, judged by `judgeLimit` against 0.3 and 0.2. Fails the base; no task; a lens drawn in a frame where no block is open; a lens over budget |
| AC7 `#1184.f85491e7` | Four screenshots and a recording from the app at the reference window; one taste call, else INCONCLUSIVE | `ac7-taste.test.ts` (1): The taste call, below |

Tests of Scope and Fields lines no criterion reaches, each holding a value the issue or the design gives:

| Line | Test |
|---|---|
| Scope: "Esc closes it" | `ac3-keyboard.test.ts`: with the focus back on `page#line:1` and its card open, Escape; the next view has no card |
| Scope: `text_at(id)` returns the block under the pointer, or none; viewer class: drivers read it; goldens, exports and checks read it as none | `ac5-viewer-class.test.ts`: live, the probe shows at block 3's slot with the pointer over `page#line:3`, at block 5's over `page#line:5`, and at no block's slot before the pointer comes and with it off the page; the golden evaluates the driver's target as a number that is no block's, and the golden's two pictures and every exported frame show the probe at no block's slot |
| Fields: It can never let logic read which block is open | `ac5-viewer-class.test.ts`: a logic item whose read is `text_at(page)` is refused, naming `brain`, beside the same piece reading nothing, presented |
| Scope: a lens draws over the pointer and magnifies the frame under it by `zoom`; the card beside the lens | `fields.test.ts`: at three points inside the lens the live frame shows what the frame without a lens shows half as far from the pointer (the rule's color 48.7 and 56.3 px left, the paper's 20.5 px left, each more than 40 codes from what the plain frame shows there); 108 px from the pointer, clear of the card, the frame is unchanged; the card's box lies outside the lens's disc |
| Fields: `reading: none \| lens = none`; `lens {zoom = 2, radius = 72, card_size = look minimum}` | `fields.test.ts`: under one pointer at the lesson's middle, the page with `reading: lens` and no `lens` reports zoom 2, radius 72 and its card's text at 11 px; with `lens: {zoom: 3, radius: 48, card_size: 16}` those three; with `reading: "none"`, and with no `reading`, no card |
| It can never: open a card for a block the pointer isn't over or focus hasn't reached | `ac1`, `ac3`, `ac4`: no card before any pointer or key; none at the three sampled points off the text; `ac5`: none with the pointer off the page |

### Wrong programs

The merge base fails every test of new behavior (`BASE-FAILURE.txt`). After the work, the implementer plants one twin
a criterion under `twins/<name>/lines.json` and lists them in `twins.json`; each is the work with one fault, reached
by no environment variable and no name the shipped program takes:

| Criterion | Twin, in a sentence to plant from | The test that fails, and what its message names |
|---|---|---|
| AC1 `#1184.826d7a19` | `audit-never-reads-cards`: the film audit records every text with `reading: lens` as read through its lens and passes it, without laying out a card | `ac1` "the film audit records …": `the film audit of the same page under readable.min_size 16 px, which its 11 px cards don't reach is PASS, not FAIL` |
| AC2 `#1184.44f94b34` | `card-shows-first-block` (the issue's): every card shows the text of the item's first block | `ac2`: `… the card of page#line:2 shows 18 bytes, "Why a kettle sings", not the block's 186 source bytes, …; they part at byte 1`, and the same for blocks 3 to 6 |
| AC3 `#1184.2a77c9d1` | `lens-without-keyboard-path` (the issue's): a text's blocks are no Tab stops | `ac3`: `Tab from the page reaches its first block, page#line:1, within 2 presses …: the item page has no keyboard path`. Where the work's reachability check runs in the audit, `ac1`'s third test fails too, its message holding that check's error and the item |
| AC4 `#1184.f3dda741` | `card-by-frame-share`: the block under the pointer is found from the pointer's share of the page's box on the frame, with no division by depth | `ac4`: `sample 2 of 20, the pointer at (802.78, 401.18) px, (72.5, 67.0) texels on the page, 3 texels below the line boxes' edge at v = 64: no card is open, want the card of page#line:1`, and 14 more of the 20 |
| AC5 `#1184.ca0139f9` | `export-keeps-live-lens`: an export's frames evaluate `text_at` as the panel's live pointer | `ac5` "golden and export": `export frame 0 of the piece differs from the same frame of the same page with no lens at … pixels …; … of them lie where the live view drew the lens and the card of page#line:5: export frame 0 of the piece shows a lens or a card of the item page` |
| AC6 `#1184.87533a37` | `lens-drawn-with-no-block-open`: the lens draws wherever the pointer is over the frame | `ac6` test 2: `a frame with no block open, the pointer off the page, draws no lens and no card: it is the frame with no pointer` |

## BLOCKED and INCONCLUSIVE legs

- **Every test that draws** (`ac1` test 2, `ac2`, `ac3`, `ac4`, `ac5` tests 2 and 3, `ac6` test 2, `ac7`, `fields`)
  reads `INCONCLUSIVE:` off macOS and where a reply says `unsupported_platform`. A Mac with a Metal device unblocks
  it. The audits (`ac1` tests 1 and 3), the logic checks (`ac5` tests 1 and 4) and the task (`ac6` test 1) run
  anywhere.
- **AC6's timing** reads `INCONCLUSIVE:` with its one debug reading and the load wherever `judgeLimit` doesn't pass a
  reference Mac at rest (one of the four reference models, on mains power, Low Power Mode off, thermal state nominal,
  the one-minute load at most the core count), and when the five release runs are neither all within a limit nor all
  over it by the margin. It never passes by skipping. The criterion's verdict is the budget window's, on the task
  (`docs/parallel-proof.md`, 12a).
- **AC7** reads `INCONCLUSIVE:` until `TASTE.json` records a call on exactly this run's pictures.
- No cargo on the machine is `BLOCKED:`.

## The taste call

`ac7-taste.test.ts` shows the book in the reference window, 1512 × 982 points, in a panel of 1504 × 846 px at its
top left corner: the view's own 16:9 shape, so the view fills the panel and the pinhole of that size puts each block
where the window draws it. It first checks by replies, never by a picture, what the pictures will show: the views'
`lens.block` with the pointer over the lesson, the formula and the question, and how many Tabs reach
`page#line:1`. Then `deep-show screen` draws the app's window: at 2× with the pointer over the lesson
(`lens-over-paragraph.png`), over the formula (`lens-over-equation.png`), over the question
(`lens-over-question.png`) and after those Tabs (`card-reached-by-tab.png`), and at 1× with the pointer at each of 12
points down the line across the page, moved unchanged into `pointer-down-the-page.apng` at 4 frames a second. It
writes the five files to `target/acceptance/1184/`, prints each SHA-256, checks that no other file of the suite draws
the window or reads the call, and reads `tests/acceptance/1184/TASTE.json`, the form `scripts/taste.mjs` reads:
`{"issue": 1184, "criterion": "#1184.f85491e7", "verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601,
"maker": {"person": …} | {"agent": {"model", "session"}}, "screenshots": {name → sha256 for the five files},
"note"?}`. No file, or a call on other SHA-256s, is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly these
passes. Attaching the pictures to the PR and showing them in the session is the implementer's. This job writes no
`TASTE.json`.

## Readings where the issue and the design leave a choice

- **"A text item on a 3D surface"** is a `text@1` written as an entry of an `inset@1`'s `content` on a part's face.
  The Fields line says `text@1`, the 2D kind, and the Scope finds a block "through the surface's projection and the
  text's line boxes", which only a text laid out in a face has. A `mark.text@1` label is another kind, one shaped line
  that faces the camera, and a frame over the scene (`overlay.frame@1`) draws in frame px, where the readable rule
  already holds its text.
- **A block** is each line of the text's source after `\n`: what the design calls a list's item and anchors as
  `#line:n`, and what the shaper shapes as a paragraph. The page is written as a `list` with no marker and no indent,
  so each of its lines is an item by the design's own words. No field of `text@1` marks a heading or a formula, so
  each is a line told by its words. An empty line, and a text with markers, aren't in the fixture.
- **A block's ID** is `<item>#line:<n>`, n from 1 in source order, the anchor the design gives a list's item. "Stable"
  is read as stable for one source: a line inserted above renumbers those below, as it does the anchors. One spelling
  holds everywhere: `lens.block`, `state.focus`, the audit's record, and the number n a driver reads.
- **What a driver reads of `text_at`.** Expressions are numeric, so over the block `page#line:n` it reads n. The
  number for none isn't pinned (the design has `match.me`'s 0 and `hover_at`'s −1 to go by): the tests hold only that
  it is one finite number, no block's.
- **"At 35° to the view"** is the angle between the line of sight to the page's middle and the page's plane, as a
  line meets a plane; **"1.2 m from the camera"** is from the camera's eye to the page's middle. A page whose normal
  is 35° from the line of sight is the other reading; it foreshortens less, and the text would still be under the
  minimum.
- **"Naming the item and its size."** The item is named by its ID in the error's `ids`. Its size is read as the px its
  text is set at as the frame shows it: any number from 0.9 × its smallest height on the frame (3.96 px) to 1.1 × its
  largest width-wise size (9.31 px) passes, so a size measured across the text and one measured down the foreshortened
  page both do, and the 13 of its own texels doesn't. No issue code is pinned.
- **"Fails the readable rule"** is the claim's `film.audit` row reading FAIL with that error.
- **The hold.** The audited documents run 24 s, longer than the 19.4 s the page's graphemes need, so the page with its
  lens passes whether or not the hold rule is held to a lensed text over the span.
- **A block's center** is the middle of the box around its line boxes on the page, projected. Every block has an odd
  number of rows, so its middle lies inside a line box under either reading of one.
- **"By the line boxes."** A line box is a row of the shaped text: `line_height` tall from the text's origin, as wide
  as its glyphs. A block's rows touch, and so do neighbouring blocks, so every edge down the page is shared. The
  samples keep 3 texels, about 1 px, clear of every edge and lie where every row has glyphs: what holds exactly on an
  edge, right of a short last row or in a list's `gap` isn't asserted.
- **"The first frame"** is the panel's `view` asked at the first vsync of the 120 Hz virtual clock at or after the
  move plus the latch's 2 ms lead, with no other call between.
- **"Reading order"** is the source's line order, which is top to bottom for horizontal text.
- **"Tab from the page"**: with nothing focused, Tab reaches `page#line:1` in one press, or in two where the page has
  a stop of its own before its blocks. The fixture has no control, so nothing else can take the focus first. Where the
  focus goes after the last block, and where Esc leaves it, isn't asserted: only that Esc leaves no card.
- **`card_size`'s "look minimum"** is the look's smallest text role, the number the film audit's `min_size` defaults
  to: 11 px in the shipped clean look (`type.small`), read from the look's file. **"Reading size"** is `card_size`;
  a card passes the readable rule's size at that minimum or more.
- **"Every card passes the readable rule"** is the audit's judgement (PASS, and FAIL under a stricter `min_size`). Live,
  each card's row is held to the two terms a row can show, its size and its place inside the safe area, and its
  pixels to showing text at all.
- **"Beside the lens and inside the safe area."** The card's box lies inside the frame less `safe` on each side, and
  no point of it comes within the lens's radius of the lens's middle. How near "beside" is isn't asserted.
- **"Equals its block's source bytes"** compares the UTF-8 bytes of the string the card shows with the line's, with
  no trimming and no normalization. The source is ASCII, so it is its own NFC form.
- **"The piece"** is the book with its lens and a driver over `text_at`. **Its golden** is the document's own frame at
  t = 0 with no viewer state: `eval` with pixels and `paths`, as #298's and #539's suites read one, and, since `eval`'s
  picture of a 3D document holds its 2D items alone, the session's `render_back` of the revision for the 3D frame;
  **its export** every frame of a PNG sequence at 2 frames a second.
  **"Show no lens and no card"** compares each, pixel for pixel within 2 codes, with the same frame of the same page
  with no `reading`, everywhere above the probe's strip, while the live view of the same run shows both.
- **"A logic item whose read names a driver"**: by its place in the document (`drivers/spot`) and by the path it
  writes, as #298's suite reads the same words for `hover_at`.
- **"A planted lens with no keyboard path fails the reachability check, naming the item."** The twin is the work with
  that fault; this suite's Tab test fails on it and its message names the item. Whether the work's own reachability
  check runs in the audit is the work's: if it does, the audit's row fails too.
- **"Add … a frame to the showpiece class"** is the difference of the medians of 300 frames' GPU time, and of their
  CPU time, between the same showpiece-class document drawn with the pointer over a block and with no pointer.
- **"From the app at the reference window"** is `deep-show screen` of a scenario whose window is 1512 × 982 points,
  the book in a 1504 × 846 px panel of it.

## Not asserted, since no criterion says so and the design gives no value

- **"Never over the question card."** The shell draws the question card in its slot above every panel (#393 holds
  that for any document), so a card under it never draws over it; whether the card must also move clear of the slot
  has no value in the issue or the design.
- **"A text item on a 3D surface that fails the rule without a lens fails as today."** Criterion 1 holds that it
  fails; "as today" has nothing to hold it to, since at the base the audit reads no text in an inset and passes the
  page unread.
- **Text on a 2D page** with `reading: lens`: not in scope by the issue's own line; no test writes one.
- Where the lens draws for a card that focus opened; a card's place beyond "beside" and "inside"; its colors, its
  contrast as pixels and its line breaks; what the lens shows at its rim; a lens whose disc crosses the frame's edge.
- A `world` input that names `text_at`; a check other than the film audit reading it; the number a driver reads for
  none; `text_at` of an item with no lens.
- What holds exactly on a line box's edge, between two blocks of a list with a `gap`, right of a row's last glyph, and
  for an empty line; a text whose blocks carry markers; vertical flow; a page that moves or a camera that orbits while
  a card is open; two lensed texts in one view; the pointer over one block while the focus is on another.
- Where the focus goes after the last block and after Esc; Esc on a card the pointer opened.
- The lens in `deep-gpu`'s `live` window; the cost lines of the design; `card_size` under the look's minimum.

## What the implementer adds outside this folder

1. `benchmarks/budgets.json`: the task `canvas-reading-lens` as written above, and `benchmarks/canvas.mjs` its mode
   `reading-lens`.
2. After the work: `tests/acceptance/1184/twins/<name>/lines.json` for each twin above and
   `tests/acceptance/1184/twins.json`; after the pictures are judged, `tests/acceptance/1184/TASTE.json`.

Nothing else: the folder's `lane.json` already says how it runs.
