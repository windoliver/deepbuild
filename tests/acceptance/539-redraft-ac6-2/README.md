# #539, criterion #539.95971461: the pictures of the pick, the keyboard focus and the hover ghost, and the one taste call (blind redraft)

> Shown to you: screenshots of the 12 x 12 atlas grid with a pick, its keyboard focus on cell (3, 2) and the hover
> ghost, taken by the check run from the app at the reference window, with a recording of the pick, Tab focus and hover,
> are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without
> it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it

**Not run.** This job built and ran nothing: no `cargo`, no `deep-show`, no vitest. Its one check is the type check,
`node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/539-redraft-ac6-2`, which is clean. Nobody has seen
these pictures yet. The coordinator reported one fact from the base's own program: it refused the first draft's document
at `present`, with `number_unsourced` on each of the 24 numbers beside the grid. They are now marked as names. This job
hasn't run the corrected document either.

Written blind from the issue's text, the design (`docs/canvas-primitives.md`: Control; Control: picks on rows and grid
focus; Control: point; the logic sections), `AGENTS.md`, `GLOSSARY.md` and the base, main at `b3aa8e541e`. For call and
reply shapes it read the base's crates and other issues' suites, mostly #307, #378, #542, #543 and #548.
`tests/acceptance/539-oracle/` and `539-oracle-redraft/` are in the base and were not opened.

## What the test does

`ac6-taste.test.ts` is one test, through `deep-show run` and `deep-show screen`. The document's panel fills the
reference window, 1512 × 982 points.

1. It plays one scenario: the document presented; a click on cell (7, 3); Tab; Right three times and Down twice; five
   pointer moves, over (5, 8), (6, 8), (7, 8), (8, 8) and (9, 8).
2. It checks the replies of `run`, and reads no picture:
   - the document is presented with no error;
   - the click appends one entry, `place` with `{set: 0, key: [7, 3]}`;
   - the logic item, stepped on that input track, turns cell (7, 3) gold and no other;
   - the focus is on (0, 0) after Tab and on (3, 2) after the arrow keys.
3. It draws the app's window with `screen` after prefixes of the same calls, each 300 ms later on the scenario's clock.
   Where the ghost shows, `screen`'s reply lists the boxes of the items it drew, and the box of `ghost` must be the box
   of the cell under the pointer.
4. It writes the pictures, prints their SHA-256s and reads the taste call.

## The pictures

They go to `docs/evidence/539-redraft-ac6-2/`, where git ignores pictures. Each is encoded again from its pixels, so the
same pixels give the same bytes. Each screenshot adds to the one before.

| File | Shows | Size |
| --- | --- | --- |
| `grid-pick.png` | the grid after the click: cell (7, 3) is gold | 3024 × 1964 px |
| `grid-focus.png` | the same after the arrow keys: the focus outline on (3, 2) | 3024 × 1964 px |
| `grid-hover.png` | the same after the last move: the ghost on (9, 8) | 3024 × 1964 px |
| `pick-focus-hover.apng` | the recording: the grid, the pick, Tab, each arrow key, each move; 13 frames, 2 a second | 1512 × 982 px |

The numbers along the top are a cell's first index and those down the left side its second, so a person can find (3, 2).
Each names a column or a row and measures nothing, so its text carries `name: true` (design: Honest numbers).
The system's pointer isn't in the pictures: `screen` draws the app's window alone. The tab at the window's top left
names the session of #542's helpers.

## The taste call

Whoever makes the call attaches the four files to the PR (`node scripts/evidence-media.mjs push 539 <file>…`), shows them
in the session and records the answer in `tests/acceptance/539-redraft-ac6-2/TASTE.json`, with the hashes the run printed:

```json
{
  "issue": 539,
  "criterion": "#539.95971461",
  "verdict": "looks_right",
  "who": "<who made the call>",
  "when": "<ISO 8601 time, with its zone>",
  "screenshots": {
    "grid-pick.png": "<sha256>",
    "grid-focus.png": "<sha256>",
    "grid-hover.png": "<sha256>",
    "pick-focus-hover.apng": "<sha256>"
  },
  "note": "<optional>"
}
```

- No file, or a call on other bytes: the test fails with `INCONCLUSIVE:` and names the files.
- `"verdict": "looks_wrong"` on these bytes: it fails with the note.
- `"verdict": "looks_right"` on exactly these bytes: it passes.

This job recorded no call and wrote no `TASTE.json`.

## Choices where the issue and the design leave something open

- **The grid.** The first criterion's: 12 × 12 cells of 16 × 16 u, and its pick, (7, 3). It is drawn at 4 points a unit,
  so a cell is 64 points wide. The page is 378 × 245.5 u, the reference window's own shape, so a cell's place in the
  window is exact.
- **What shows the pick.** A pick writes an entry and selects nothing, so by itself it changes no pixel. The logic item
  `rules` reads `place` and writes the grid's `tile` column: two greens in a checker, and gold for the last cell picked.
- **The ghost.** A dark square at 35% opacity, one cell large. Two drivers take its place from the hover of `place`;
  with no hover their fallback puts it off the page.
- **The focus.** `focus: {}` and nothing else: the outline is the app's own.
- **Where the pointer goes.** Along row 8, clear of the pick and the focus, so `grid-hover.png` shows the three apart.
- **What the replies call things.** From the base, not from the issue: `appended` on an input's reply, the focused cell
  as the numbers after `#` in `state.focus`, `rules.tile` in the `logic` reply, `items` in `screen`'s reply, and
  `controls/place/hover/0` and `/1` with `fallback` in a driver.
- **What is left out.** The announcements, the empty selection, the golden and the export without the ghost, and the
  planted programs belong to the other five criteria. This one names no planted program.

## What a run needs

macOS with a Metal GPU (elsewhere the test fails with `INCONCLUSIVE:`) and cargo, for `deep-show` and for #544's
assembler, which turns the logic item's text into WebAssembly. `lane.json` makes the suite run alone, since it draws on
the GPU. It draws 16 windows, at about 4 s each by #543's README, after the builds.
