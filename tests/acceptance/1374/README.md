# Acceptance tests for #1374: labels along lines

Written first, from issue #1374 (its Scope, its Fields, its seven acceptance criteria and its Proof line: "The placement
rows, the ink measurement and the planted flip, occupancy and spacing failing"), the design sections it names and base
commit `725132a902` ("Merge pull request #5867 …", origin/main), by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

## What was read

- The issue, live (`gh issue view 1374 --repo windoliver/deepbuild`). Seven criteria; the seventh is the taste call.
- `docs/canvas-primitives.md` at the base: Labels `label@1`, `labels@1` (`label.along`, the placement row and its
  closed list of reasons, the stretch order, `too_long`, `bend`, walking a left-pointing stretch backward, occupancy per
  glyph box) and Text `text@1`. `docs/technical-design.md`: Dogfooding, and its Wrong programs paragraph.
- At the base: AGENTS.md; `crates/deep-canvas-graph/src/labels.rs` (the placer: anchors, the occupancy bitmap, buckets);
  `crates/deep-marks-render/src/graphs.rs` (how a `label@1` is read, aimed and drawn as a text) and `lib.rs`'s `labels`
  command; `raster.rs`'s label board and text answers; the look `clean`'s roles; the merged suites
  `tests/acceptance/399/` (README, `labels.test.ts`, `helpers.ts`: the `labels` subcommand) and `tests/acceptance/496/`
  (README: per-glyph answers of a text, the taste record), and `5815/` and `307/` for the binary helper and
  `lane.json`; `scripts/proof-change.mjs` (criterion IDs).

## Run

```sh
npm ci                     # once, if node_modules is missing
npx vitest run --root tests/acceptance/1374 --no-file-parallelism --testTimeout=600000
npx tsc -p tests/acceptance/1374/tsconfig.json
```

Each file builds `deep-canvas-render` once before its tests (`cargo build --locked --bin deep-canvas-render`, debug,
with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless set, honoring `CARGO_TARGET_DIR`) and copies it out,
or runs the one `DEEP_BIN_DIR` holds when that is set. Every test of a file fails when its build fails. The files start
cargo, so the suite runs alone (`lane.json`). Every `it` passes `TIMEOUT` (30 min). Nothing is timed. Everything runs
headless on the CPU, on any platform. Node built-ins and vitest only. A run with `--root` leaves Vitest's cache in
`tests/acceptance/1374/node_modules/.vite`, which is not part of the suite.

## The surface under test

