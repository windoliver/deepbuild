# #539 AC6, a fresh draft: the pictures of a pick, the keyboard focus and the hover ghost, and the one taste call on them

A fresh draft of the test for #539's last criterion, tag `#539.95971461`, written blind at `b3aa8e541e` under Dogfooding
(docs/technical-design.md; AGENTS.md: Proof):

> Shown to you: screenshots of the 12 x 12 atlas grid with a pick, its keyboard focus on cell (3, 2) and the hover
> ghost, taken by the check run from the app at the reference window, with a recording of the pick, Tab focus and hover,
> are attached to the PR and shown to you in the session. Whether they look right is one taste call, recorded; without
> it the run stays INCONCLUSIVE, never PASS, and no criterion above reads a picture to judge it

**It has not been run.** Only the type check has. No picture has been drawn from this fixture yet, so what the tables
below say of the pictures is computed from the fixture, not seen.

## What the test does

`ac6-taste.test.ts` is one test:

1. `deep-show run` plays the scenario below. Its replies must say that the click wrote one entry of `place`, the pick
   `{set: 0, key: [7, 3]}`, and that the keys took the focus to `terrain#3,2`.
2. `deep-show screen` plays the scenario again up to one of its calls and draws the app's window 300 ms of scenario time
   after that call, 15 times: three screenshots and twelve frames of the recording. The boxes its answers give must put
   the block on the picked cell in each screenshot, and the ghost on the cell under the pointer in `hover.png`.
3. The pictures are written and their SHA-256s printed.
4. `TASTE.json` is read (The taste call).

It reads no pixel to judge anything. A taste criterion has no planted twin. Off macOS the window doesn't draw and the
test fails `INCONCLUSIVE:`.

## The scenario

The document is a figure of 378 × 244 u. Its atlas grid `terrain` is 12 × 12 square cells of 16 × 16 u, its corner at
(93, 26) u. The panel is 1512 × 976 points at the top left of the reference window (1512 × 982 points), so a u is 4
points and a cell 64 points. The grid covers 768 × 768 points from (372, 104), clear of the app's full-screen button.

| Input | What it does |
| --- | --- |
| a click at (120, 56) u from the grid's corner | picks cell (7, 3) |
| Tab | focuses cell (0, 0) |
| Right three times, Down twice | moves the focus to cell (3, 2) |
| the pointer over cells (6, 5), (7, 6), (8, 7) and (9, 8) | the ghost follows it |

## The pictures

They go in `docs/evidence/539-redraft-ac6/`, where git ignores pictures and recordings. Each is encoded again from its
pixels, so the same pixels give the same bytes with the same Node; a Node whose zlib packs them differently gives other
bytes and so asks for a new call. Cell (cx, cy) has cx cells to its left and cy cells above it.

| File | Drawn after | What it shows |
| --- | --- | --- |
| `pick.png` | the click | the grid with a solid red-brown block on cell (7, 3) |
| `focus.png` | the last Down | the same, and the app's dark focus outline around cell (3, 2) |
| `hover.png` | the last move | both, and the see-through ghost block on cell (9, 8) |
| `pick-focus-hover.apng` | the scenario's start, the click, then each key and each move | the same in motion: 12 frames, 2 a second |

The screenshots are 3024 × 1964 px, 2 device pixels a point. The recording is 1512 × 982 px.

## Choices

- **How a pick shows.** The issue gives a pick no look of its own, and a pick selects nothing. So a logic item, `board`,
  reads the pick control, as the first criterion has it, and lights that cell in a second atlas set, `picked`, above the
  terrain. The block in the pictures is what the rules made of the entry.
- **What the ghost is.** The same block at half opacity: a one-tile atlas set, `ghost`, placed by two drivers that read
  `controls/place/hover/0` and `/1`, the form the base's motion module takes a hover in. With no hover they write their
  fallback, which is off the page.
- **What proves the hover.** No reply of `deep-show run` shows a hover. `deep-show screen` answers with each item's box in
  the window, so the ghost's box is compared with the hovered cell's, worked out from the terrain's box in that answer.
- **The order.** The click comes with no pointer move before it, so no ghost covers the pick in `pick.png` and
  `focus.png`. `hover.png` shows all three at once, each on a cell of its own.
- **The focus outline** is the app's own. The fixture draws none. The row's name `terrain#3,2` is the base's, `<set>#<key>`.
- **The pointer** isn't in the pictures: the window is captured without one.
- **Helpers** come from `../542/helpers.ts`; `runScreen` comes from `../1217/helpers.ts`, which hands back the whole
  answer with its boxes.

## Run it

```sh
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/539-redraft-ac6
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/539-redraft-ac6
```

It builds `deep-show` and #544's assembler (`tests/acceptance/544/wat`) with cargo, and passes its own 30-minute timeout.
It runs alone (`lane.json`).

## The taste call

Attach the four files to the PR and show them to the owner. Whoever makes the call, or is given it by the owner, records
it in `tests/acceptance/539-redraft-ac6/TASTE.json`:

```json
{"issue": 539, "criterion": "#539.95971461", "verdict": "looks_right", "who": "…", "when": "2026-12-26T12:00:00Z",
 "screenshots": {"pick.png": "<sha256>", "focus.png": "<sha256>", "hover.png": "<sha256>", "pick-focus-hover.apng": "<sha256>"},
 "note": "…"}
```

`verdict` is `looks_right` or `looks_wrong`, `when` is an ISO 8601 time, and `screenshots` names the four files with the
SHA-256s the run printed. `note` is optional.

- No record, or one on other bytes or other files: the test fails `INCONCLUSIVE:` and names the files.
- `looks_wrong` on these bytes: it fails with the note.
- `looks_right` on exactly these bytes: it passes.

The job that wrote this test recorded no call.

## What was read

The issue's text. The design's sections on mark sets, atlas tiles, logic columns, controls, picks on rows and grid focus,
point controls, drivers, paint and logic. The suites `542/`, `548/`, `543/`, `543-redraft-4688/`, `1186/`, `1217/`, `3236/`
and `1371-redraft-ac9b/`, for the form of a taste test, the helpers and fixtures the base already takes. At the base, for
the surfaces only, `crates/deep-show/src` (`window.rs`, `picks.rs`, `input.rs`), `crates/deep-canvas/src/scope.rs`,
`crates/deep-canvas-motion/src` (`hover.rs`, `doc.rs`, `view.rs`), `crates/deep-canvas-input/src/rows.rs`,
`crates/deep-canvas-marks/src/atlas.rs`, `crates/deep-marks-raster/src/lib.rs` and `crates/deep-logic/src` (`piece.rs`,
`play.rs`, `checks.rs`, `bindings.rs`). The base also holds `tests/acceptance/539-oracle/` and `539-oracle-redraft/`; neither
was opened.
