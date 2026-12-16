# Acceptance tests for #2300: a pad's letter grid for the text control

Written first, blind, from issue #2300 (its Scope, its Fields with their "It can never" line, its six acceptance
criteria, its Runs on line and its Proof line), the design sections it links and those they lean on, and base commit
`fc50244c1` ("Merge pull request #4891"), by a job that never saw an implementation; none existed, and no other
worktree, branch, pull request or session was read. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one file per criterion, each test's
name starting `AC<n> #2300.<id>` with the ID written literally in its file, and exactly the four planted twins the
criteria name. The issue has no Oracle line, so there is no Oracle lane.

## What was read

- The issue (`gh issue view 2300`, the same text as the saved copy), its parent #187 for what the sibling parts own,
  and its dependencies #539 (picks on rows, grid focus as one Tab stop), #541 (actions, key repeat, pads and the input
  seam's test pad) and #542 (the text control and its commits), all closed.
- `docs/technical-design.md`: Control and input track; Transport (a gesture's stamp); Dogfooding.
- `docs/canvas-primitives.md`: Control; Control: text; Control: picks on rows and grid focus; Control: actions, key
  repeat and gamepads; Control: kinds as a registry; Text `text@1` (`font`, `fallback`, `text.glyph_missing`); Text
  `text@1`: keyed copy; Text `text@1`: entries; Seam and backend and its device classes; Layout check (the widths it
  runs, 390 px among them); the safe area as overlays and touch zones use it; Input track.
- At the base, for surfaces and conventions only: `crates/deep-show` (`main.rs`'s calls, `planted` and `clock`;
  `input.rs`'s events, `view` and `scope`; `input/actions.rs`'s pad readings; `access.rs`'s `see`; `picks.rs`'s `logic`
  with `track` and `checkpoints`; `track_call.rs`; `snapshot.rs`, the CPU render-back; `screen.rs`, macOS only);
  `crates/deep-canvas-input` (`keys.rs`'s pad buttons, `text.rs`, `session/game.rs`); `crates/deep-canvas-marks`
  (`entries.rs`'s seats, `looks/clean.json`'s fonts); the bundled faces' character maps (`crates/deep-text/fonts`, read
  by a scratch script: the hebrew face, Noto Sans Hebrew, has no U+00E9); `scripts/proof-change.mjs` (`criterionId`),
  `scripts/proof-binaries.mjs` (`DEEP_BIN_DIR`), the lints this suite must pass; the suites `539/`, `541/`, `542/` (the
  siblings), `297/` (entry texts, a look with no fallback faces, logic programs written as bytes) and `1186/` (`view`).

Code was read only to learn the surfaces. Every expected value comes from the issue, the design and this suite's
fixtures.

## What the base already does, and these tests don't credit

As read at the base (the base was not run by this job): `deep-show run` presents a text control (#542): Tab focuses it,
`text` events type into it, Enter commits a `lines: one` field as one entry whose value is the field's string, and a
refused paste announces a notice of the control. `input` takes `{type: "pad", button, value}` from the input seam's
test backend (#541), read by actions controls only. `see`, `view`, `track` and `logic` (with `track` and
`checkpoints`) exist. Entry texts and their font range exist (#297). Nothing reads a text control's `pad`: no grid
opens, `state` holds no `pad`, no pad button types, deletes, commits or discards, nothing announces a cell, no check
refuses a row or a grapheme a pad lists, and none of the four planted names exists (an unknown `planted` answers the
whole scenario `bad_input`). So every test should fail at the base, at an assertion. `BASE-FAILURE.txt` is the base
run; the implementer adds it, from a run at the base on another machine.

## Run them

```sh
npm ci                                             # once, in a fresh worktree
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 \
  scripts/lease npx vitest run --root tests/acceptance/2300 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/2300
rm -rf tests/acceptance/2300/node_modules           # vitest's cache after a --root run
```

**Machine.** Any machine the core builds on, headless: every criterion runs through `deep-show run`, the input seam's
test pad and the CPU render-back, with no window, GPU or display. Criterion 6's frames come from `view`, the panel's own
frame drawn by the CPU render-back, which the design allows headless (not `deep-show screen`, which draws the app's
window on macOS only).

**Binaries.** With `DEEP_BIN_DIR` set (the proof lanes build `deep-show` before the test grant), each file runs
`$DEEP_BIN_DIR/deep-show`; without it, each file builds it once in `beforeAll` (`cargo build --locked --bin
deep-show`, debug, the default features), honoring `CARGO_TARGET_DIR`, with rustup's bin first on PATH where it exists,
and copies it to a temporary folder. `lane.json` runs the folder alone for that build. Logic programs are WebAssembly
written as bytes by `helpers.ts` (as #297's suite writes them), so no assembler is built. With the binary built the
whole suite runs about 22 `deep-show` scenarios, each seconds long; no file is timed.

**Safety.** Evidence stores and the copied binary live in temporary folders named `deep-2300-*`, deleted after each
test or file; only `ac6-taste.test.ts` writes outside them, its three frames to `docs/evidence/2300/`. No process is
started but `cargo` and `deep-show`, each waited for; none is stopped by name or port. No network, no model call.

**Gates.** No Rust toolchain, or a `DEEP_BIN_DIR` without `deep-show`, is `BLOCKED:`. Criterion 6 is `INCONCLUSIVE:`
until its taste call is recorded on exactly this run's frames. None is a pass. No test reads a timing or the load.

## The surface under test

The issue names entries, the input track, its hash, a full-state hash, evaluated boxes, announced labels, refusals at
check, frames and planted twins, but no call. Everything goes through `deep-show run` (#393: one JSON scenario on
stdin, one answer `{"ok": true, "replies": [...]}`), as #539's and #542's suites drive it: one 480 × 240 px panel `p1`
(or the sizes below), the scope's virtual clock `{refresh_hz, lead: 2 ms, check: 0.5 ms}` with each call at its `at`, a
display, and `planted` where a test plants a twin. Times are flicks (705,600,000 a second; a 60 Hz step 11,760,000).

**Every field, reply field, reading and planted name below marked *(chosen)* is this job's, the smallest the criteria
need; the implementer builds exactly these, or a dispute goes to a blind redraft.**

### Documents

Figures in #542's form: `{format: 1, id, profile: "figure", title, description, size: [480, 240], seed: 2300, camera:
"cam", transport: {span: "12s", frame_rate: [60, 1]}, requires: {modules: {input: "^1", logic?: "^1"}}, items, assets,
controls, look?}`, a 2D orthographic camera over the page.

| Field | As written | Source |
|---|---|---|
| The text control | `controls.initials: {kind: "text", class: "document", label: "Initials", role: "textbox", text: {max_bytes: 16 \| 3, lines: "one"}, pad: {rows: [string]}}` | Control: text; the issue's Fields |
| The reader | `echo`, a `logic@1` item at 60 steps a second reading `initials` at `reads_at` 0 and writing `head` (i32 × 6), the slot's first 24 bytes, every step | Control: text's read region |
| An entry text | `nameplate`: `text@1`, `text: {entry: "nick", player: 1, widest}`, `font: "hebrew"` (Noto Sans Hebrew, no "é") or `"body"` (Inter, which has it), under the look `no-fallback-2300@1` (the shipped clean look with `fallback: []`, by asset) | Text `text@1`: entries; `fallback` |

### Calls and what the tests read

| Call | What the tests send | What they read | New or existing |
|---|---|---|---|
| `deep_show` | `{session, doc, document, include: ["issues"]}` | `outcome`, `issues` (`severity`, the error's JSON) | existing |
| `input`, a pad button | `{type: "pad", button, value: 1}`, then `value: 0` 50 ms later (100 ms for criterion 4's held right): `south`, `east`, `west`, `start`, `up`, `down`, `left`, `right` | `appended`; **`state.pad`** | the event existing (#541); its use by a text control new |
| `input`, keys and text | `{type: "key", key: "Tab" \| "Enter"}`, `{type: "text", text}` | `state.focus` (the control's ID), `appended` | existing (#383, #542) |
| `see` | `{panel}` | `announcements` `{t, id, text}` | existing; the grid's new |
| `track` | `{doc}` | `track` (the entries), `hash` | existing |
| `logic` | `{doc, steps, track?}` | `steps[].step`, `steps[].hash`, `steps[].arrays["echo.head"]`, every `deep_hash` in `checkpoints` (the full-state hashes) | existing (#539, #541) |
| `view` | `{panel}` | `snapshot: {sha256, w, h}`, a PNG in the evidence store: the panel's own frame, viewer state included | existing (#539); the grid drawn in it new |
| scenario `clock.refresh_hz` | 30, 60 or 144 (120 elsewhere) | | existing; **read as the frame rate** *(chosen)* |
| scenario `planted` | one of the four names below | | existing form, new names |

**`state.pad`** *(chosen)*, in every `input` and `scope` reply's `state`: `null` while no grid is open, and while one
is open `{control, focus: {row, col, grapheme}, cells: [{row, col, grapheme, box: [x, y, w, h]}], safe: [x, y, w, h]}`.
`row` and `col` count from 0 in `rows` and in the row's graphemes; `cells` holds one cell for each grapheme of each row;
`box` is the cell's evaluated box and `safe` the view's safe area, both in the coordinates of `state.rect` (panel px).
The reply of the press that opens, moves, types into or closes the grid shows the grid as that press left it.

**An entry** is `{t, seq, control: "initials", value: <string>, writer: "you", serial, …}`, as #542's commit is: the
value a JSON string whose UTF-8 bytes are the field's, `serial` the gesture serial of the press that committed, a whole
number above 0, and `t` that press's flick or within one step after it (Transport's lead).

**Announcements** *(chosen)*: each move of the grid's focus adds `{t, id: "initials", text: <the grapheme's label>}` to
`see`'s `announcements`, made at or after the move's press and before the next press; a grapheme's label is the
grapheme itself (as a row's default label is its key, #539), read trimmed. The cap's notice is an announcement of the
control, as #542's paste notice is, whose text names the cap's digits.

**Refused at check, naming it**: `deep_show` answers an outcome other than `presented`, with an error whose JSON holds
the control's ID and, for criterion 3, "é" (or U+00E9), for criterion 5, the 17-grapheme row as written or the path
`…/pad/rows/2`.

### Planted twins

Each is one criterion's wrong program, reachable only through the scenario's `planted` and living in product code,
changing nothing else; any other value stays `bad_input`. `twins.json` maps each criterion's ID to its twin.

| Name *(chosen)* | Criterion | The wrong program | Its test fails it, naming |
|---|---|---|---|
| `pad_entry_per_letter` | 1 | the grid writes an entry for each letter it types, and the commit's too | the press that appended and the control `initials` |
| `pad_commits_on_east` | 2 | east commits the field before closing the grid | east and the entry "AB" |
| `pad_checks_when_typed` | 3 | the check tests a pad's graphemes against the range only when one is typed, so the document is presented | `nick`, "é" and that the document is presented |
| `pad_moves_each_frame` | 4 | while a direction is held, the grid's focus moves one cell on every frame | the entry at 144 fps against 60 fps's |

The Scope's planted wrong entry for control@1's kit pad part is reached by no criterion, so no test runs it.

## Fixtures

`fixtures.ts`. Rows: `["ABC", "DEF"]` (criteria 1, 2, 3, 5's labels, 6); `["ABCDEFGHIJKLMNOP", "QRSTUVWXYZ012345"]`
(criterion 4, so a focus that moves once a frame lands on a different cell at each rate); eight rows of 16 distinct
graphemes, ASCII and Latin-1 letters (criterion 5's boxes), and the same with row 2 replaced by
`"ABCDEFGHIJKLMNOPQ"` (17 graphemes). The reference window is the panel `[0, 0, 1512, 982]` in a `[1512, 982]` window;
the 390 px wide view is the panel `[0, 0, 390, 844]` *(844 chosen)*.

## Criteria to tests

Test count: 2 + 3 + 3 + 3 + 4 + 1 = 16.

| ID | File (tests) | What it asserts, and the wrong programs it fails |
|---|---|---|
| AC1 `#2300.008a0936` | `ac1-grid-entry.test.ts` (2) | Tab, south: `state.pad` open on "A". Right, right, south, down, south append nothing; start appends one entry of `initials`, "CF" (43 46), yours, with a serial, stamped at start; `track` holds that one entry; exactly one `logic` step reads a commit, the step after start (k or k + 1 for a stamp in ((k − 1), k] steps), its slot 02 00 00 00 43 46 00 00. `pad_entry_per_letter`: a press before start appended, naming `initials`. Fails: no grid, an entry per letter, a commit not at start, another layout |
| AC2 `#2300.93259d4e` | `ac2-delete-and-discard.test.ts` (3) | "A", "B" (south, right, south), west, start: one entry "A", nothing before. Over a committed "A" (typed, Enter): south opens on "A", right moves to "B", south types it, east appends nothing and closes the grid, and "C" typed and Enter then write "AC". `pad_commits_on_east`: east appends "AB". Fails: west deleting nothing, east committing, east keeping "B" or dropping "A" |
| AC3 `#2300.66ad23e4` | `ac3-cap-and-range.test.ts` (3) | `max_bytes: 3`: "A", "B", "C" typed, the focus walked to "D" and south: nothing appended, a notice of `initials` naming 3 after that press, and start writes "ABC" (3 bytes). The pad listing "é" over `nameplate` in the hebrew face is refused, an error naming `nick` and "é", where the same document in the body face is presented. `pad_checks_when_typed`: presented, and fails. Fails: a cut or overfull commit, no notice, a check that reads only typing |
| AC4 `#2300.f3f5dce9` | `ac4-frame-rates.test.ts` (3) | Tab, south, right held 100 ms, south, start at 30, 60 and 144 fps: one entry, a grapheme the rows list, the same stamp and value and the same track hash at each rate. The 60 fps track given to `logic` in a fresh scenario with no pad input: the same `deep_hash`es (at least one, 660 steps) and step hashes, and the same full-state hashes at 30 and 144 fps. `pad_moves_each_frame`: the entry differs at 144 fps, the failure naming it. Fails: focus by frames, stamps from frames, a replay that reads the pad |
| AC5 `#2300.9a94a66f` | `ac5-layout-and-labels.test.ts` (4) | At the reference window and at 390 px: south opens the 8 × 16 grid; its 128 cells are the rows' graphemes, one a cell, each box inside `safe`, `safe` inside the view, no two overlapping. The 17-grapheme row: refused, naming `initials` and the row. Criterion 1's moves (right, right, down) each announce "B", "C", "F" by label. Fails: cells off the safe area, overlapping, an uncapped row, silent moves |
| AC6 `#2300.20ea469c` | `ac6-taste.test.ts` (1) | The check run (below) checks its scenario by replies, writes the three frames and prints their SHA-256s, then reads `TASTE.json`: none, or a call on other frames, fails `INCONCLUSIVE:`; `looks_wrong` fails; `looks_right` on exactly these frames passes. It judges no picture |

## The taste call

`ac6-taste.test.ts` is the check run. One scenario on the `["ABC", "DEF"]` fixture: Tab, `view` (the grid closed),
south, `view` (open on its first cell), south, right, south, `view` (after two letters, "A" and "B"). The replies first
show what the frames should: the focus on `initials` with `state.pad` null, then open on "A", then open on "B", and no
entry. Each `view`'s PNG, the canvas's own frame from the evidence store, is written unchanged to
`docs/evidence/2300/grid-closed.png`, `grid-open.png` and `grid-two-letters.png` (they must be three different
pictures), and each SHA-256 is printed. `tests/acceptance/2300/TASTE.json`, written by whoever records the call after
the frames are attached to the PR and shown in the session: `{"issue": 2300, "criterion": "#2300.20ea469c", "verdict":
"looks_right" | "looks_wrong", "who", "when": ISO 8601, "screenshots": {<each of the three names>: sha256}, "note"?}`.
A call stands while this run's three hashes equal the ones it names. No agent records a call it wasn't given; this job
wrote none.

## Readings where the issue leaves a choice

- **"At the step after start"**: start's press appends the entry, stamped at its flick or within one step, and the
  logic step that reads it is the first step at or after the stamp, or the one after (#541's reading).
- **"The track holds no entry for the presses before it"**: no `input` reply before start appends, and `track` holds
  one entry of the control.
- **"Opening the grid over a field that holds a committed "A""**: "A" typed with keys and committed by Enter, so the
  test doesn't lean on whether start closes the grid. **"Leaves "A""**: keys typed after east extend "A".
- **"Typing "ABCD" leaves "ABC""**: through the grid; the walk to "D" is right, right (from "A"), down to "F" (#539's
  nearest column), left, left. **"The notice naming the cap"**: an announcement of the control naming 3.
- **"A font with no "é""**: the hebrew face under a look with no fallback faces; the same document in the body face is
  checked presented, so the refusal is the font's.
- **"30, 60 and 144 frames a second"**: the scenario's `clock.refresh_hz`, the same calls at the same flicks each time.
  **"Replayed with no pad"**: the recorded track given to `logic` in a scenario with no pad input.
  **"Lands on another cell at 144"**: the held right lasts 100 ms, one press, so a focus that moves each frame lands
  about 3, 6 and 14 cells on at 30, 60 and 144 fps.
- **"Inside the safe area" and "no two cells overlap"**: boxes as `state.pad` evaluates them; touching edges don't
  overlap.
- **"Each of the first criterion's moves"**: right, right and down, landing on "B", "C" and "F"; opening the grid is no
  move, though it may announce "A".

## Not tested, because no criterion reaches it

A copy key as `pad` (each locale's own rows); north typing a space; up and left beyond the walks above; a grid whose
rows don't fit the view refused at check, beyond the 17-grapheme cap; drawing in the look's roles (the taste call's);
opening from an agent's or a synthetic press; a string handed to logic; the kit's pad part and its planted wrong entry.
They are follow-ups for the implementer's own tests.

## What the implementer adds outside this folder

- In `deep-show` and the input module: the text control's `pad` (the grid, its focus, typing, delete, space, commit and
  discard, its announcements, its drawing in the panel's frame), `state.pad`, the two check refusals, and the four
  planted names.
- `BASE-FAILURE.txt`, the run at the base. No `scripts/lanes.mjs` line is needed: `lane.json` runs the folder alone.