The issue names fields, reasons and planted programs but no command. These tests extend `deep-canvas-render labels`
(#399's: `{"doc", "look", "path": [{"zoom", "t"?}], "planted"?}` → `{"ok": true, "steps": [{"zoom", "bucket", "t",
"folded", "labels": {id: row}}]}`, #391's JSON lines: one object in per stdin line, one out per line, in order, exit 0;
an unknown `planted` value answers `bad_input`) and `deep-canvas-render raster` (#381's and #496's: `{"out", "doc",
"look", "t", "planted"?}`, a PNG of the document at scale 1 written to `out`). No binary or command is added. Every test
sends one stop, `{"zoom": 1}`, so view px are document u. **Every name below that the issue or the design doesn't give
is this job's choice** (each is listed again under Choices); the implementer builds exactly these, or a dispute goes to
a blind redraft.

### `label@1` along a line

`params.along: {path, side, offset, stretches, max_bend, repeat}`, the design's names and defaults (`side: above`,
`offset: 3`, `stretches: 7`, `max_bend: 30`, `repeat: none`), with `path` the ID of a `path@1` item. A label that sets
`along` sets no `target`. Two face fields, beside `text`: **`font`** (a text@1 font role, `body` by default) and
**`font_size`** (px, 12 by default, the base's label size).

### `labels`: each label's row

As at the base (`state`, `box`, `opacity`), plus:

| Field | When | What |
|---|---|---|
| **`reason`** | a folded label | one of the design's closed list (`collision`, `priority_lost`, `outside_frame`, `avoid`, `occluded`, `bend`, `too_long`, `missing_glyph`, `no_anchor`); `null` or absent on a placed label |
| **`candidate`** | a placed label along a line, without `repeat` | the stretch it took: `"1/2"`, `"1/4"`, `"3/4"`, `"1/8"`, `"3/8"`, `"5/8"` or `"7/8"` |
| **`glyphs`** | a placed label along a line | one row per glyph drawn, every copy's, a space's included |
| `box` | a placed label along a line | the run box: the smallest box holding all its glyph rows' `box`es |

A glyph row is `{grapheme, copy, advance, center, angle, box}`:

- `grapheme`: the index of the glyph's grapheme in `text` (UAX #29), from 0.
- `copy`: which copy of a repeated label it belongs to, 0, 1, … along the line; 0 without `repeat`.
- `advance`: its advance in px, as shaped.
- `center`: `[x, y]`, the midpoint of its advance on its baseline, in view px.
- `angle`: the direction its baseline runs, in degrees in (−180, 180]: 0 is +x, 90 is +y (down). An upright glyph is
  within ±90°.
- `box`: `[x, y, w, h]`, the axis-aligned box it marks in occupancy, in view px, padding left out.

### Planted programs

Each is a `planted` value of the command named, a wrong program reachable only there, run through the same check the
real program passes.

| Name | Command | Criterion | The wrong program |
|---|---|---|---|
| `flips_each_glyph` | `labels` | 1 | a stretch whose mean tangent points left isn't walked backward: each glyph is turned 180° where it stands, so the run keeps the line's order, right to left |
| `run_box_occupancy` | `labels` | 4 | occupancy marks one box per run (its run box) instead of each glyph's box |
| `spaced_by_centers` | `raster` | 6 | a name along a line sets its glyphs' centres an equal step apart (the run's advance ÷ its glyphs) instead of each at its pen position plus half its advance |

AC2, AC3 and AC5 name no twin; each test fails on the wrong program its criterion states (a stretch taken across the
corner, no fold on a long label, a single copy or a whole label folded by one collision), so none is planted.

## Documents

The figure envelope as #399's suite writes it (`{format: 1, id, profile: "figure", title, description, size, layers,
items}`, items `{id, kind, layer, name, order, params}`), generated in the test files from these fixed figures. Lines are
`path@1` polylines (`M … L …`) stroked in a role of the look `clean`.

| Test file | Line(s) | Label(s) |
|---|---|---|
| `upright.test.ts` | `river`: (560, 200) → (440, 188) → (320, 204) → (200, 192) → (80, 200), drawn east to west | `river-name`, "Silver River", the default face |
| `stretches.test.ts` | `trail`: 150 px east from (60, 250), then 150 px at 60° up and east (a 120° corner at 150 px); 15 legs of 40 px from (60, 160), alternately up and down at 45° (a 90° switchback every 40 px); a straight 124 px and 120 px line | `trail-name`, "Ridge Trail" in `mono` at 50/3 px: 11 graphemes of 10 px, 110 px |
| `occupancy.test.ts` | `inner-ridge` and `outer-ridge`: arcs about (400, 400) of radius 200 and 260, each 130 px long, centred on 225° (the up-left quarter), as 16 chords | `inner-ridge-name`, "Ridge Trail" (110 px), and `outer-ridge-name`, "Long Ridge" (100 px), in `mono` at 50/3 px |
| `repeat.test.ts` | `road`: (50, 150) → (2050, 150) | `road-name`, "River Road", `repeat: {every: 400}`; the second test adds a `rect@1` `mill` |
| `ink.test.ts` | `river`: (40, 150) → (600, 150) | `river-name`, "Silver River" at `font_size` 24 |
| `taste.test.ts` | `fixtures/valley-map.json` (below) | five names along rivers, ridges and a road |

## Criteria to tests

Each test's name starts with its criterion's ID (`AC<n> #1374.<sha8>`, as `scripts/proof-change.mjs` computes it).

