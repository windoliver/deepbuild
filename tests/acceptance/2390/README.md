# Acceptance tests for #2390: an atlas shown with its numbers

Written first, from issue #2390 (its Scope, its Fields, seven acceptance criteria and its Proof line; it has no
comments and no Oracle line), the design sections it links, and base commit `eebfcf019` ("Merge pull request #4088 …"),
by a job that never saw an implementation; none existed, and no other worktree, branch or pull request was read. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Lean: one test per criterion clause that needs its own run, plus the four planted modes the criteria name.

## What was read

- The issue as saved for this job, and, for their wording only, the issues it names: #135 (its epic), #195 and #2387.
- `docs/canvas-primitives.md`: Render-back; Render-back: diagnostic modes; Mark set: atlas tiles; Asset job: pixel
  kinds (the name index's one line). `docs/technical-design.md`: Render-back; Wrong programs; Dogfooding; Built to be
  hard to get wrong. `docs/parallel-proof.md`: sections 6, 7a and 12a. `docs/adr/0001`. AGENTS.md.
- At the base, only for how surfaces are driven: the suites `2386/` (README, helpers, fixtures, its budget and taste
  files), `1653/`, `411/`, `427/`, `1919/` and `412/` (READMEs), `1184/` (its budget and taste files, the newest of
  their kind), `535/` (helpers: `deep-show run`, the evidence store), `184/` (a leg that is INCONCLUSIVE by design),
  `550/` and `399/` (a merge base's binary built for a comparison); `scripts/proof-change.mjs` (`criterionId`),
  `scripts/proof-runs.mjs` (`twins.json`, a failure at its assertion), `scripts/lanes-lists.mjs` (`lane.json`),
  `scripts/benchmark.mjs` (`judgeLimit`, `validateBudgets`), `scripts/wait-ratchet.mjs`, `benchmarks/budgets.json`;
  `crates/deep-show/src/{modes,main,hub}.rs` (the closed list of modes, a mode call's fields, `render_back`, the
  scenario's `planted`), `crates/deep-canvas-marks/src/atlas.rs` (`AtlasCell::rect`, the function a drawn row's
  rectangle comes from) and `crates/deep-canvas-marks/looks/clean.json` (the roles, to keep the fixture's colors off
  them).

Code was read only to learn the surfaces. Every expected value comes from the issue and the design.

## What the base already does, and these tests don't credit

`deep_show` takes `mode` from a closed list of twenty names and, for some, `item`; a mode call with no `document`
draws the current revision and mints none (#427). A scenario of `deep-show run` whose mode is on no list, or whose
`planted` value is unknown, is answered whole with `{"ok": false, "code": "bad_input"}`. An atlas tile set draws each
row's cell, cut by `AtlasCell::rect` from `cell`, `margin` and `separation` in row-major order (#1653), and a free row
draws its cell centered at (x, y) (#535). The base has no `atlas_cells` mode, reads no `from`, and no file of it reads
`atlas.index` or writes a name index: #195 and #2387 are open.

Probed on the base's `deep-show` through this suite's own fixtures: the eight-cell documents and the 300-cell
document are presented with no issue; an eight-cell document's snapshot is 240 × 80 px, and each row's 16 × 16 px quad
shows its cell's color exactly on both atlases, with no gutter texel at its edge; the document that also holds
`labels` is presented; `render_back` at a `size` answers `{rev, t, outcome, snapshots: [{sha256, w, h}], …}` at that
size with none of `mode`, `drawn`, `cells` and `next`; and `mode: "bounds"` with no `document` answers `outcome:
"presented"`, `mode`, `display_only`, `drawn` and a display-only snapshot row, the reply form the new mode's fields are
read beside.

No test passes at the base: all 14 fail at an assertion of their own because the behaviour is missing, 13 on the mode
(`render-back's closed list of modes holds no atlas_cells`, after the same documents are shown without it) and one on
the budget's task. None fails in a build, an import or a fixture, and none gets as far as a timing or the taste call,
so none reads `INCONCLUSIVE:` there. `BASE-FAILURE.txt` is the base run, the suite's first: it needed no correction
round.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  scripts/lease npx vitest run --root tests/acceptance/2390 --testTimeout=600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/2390    # type-check
```

Each file builds `deep-show` once in `beforeAll` (`cargo build --locked --bin deep-show`, debug, the default features,
through `../2386/helpers.ts` `useBin`, which honors `CARGO_TARGET_DIR` and puts rustup's bin on PATH where it exists)
and copies it to a temporary folder. Every snapshot is drawn on the CPU, so every test but the budget's judged timing
runs on any machine with no GPU. Evidence stores and binary copies are temporary and deleted; only `ac7-taste.test.ts`
writes outside them, its two pictures to `target/acceptance/2390/` (The taste call). Every test passes an explicit
30-minute timeout, the budget's timing four times that. Imports: Node built-ins, vitest, and `../535/helpers.ts`
and `../2386/helpers.ts` (and through them `../467/`, `../1653/` and `../536/`), read only. No process is started but
`cargo`, `deep-show`, `git` (read-only, in the budget's record; `git archive` of the merge base in its judged timing),
`tar` and `node` on `scripts/benchmark.mjs`, each waited for, none stopped by name or port.

`lane.json` says the folder runs alone, since its files build a cargo binary and run it from `target/`, and that
`ac6-budget.test.ts` is its timed file. `twins.json` maps criteria 1 to 4 to their planted modes.

## The surface under test

**No new binary and no new call.** The issue names a mode, two request fields and five reply fields; everything is
asked through `deep-show run` (one JSON scenario on stdin, one answer `{"ok": true, "replies": […]}`), the way #411's,
#427's and #1919's suites ask a diagnostic mode, with #393's scenario (`evidence`, `sessions`, `processes`, `panels`,
`docs`, `calls`, `planted`) as #535's and #2386's suites write it.

| Call | Sent | Read | Whose |
|---|---|---|---|
| `deep_show` of a document | `{call: "deep_show", session, doc, document, include: ["issues", "pixels"]}` | `outcome: "presented"`; `snapshots[0]: {sha256, w, h}`, a PNG in the evidence store at the document's size | the base's (#393) |
| `deep_show` in the mode | `{call: "deep_show", session, doc, mode: "atlas_cells", item: "<set ID>", from?: n, include: ["issues", "pixels"]}`, no `document` | below | the issue's mode and fields on #411's and #427's call |
| `render_back` | `{call: "render_back", session, doc, t: 0, rev: 1, size: [w, h]}` | `snapshots[0]: {sha256, w, h}`; `visible` where the reply carries one (a 2D frame's has none at the base) | the base's (#393): a render-back with no mode |

### What the mode answers

- `outcome: "presented"` and `snapshots[0]: {sha256, w, h}`, the mode's own picture, a PNG in the evidence store whose
  size is `w` × `h`. The tests send no `size`: the mode lays its cells out and the snapshot is as large as that takes.
- `drawn: [{index, name, box, atlas_rect, empty}]`, in the atlas's own order from `from`: `index` a whole number;
  `name` a string, or none; `box: [x, y, w, h]` whole pixels of the snapshot, the cell's picture without the strip
  under it; `atlas_rect: [x, y, w, h]` whole pixels of the atlas; `empty` a boolean.
- `cells`, a whole number, and `next`, a whole number or none.
- **None** is JSON `null` or the field left out; the tests take either.
- A refusal is `outcome: "refused"` with no snapshot and no `drawn` row (each absent or empty). For a `from` at or
  past the count it carries `from`, the number asked, and `cells`, the count. For an `item` that is no atlas tile set
  it names the item: the item's ID stands as a whole word in the reply's own fields (any but `what`, `fix` and
  `close`). Codes are the implementer's.

## Names this suite invents

The issue and the design don't give these; each is this job's choice, the least the criteria need. The implementer
builds exactly these, or a dispute goes to a blind redraft.

| Name | What it is | Why this one |
|---|---|---|
| `atlas_cells` | the mode's name as `mode` is typed | the base spells its modes in snake case (`uv_checker`, `physics_shapes`); the issue writes "atlas cells" |
| `item`, `from` on the mode call | the issue's request fields, typed beside `mode` | where #427 put `item` and `reference` |
| `drawn`, `cells`, `next` on the mode's reply | the issue's reply fields, at the reply's top level | where #411 put `drawn`; `next` here is the issue's number, never #412's cursor text |
| a refusal's `from` and `cells` | the two numbers criterion 4 says it names | the issue's own names for them; both are 300 in the criterion, so only a field's name tells them apart |
| `atlas_cells_down_columns` | scenario `planted` value, criterion 1 | see Planted modes |
| `atlas_cells_ignore_gaps` | scenario `planted` value, criterion 2 | |
| `atlas_cells_one_row_off` | scenario `planted` value, criterion 3 | |
| `atlas_cells_next_none` | scenario `planted` value, criterion 4 | |
| `canvas-atlas-cells` | the budget's task in `benchmarks/budgets.json` | as `canvas-atlas-draw` (#2386) |
| `atlas-cells` | its mode of `benchmarks/canvas.mjs` | |
| `cells_256_added_ms: 20`, `no_mode_cells_drawn: 0` | the task's targets | the issue's 20 ms; "gains no work" as a count of 0, as `still_steps: 0` and `frame_expansions: 0` are written |
| `tests/acceptance/2390/TASTE.json` | the taste call's record | #1184's form |
| `target/acceptance/2390/eight-cells.png`, `page-of-256.png` | the check run's two screenshots | |

No cargo feature, flag or code is invented.

### Planted modes

Each is a value of the scenario's `planted` in `deep-show run`, where #2386's and #427's planted programs are, reachable
only there and only for this proof; any other value stays `bad_input`. Each is the mode with one fault, and its reply
is an honest report of what it drew.

| `planted` | Criterion | The wrong mode | What the test sees |
|---|---|---|---|
| `atlas_cells_down_columns` | 1 | counts the atlas's cells down its columns: index k is the cell at column ⌊k ÷ rows⌋, row k mod rows | box 1 shows cell 4's color; the first failure names index 1 and says so |
| `atlas_cells_ignore_gaps` | 2 | cuts cells as if `margin` and `separation` were [0, 0] | a box holds two of the fixture's colors; the first failure names the first such index, 0 on this fixture (the gutter's color and cell 0's) |
| `atlas_cells_one_row_off` | 3 | has cell arithmetic of its own, which cuts index k one atlas row below where the tile set cuts tile k | the first failure names index 0, the first index whose box and row disagree |
| `atlas_cells_next_none` | 4 | reports `next` none on a reply that leaves cells unshown | the failure reads `next is none, not 256` |

## The fixtures

`fixtures.ts` writes the atlases and the documents; nothing is on disk. Every texel is opaque or clear.

- **The seven colors**: (236, 84, 110), (240, 138, 24), (250, 204, 80), (46, 160, 67), (0, 190, 170), (72, 64, 200)
  and (170, 60, 190), cells 0 to 6. Each is at least 28 codes on some channel from every color of the shipped clean
  look's palette and status list, and at least 60 from each other and from the gutter's, so no role the mode draws
  its checker, its strip or its numbers in reads as a cell's color.
- **The atlas of 64 × 32 px** (criteria 1, 3, 5 and 7): cells of 16 px, four to a row; cell k is flat color k, cell 7
  is clear (alpha 0).
- **The atlas of 69 × 35 px** (criteria 2 and 3): the same eight cells with `margin: [2, 2]` and `separation:
  [1, 1]`, cell k at (2 + 17 (k mod 4), 2 + 17 ⌊k ÷ 4⌋). Every texel outside a cell, the margin's and the gaps', is
  the gutter's color, opaque (255, 0, 160), so a mode that cuts a cell wrong shows a second flat color in its box.
- **The eight-cell document**: #391's film envelope with a 2D orthographic camera over a 240 × 80 u page (a snapshot
  at the document's size is the page, one px a u), and the set `tiles`: `marks@1`, `mark: "image"`, `place: "free"`,
  `atlas: {asset, cell: [16, 16], padding: 1}` (with `margin` and `separation` on the second atlas), `grid: {shape:
  "square", cell: [16, 16]}`, and seven rows, `tile: k` centered at (24 + 32 k, 40) for k from 0 to 6. For criterion
  5's refusal the document also holds `labels`, a plain mark set (`mark: "text"`, two rows, as #538's suite writes
  one).
- **The atlas of 160 × 120 px** (criteria 4, 6 and 7): 300 cells of 8 px, twenty to a row, cell k flat in the color
  that spells k: (4 + 8 (k mod 32), 4 + 8 ⌊k ÷ 32⌋, 200). Its document holds `tiles` with one row.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: `#2390.` and the first 8 hex digits of the SHA-256 of each criterion's text,
trimmed, white space collapsed, computed from the issue's body. Each `describe` and `it` title starts with its
criterion's ID. Test count: 2 + 2 + 3 + 2 + 2 + 2 + 1 = 14.

| ID | File (tests) | What it asserts, and the wrong program each fails on |
|---|---|---|
| 1 `#2390.027bad87` | `ac1-eight-cells.test.ts` (2) | (1) The mode on the 64 × 32 px atlas: `drawn` lists 0 to 7 in order, `cells` 8, `next` none, `empty` true for 7 and false for the rest, each box 48 × 48 px inside the snapshot, no two overlapping, and every pixel of box k is cell k's color for k from 0 to 6. (2) `atlas_cells_down_columns`: box 1 is wholly cell 4's color and the same check fails, its first failure naming index 1. Fails: the base (no mode), cells counted another way, a smoothed or shifted draw, a box that isn't where the cell is drawn |
| 2 `#2390.a2332498` | `ac2-margin-separation.test.ts` (2) | (1) The mode on the 69 × 35 px atlas: 0 to 7 listed, every pixel of box k is cell k's color for k from 0 to 6, box 7 holds none of the fixture's colors, and index 5's `atlas_rect` is [19, 19, 16, 16]. (2) `atlas_cells_ignore_gaps`: some box holds two of the fixture's colors, and the check's first failure names the first such index. Fails: the base, a margin or a separation ignored or applied twice, a gutter texel in a box |
| 3 `#2390.baae46b9` | `ac3-rows-agree.test.ts` (3) | (1, 2) On each atlas: the tile set's own snapshot shows cell k's color at the center of the row with `tile: k` (the fixture's check, which the base passes), and for each k from 0 to 6 that pixel and the pixel at the center of box k in the mode's snapshot are the same color. (3) `atlas_cells_one_row_off` on the first atlas: the check fails, its first failure naming index 0. Fails: the base, a mode that counts cells another way than the tile set |
| 4 `#2390.75e08f1b` | `ac4-pages.test.ts` (2) | (1) One run, three calls on the 300-cell atlas. No `from`: 0 to 255, `cells` 300, `next` 256. `from: 256`: 256 to 299, `cells` 300, `next` none. On both: each box 48 × 48 px, no two overlapping, 16 to a row, and every pixel of each box is its own cell's color. `from: 300`: refused, no snapshot, no row, `from` 300 and `cells` 300. (2) `atlas_cells_next_none`: the first reply's check fails with `next is none, not 256`. Fails: the base, a page cut elsewhere, a second page that starts over, a list that shows other cells than it names, a `from` past the end answered with an empty page |
| 5 `#2390.0614d72e` | `ac5-names-refusal.test.ts` (2) | (1) The eight-cell set, which names no index: every `name` is none; then the test reads `INCONCLUSIVE:` by design, naming #2387 (below). (2) `item: "labels"`, a plain mark set: refused, no snapshot, no row, naming `labels`; beside it, in the same run, `item: "tiles"` answers its eight cells. Fails: the base, a name invented for a set with no index, a mode that draws something for a plain mark set, a refusal that names nothing, a mode that refuses every item |
| 6 `#2390.c523bc27` | `ac6-budget.test.ts` (2) | (1) The task `canvas-atlas-cells` in `budgets.json`, valid against the merge base's. (2) The timing (The budget). Fails: the base, no task, a slower reply, a render-back with no mode that answers another picture or takes longer than the merge base's |
| 7 `#2390.71949e88` | `ac7-taste.test.ts` (1) | The check run writes the two screenshots and prints their SHA-256s, then reads `TASTE.json`: none, or a call on other pictures, is `INCONCLUSIVE:`; `looks_wrong` fails; `looks_right` on exactly these passes. It judges no picture |

## BLOCKED and INCONCLUSIVE legs

- **Criterion 5's names** are INCONCLUSIVE by design until #2387 lands, as the criterion says. `atlas.index` and the
  form of the index a set names are #2387's, and this base holds neither, so a set "whose `atlas.index` names cells
  door_open and wall" can't be written from the issue, the design or the base. The test judges what can be judged now,
  that a set with no index gets none for all eight cells, and then fails with `INCONCLUSIVE:`, naming #2387, never a
  pass (#184's Linux leg is the precedent). It doesn't hold the PR open: the PR says `Part of #2390` for this
  criterion. Once #2387 has landed, this leg goes to a blind redraft that is given #2387's index.
- **Criterion 6's timing** reads `INCONCLUSIVE:` with its one debug reading and the load wherever `judgeLimit` doesn't
  pass a reference Mac at rest, and when the five release runs are neither all within a limit nor all over it by the
  margin. The criterion's verdict is the budget window's, on the task (`docs/parallel-proof.md`, 12a).
- **Criterion 7** reads `INCONCLUSIVE:` until `TASTE.json` records a call on exactly this run's pictures.
- No cargo on the machine is `BLOCKED:` (`../2386/helpers.ts` `useBin`).

## The budget

`ac6-budget.test.ts` is timed. Its first test reads the record and runs anywhere: `benchmarks/budgets.json` holds

```json
{"id": "canvas-atlas-cells", "command": ["node", "benchmarks/canvas.mjs", "atlas-cells"], "margin": 0.5, "limits": {},
 "targets": {"cells_256_added_ms": 20, "no_mode_cells_drawn": 0}, "initialReason": "… #2390 …",
 "criteria": ["#2390.c523bc27"]}
```

and the file passes the lane's `validateBudgets` against the merge base's. The window then measures the task on both
commits. What the mode of `benchmarks/canvas.mjs` prints is the implementer's, as the lane needs it.

The second test, on any machine and the debug build, first shows what is timed: the mode's reply for the 300-cell atlas
lists 0 to 255; a `render_back` with no mode at that snapshot's `w` × `h` returns a snapshot of that size, carries none
of `mode`, `drawn`, `cells` and `next`, and is another picture. Then it takes one reading: two processes, each the
document shown and then 20 calls, `render_back` at that size in one and the mode in the other; a call's time is the
process's wall time ÷ 20, and what the mode adds is the difference. It prints the reading with the load at its start
and end. Off a reference Mac at rest it stops there, `INCONCLUSIVE:`, and builds nothing more.

On a reference Mac at rest it builds the change's release `deep-show` and the merge base's (`git merge-base HEAD
origin/main`, or `HEAD^1` where HEAD is that commit, exported by `git archive` to
`target/acceptance-2390-base/<sha>/` and built there with `cargo build --locked --release --bin deep-show`), and
measures both sides: the two binaries answer the same `render_back` with the same `snapshots`, and the same
`visible` where either carries one; then
five runs after a warm-up, the side that goes first alternating, judged by `judgeLimit`: what the 256 cells add
against 20 ms, and what the change's render-back with no mode takes over the merge base's against the lane's margin,
half the merge base's median. No number of the merge base's is written in the test.

## The taste call

`ac7-taste.test.ts` is the check run. It asks the mode for the eight-cell fixture (the 64 × 32 px atlas) and for the
first page of the 300-cell atlas, checks by the replies, never by a picture, that they list 0 to 7 and 0 to 255, and
writes each snapshot's PNG, byte for byte as the evidence store holds it, to `target/acceptance/2390/`:
`eight-cells.png` and `page-of-256.png`. Each file's SHA-256 is printed. `tests/acceptance/2390/TASTE.json`, written
by whoever records the call (AGENTS.md, Delivery: the delegated judge, on the owner's delegation) after the pictures
are attached to the PR and shown in the session: `{"issue": 2390, "criterion": "#2390.71949e88", "verdict":
"looks_right" | "looks_wrong", "who", "when": ISO 8601, "maker": {"person"} | {"agent": {"model", "session"}},
"screenshots": {"eight-cells.png": sha256, "page-of-256.png": sha256}, "note"?}`. `looks_right` says the numbers read
clearly. A call stands while this run's two hashes equal the ones it names. This suite ships no TASTE.json.

## Readings where the issue and design leave a choice

- **The surface.** `deep-show run`, the binary that holds render-back's closed list and its planted programs, as every
  mode's suite at the base. The mode call carries no `document` (#427): it draws the revision a `deep_show` before it
  presented.
- **"A fixture atlas … each one flat color of seven"**: every texel of cell k is color k, opaque. **"Cell 7 clear"**:
  every texel alpha 0.
- **"Every pixel of box k is cell k's color"**: opaque and within 1 code on each channel, as #1653's suite reads a
  tile's color, for all 2,304 pixels of the box. The fixture's colors are at least 60 codes apart, so the tolerance
  admits no other cell, no gutter and no smoothing across a cell's edge.
- **"Eight boxes of 48 × 48 px of which no two overlap"**: each `box` is [x, y, 48, 48], inside the snapshot, and no
  two share a pixel. The box is the cell's picture; the strip with its index lies under it, outside it.
- **"The same eight cells in an atlas of 69 × 35 px"**: 2 + 4 × 16 + 3 × 1 = 69 and 2 + 2 × 16 + 1 = 35, so the
  margin is on the left and the top. The issue doesn't say what the margin and the gaps hold; this fixture paints them
  one opaque color of their own, as sheets with a keyed gutter do, so "mixes two colors in a box" is two flat colors.
- **"Every box still holds its own cell's color alone"**: for k from 0 to 6 every pixel of box k is cell k's color;
  box 7, the clear cell's, holds no color of the fixture, a cell's or the gutter's.
- **"Mixes two colors in a box and fails, naming the first such index"**: a box mixes two colors when it holds
  pixels of two of the fixture's eight colors. The test finds the first such index from the planted mode's own
  snapshot and asks that the check's first failure names it and says the box holds several colors. On this fixture
  it is index 0, whose box then holds the margin's color and cell 0's.
- **"A tile set row with `tile: k`"** is a row of the set the mode is asked about, written as a free row, whose
  center the design states: (x, y). **"Shows at its center"**: the device pixel of the document's own snapshot whose
  corner is (x, y), inside the row's 16 × 16 px quad. **"The color at the center of box k"**: the pixel at
  (x + ⌊w ÷ 2⌋, y + ⌊h ÷ 2⌋) of the box in the mode's snapshot. The two agree within 1 code on every channel, alpha
  included. The rows' own colors are checked first, so a blank frame on both sides fails as a fixture.
- **"Cell arithmetic of its own, one row off"**: this suite's planted mode cuts one atlas row below, so every index
  disagrees and the first is 0.
- **"Shows 0 to 255"**, **"shows 256 to 299"**: `drawn` lists them in order, and every pixel of each box is its own
  cell's color, read back from the color that spells the cell. The Scope's layout is held on both pages: boxes of
  48 × 48 px (6 × 8 px, the smallest whole multiple that reaches 48), 16 to a row, each row under the one before.
- **"Refused, naming 300 and the count"**: the count is 300 too, so the refusal carries the issue's own names,
  `from: 300` and `cells: 300`. **"Refused, naming the item"**: as #2386's suite reads a refusal that names a field,
  from the reply's own fields, never its prose.
- **"None"**: `null` or absent, for `name` and for `next`.
- **"A render-back snapshot of the same size"**: a `render_back` with no mode of the same document at the `w` × `h`
  of the mode's snapshot. **"A reply of 256 cells"**: the mode's first reply for the 300-cell atlas. **"Adds"**: the
  mode call's time less that render-back's, each a process's wall time over 20 calls.
- **"A render-back with no mode gains no work"**, compared with the merge base: the change's and the merge base's
  binaries answer the same call with the same snapshot (and table, where there is one), and the change's takes no
  longer than the merge base's by more than the lane's margin; and the task's `no_mode_cells_drawn: 0`.
- **"Whether the numbers read clearly"** is `looks_right`.

## Not asserted, because no criterion says so

The implementer owes these a mapping or a note (AGENTS.md: review requirement → change → proof): the two-role checker
under clear texels and the index in the look's ink role in a strip under each cell; "it draws no status color"; "it
mints no revision, changes nothing and feeds no check"; deep_kinds' guide listing the mode; a cell whose sides differ,
drawn at the smallest whole multiple that makes its shorter side 48 px; `from` on the eight-cell atlas; an `item` the
document doesn't hold, or an image mark set with no `atlas`; "a cell's rectangle comes from the one function a drawn
row's does" beyond criterion 3's two atlases; `atlas_rect` of any cell but index 5 of the second atlas; `empty` on the
second and third atlases; a snapshot's `display_only`; what `size` does to the mode.

## What the implementer adds outside this folder

- `crates/deep-show`: the mode `atlas_cells` and the four planted values, each reachable only by the scenario's
  `planted`.
- `benchmarks/budgets.json`: the task `canvas-atlas-cells` above; `benchmarks/canvas.mjs`: its mode `atlas-cells`.
- `tests/acceptance/2390/TASTE.json`, once the pictures are judged, and the two pictures attached to the PR.

Nothing in `scripts/lanes-lists.mjs`: `lane.json` says how the folder runs.

## Checks made on this suite

- `npx tsc --noEmit -p tests/acceptance/2390`: exit 0.
- `node scripts/wait-ratchet.mjs`, `node scripts/alone-lint.mjs` and `node scripts/twins-lint.mjs --listed`: PASS.
  `node scripts/comment-ratchet.mjs` and `node scripts/repo-rules.mjs`: no finding names a file of this folder; their
  findings are main's (`crates/deep-show/src/hub.rs` under its comment ceiling; a license row; an unbuilt
  `deep-physics`).
- The judges, on pages drawn by a throwaway test of this job's (kept beside the job's evidence, not here): a mode
  drawn right passes criteria 1 to 4's checks on all three atlases; cells counted down the columns fail first at index
  1, naming cell 4's color; a cut that ignores the margin and the separation fails first at index 0, a box of two
  colors; a cut one row off fails first at index 0; `next` none on the first page fails with `next is none, not 256`.
- The budget file's helpers, on the base: the lane's judge reads a timing INCONCLUSIVE on a loaded machine, its
  validator accepts `budgets.json` with the task above against the merge base's, and twenty `render_back` calls after
  one `deep_show` answer 21 replies in one run.
- Not run, since nothing at the base reaches them: every judgement past the mode's first reply against a real mode,
  and the budget's judged timing (the release builds of the change and of the merge base, and the five runs).

Correction rounds: none. The suite ran once at the base and that run is the one saved.

`BASE-FAILURE.txt` is the run at the base.