| Criterion | File (tests) | What it asserts, and the wrong program each fails on |
|---|---|---|
| AC1 `#1374.81addda7` | `upright.test.ts` (2) | on the line drawn right to left, `river-name` places, draws every letter, every glyph's `angle` is within ±90° (fails a run set upside down) and grapheme 0's `center` is left of every other glyph's (fails a run read right to left); the planted `flips_each_glyph` fails that check, naming `grapheme 0 ("S")` |
| AC2 `#1374.6a9d8441` | `stretches.test.ts` (2) | on the cornered 300 px trail the 110 px label (its glyphs' advances sum to 110 within 0.01) places with `candidate` `1/4` or `3/4`, every adjacent-glyph turn (the change of `angle` from grapheme k to k + 1) at or under 30° (fails a stretch across the corner, the middle one, tried first); on the switchbacks it folds with reason `bend` (fails a placer that ignores bends, or folds with another reason) |
| AC3 `#1374.e26e1f86` | `stretches.test.ts` (1) | the 110 px label folds with reason `too_long` on a 120 px line (0.9 × 120 = 108) and places on a 124 px one (0.9 × 124 = 111.6), so a rule at another ratio, or at the path's own length, fails |
| AC4 `#1374.b22dd4e8` | `occupancy.test.ts` (2) | both ridge names place, their run boxes overlap, no glyph box of one overlaps a glyph box of the other, and the inner name curves; the planted `run_box_occupancy` folds exactly one, and the both-placed check fails naming it |
| AC5 `#1374.afb27354` | `repeat.test.ts` (2) | the road carries 5 copies, each copy's grapheme 0 400 px from the one before within 1 px (fails no repeat, or another spacing); with a `rect@1` over the middle copy's glyph boxes, 4 copies remain, the four it misses within 0.01 px of where they were and none where the hit one was (fails a collision that folds the whole label, moves the hit copy, or shifts the others) |
| AC6 `#1374.e879dc34` | `ink.test.ts` (2) | `raster` of the straight river: 11 ink runs above the line, and the gap between runs 6 and 7 (the word gap) at least 2 × the largest other gap; the planted `spaced_by_centers` fails the same measure |
| AC7 `#1374.26e22626` | `taste.test.ts` (1) | draws the valley map, then reads the record only; no record, or one on another picture, is INCONCLUSIVE, never PASS (The taste call) |

## Choices where the issue is open

1. **Surface.** `labels` for placement, because #399 reached the placer there and its rows are the design's placement
   rows; `raster` for pixels (AC6) and the taste picture, because it draws labels where the view does.
2. **`along` in place of `target`.** The design gives `label.along {path: ID[#row], …}` and a label's `target`; a label
   along a line names its line in `along.path`, a `path@1` item's ID, and sets no `target`. `#row` isn't used here.
3. **`font` and `font_size`.** "A 110 px label" needs a run of known width. `font` takes text@1's roles; `font_size` is in
   px (the base sizes a label's face from its box, 12 px by default). `mono` at 50/3 px advances 10 px a grapheme
   (JetBrains Mono's 600 of 1,000), which the tests read from the glyph rows' `advance` before judging anything.
4. **The row's new fields** (`reason`, `candidate`, `glyphs`, the run `box`) and the glyph row's fields, as named above.
   `candidate` and `reason` are the design's placement row's own names.
5. **A stretch's place.** A candidate f puts the run's midpoint at arc length f × the line's free length from its start;
   unobstructed, the free length is the whole line, so on the 300 px trail 1/4 is centred at 75 px and 3/4 at 225 px.
   Read the other way (the run's start sliding over what the run leaves of the line), both quarters would cross the
   corner at 150 px, and the criterion says one of them fits.
6. **"A 120° corner"** is the angle between the two legs, so the line turns 60° there. **"Every adjacent-glyph turn"**
   is the change of `angle` between graphemes k and k + 1 of the run, wrapped to ±180°.
7. **"A path with no fitting stretch"** is 600 px of 40 px legs turning 90° each: every 110 px stretch crosses at least
   two switchbacks, and every candidate lies on the line, so only `bend` can refuse them. 90° rather than 60° keeps the
   refusal whether a turn is read at glyph midpoints or between chords.
8. **"Wider than 0.9 × its path"** compares the run's advance with 0.9 × the whole line's length.
9. **AC4's labels** are concentric arcs 60 px apart, each just longer than its name, so the planted occupancy has no
   stretch to move the second name to; placement order is the design's (priority, then ID), so the plant folds
   `outer-ridge-name`, and the test names whichever folds. Boxes overlap when they share interior area.
10. **A copy's place** is its grapheme 0's `center`; "400 px apart" is the distance between consecutive copies'. The
    collision is a `rect@1` (a mark, which labels avoid) covering the middle copy's glyph boxes, built from the first
    answer; the hit copy is removed, not moved.
11. **Ink runs.** Above the line only (rows y < 148; the line is stroked 1.5 px at y 150): a pixel is ink where its
    luminance differs from the ground's (pixel (0, 0)) by at least half the largest difference there; a column holding
    ink is inked; a run is a stretch of inked columns and a gap the columns between two runs. "Silver River" has 11
    letters, so the word gap is the gap after the sixth run. The name is set at 24 px: on the base, a text@1 "Silver
    River" in the body face read by this rule gives 11 runs and a word gap 2.25 to 3 × the largest letter gap at every
    sub-pixel placement tried (`BASE-FAILURE.txt`), where 16 px reached exactly 2.
12. **The taste picture** is `rivers-and-ridges.png`, raster's drawing of `fixtures/valley-map.json` at t 0 in the look
    `clean`.

## Criteria out of reach

- **AC7's "attached to the PR and shown to you".** `taste.test.ts` draws the picture and reads the record; it can't see
  where the picture was shown, and holds INCONCLUSIVE until the record exists.

## Scope not under a criterion

`side: on | below`, other `offset`, `stretches` and `max_bend` values, `ID#row` paths, the eighths' order past the
quarters, the screen path recomputed per bucket, plate height on a plate and screen-size glyphs there, the row's `by`
and `overlap`. No criterion states an observation for them, so these tests don't check them; they are follow-ups for
the implementer's own tests.

## The taste call

`taste.test.ts` draws `fixtures/valley-map.json` with `raster`: Silver River drawn east to west, Mill Brook joining it
from the south (named below its line), East Ridge and Long Ridge curving one inside the other, and River Road named
every 400 px. It copies the PNG raster wrote, byte for byte, to `target/acceptance/1374/rivers-and-ridges.png` and
prints its SHA-256. That picture is attached to the PR (`node scripts/evidence-media.mjs push 1374 <file>`) and shown
to the owner in the session; that is the implementer's, outside any test. The answer is recorded in
`tests/acceptance/1374/TASTE.json`, the one file anyone adds to this folder after this commit, and only to record it:

```json
{"issue": 1374, "criterion": "#1374.26e22626", "verdict": "looks_right" | "looks_wrong", "who": string,
 "when": "ISO 8601 time", "screenshots": {"rivers-and-ridges.png": sha256}, "note"?: string,
 "maker": {"person": string} | {"agent": {"model": string, "session": string | null}}}
```

No record, or a call on another SHA-256, is INCONCLUSIVE; `looks_wrong` fails; `looks_right` on exactly this run's
picture passes. No other test reads a picture to judge it.

## At the base

`labels` and `raster` refuse a `label@1` that sets `along` and no `target` (`bad_doc` at its `params/target`);
`labels` answers `bad_input` to `flips_each_glyph` and `run_box_occupancy`, and `raster` to `spaced_by_centers`. All
12 tests fail at the base on their own assertions (`BASE-FAILURE.txt`), run at `725132a902`.
