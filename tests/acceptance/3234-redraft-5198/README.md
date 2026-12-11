# Blind redraft of #3234's `drawnIn` (#5198): drawn whole is read from the drive's frame

Written first and blind, at base commit `38fdb42f5e` (main, holding #5148's fix and #5148's suite), from issue #5198
(its body and three acceptance criteria), the bodies of #3234 and #5148, the design and the base's code, before any
implementation of #5198. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- Issue #5198; issues #3234 and #5148, bodies only.
- The design as `node scripts/design-section.mjs --issue 5198` prints it (Question card; An ask, and your answer getting
  back) and docs/technical-design.md's Dogfooding section. `--issue 3234` printed BLOCKED (#3234 is closed).
- AGENTS.md, GLOSSARY.md.
- The first draft `tests/acceptance/3234/` (README, helpers.ts, every test, BASE-FAILURE.txt), its redrafts
  `3234-redraft-ac3/` and `3234-redraft-ac6/`, `tests/acceptance/5148/`, and the helpers they import (#16, #26, #1101,
  #1461, #1463, #1808); `scripts/lanes-lists.mjs` (how a redrafted file is marked) and `scripts/proof-change.mjs`
  (`criterionId`).
- At the base, for surfaces only: `crates/deep-app/src/card/ask_page.rs` (the plant `ask-page-fixed-lane`),
  `card/pictures_drawn.rs` (the card's own judge), `card.rs` (`Card::evidence`: how a picture is laid out and painted),
  `pictures.rs`, `question.rs` (`drawn`, `picture_held`), `plain.rs` (`planted`), `crates/deep-replica/README.md` and
  `src/drive/{mod,see,png_file}.rs` (`see`, and `screenshot`, the drive's frame), and the look's sizes
  (`crates/deep-canvas-marks/looks/clean.json`).

## The judge, redrafted

The first draft's `drawnIn` (`tests/acceptance/3234/helpers.ts`) reads a picture as drawn whole when its node
`picture:<sha256>` lies inside the window and inside every enclosing node with a size. A column 0 pt wide has no size,
so it is skipped, and a picture laid out inside it reads as drawn whole though no pixel of it is on screen.

This folder's `drawnIn` (`helpers.ts`) keeps the first draft's surface for where a picture is and how big (the node
`picture:<sha256>`, its `bounds` in device pixels, its scale `bounds` width ÷ the picture's width in pixels) and reads
whether it is drawn whole from the drive's frame: `deep-drive`'s `screenshot` of the window (`{call: "screenshot",
screenshot: {target: "window"}}`), taken right after the `see` it is read with, with no input or wait between. A
picture is drawn whole in a sample when:

1. its node's bounds lie inside the window (1 px of slack, as the first draft), and
2. every pixel of the frame inside those bounds, 1 px in from each edge, shows the picture there: each of its red,
   green and blue values lies within 8 code values of the range the picture's own pixels take over the 4 × 4 texels
   around the point that pixel maps to (the picture read from the hub's evidence store, where the app reads it). The
   1 px and the texel neighbourhood allow for the edge's antialiasing and the filter of a scaled draw; nothing else.
   At the base the clean 960x640 page draws its picture with all 62,964 such pixels equal to the picture's own.

A picture cut by a scroll area's edge, covered by another element, clipped by a column of no width or not painted
fails 2. The trace (`Trace`) is the first draft's, judged by this `drawnIn`: shown once samples draw it whole at half
its size or more across the arming interval (500 ms) unbroken. `firstDraftJudge` wraps the first draft's `drawnIn`,
imported unchanged, so a test can read the same samples both ways.

## Surfaces the implementation must provide

None beyond the base's for the judge: `see` and `screenshot` of `deep-drive` (#124), the nodes `picture:<sha256>`,
`card-option:<id>` with value `armed`, `<left> of <all> not shown yet` (#3234), and the page's `lane`, options and box
(#5148), all as the first draft and #5148's suite name them. Every screenshot is an RGBA or RGB PNG, 8 bits a channel,
of the window at its device size; else the run is BLOCKED.

## Plants

Each is selected by `DEEP_HUB_PLANT=<name>`, read through `deep_app::plain::planted` in `deep-drive`'s `env-plants`
build (#1101's `driveBin(true)`).

| Plant | Exists at the base | Behaviour | Fails |
|---|---|---|---|
| `ask-page-fixed-lane` | yes (#5148) | the ask's page keeps the lane in a fixed-width column, `lane + 2 × space(4)` (768 pt), beside the evidence, which takes what's left: 0 pt at 960x640 | #5148 AC1 (and is #5198 AC1's 0-pt column) |
| `arms-at-presentation` | yes (#3234) | the accepting option arms on the arming interval alone, whatever pictures were shown | #3234 AC1, naming the two hashes below the fold |
| `zero-column-arms` | no: #5198 adds it | the ask's page lays out as under `ask-page-fixed-lane`, so at 960x640 the evidence column (`card-evidence`) is 0 pt wide, the picture's node is laid out 96 pt wide (scale 0.6) inside the window, and no pixel of it shows; and the card judges a picture drawn whole by its bounds against the window alone, not the window and the evidence column (`Card::frame_drawn`'s `shown` is the window), so the accepting option arms after the arming interval | #3234 AC1's judge, naming the picture (#5198 AC2) |

At the base, `ask-page-fixed-lane` at 960x640 lays `card-evidence` out at `[520, 0, 0, 1280]` device px and the
picture's node at `[552, 32, 192, 120]`; 0 of the 22,420 pixels inside it, 1 px in, show the picture, and the card
stays `presented` (BASE-RUN.txt). `zero-column-arms` is that page with a card that arms.

## Criteria to tests

IDs are `criterionId` in `scripts/proof-change.mjs`. Each test's title starts with its criterion and ID.

| Criterion | Test | Wrong programs it fails on |
|---|---|---|
| #5198 AC1 `#5198.38a4112c` | `column.test.ts` AC1: with `ask-page-fixed-lane` at 960x640, the picture's node lies inside a node 0 pt wide (`card-evidence`), and the redrafted judge reads it drawn whole in no sample | a judge that skips enclosing nodes with no size and reads no pixel: the first draft's (the twin) |
| #5198 AC1 | `column.test.ts` AC1 wrong program: the first draft's `drawnIn`, on the same samples, reads the picture drawn whole inside that column, naming it | (the twin itself: it passes only while the first draft's judge is wrong on this run) |
| #5198 AC2 `#5198.5cce1672` | `column.test.ts` AC2: with `zero-column-arms` at 960x640, premise: the picture's node lies in a 0-pt column, the accepting option arms, and the first draft's AC1 judge passes the card; then #3234 AC1's judge on the redrafted trace fails it, naming the picture | `zero-column-arms` passing the redrafted judge; a build without the plant (the base) fails its premise |
| #3234 AC1 `#3234.3085aabe`, #5198 AC3 | `fold.test.ts` AC1: the first draft's AC1 run (four 800 × 700 pictures at 1512x982, two below the fold; 2 of 4 not shown; a press writes nothing; scrolled into view; armed; one answer) with the redrafted judge | `arms-at-presentation` (the twin); a redrafted judge that never reads a picture whole (the premise and the wheel fail) |
| #3234 AC1, #5198 AC3 | `fold.test.ts` AC1 wrong program: `arms-at-presentation` fails, naming exactly the two hashes below the fold | a build without the plant (nothing is named) |
| #5148 AC1 `#5148.7a4fb237`, #5198 AC3 | `column.test.ts`: at 960x640 the picture is drawn whole in the drive's frame at half its size or more for the arming interval, and the accepting option arms | `ask-page-fixed-lane` (the twin below); a too-strict judge |
| #5148 AC2 `#5148.de4526fe`, #5198 AC3 | `column.test.ts`: the same run's lane, both options and the box end inside the window's right edge (the first draft's judge, unchanged) | `ask-page-fixed-lane` (the lane and its card end at 1004 pt) |
| #5148 AC3 `#5148.2d7bfc46`, #5198 AC3 | `column.test.ts`: the `ask-page-fixed-lane` run fails #5148 AC1's judge, naming the picture | a build that doesn't plant it |

Three replica runs at 960x640 serve `column.test.ts`: one plain (#5148 AC1, AC2), one with `ask-page-fixed-lane`
(#5198 AC1 and its twin, #5148 AC3), one with `zero-column-arms` (#5198 AC2). `fold.test.ts` makes two at 1512x982.

## How AC3 is proven

"#3234's and #5148's suites pass on main with the redrafted judge" is read as: every test of #3234's and #5148's
criteria that judges what was drawn by this folder's `drawnIn` passes on main's head with the implementation, plants
included; and the first-draft files this redraft supersedes are marked redrafted in the lanes, while those it leaves
standing pass on main as they are.

- Here, each redrafted test of #3234 and #5148 carries AC3's ID `#5198.f64a5b3c` beside its own: `fold.test.ts`'s two,
  `column.test.ts`'s three of #5148. They pass at the base, which is main with #3234 and #5148 merged (BASE-RUN.txt).
- AC3 fails on a redrafted judge that faults a right program: one that never reads a picture whole fails the clean
  runs of #3234 AC1 and #5148 AC1; one that reads every node whole fails #5198 AC1.
- The standing first-draft files (below) are the implementing side's run on main; cite it in the PR.

## What this redraft supersedes

For the implementing side to mark in `scripts/lanes-lists.mjs`' `redrafted` (file → `tests/acceptance/3234-redraft-5198/`):

| First-draft file | Criteria superseded | Why |
|---|---|---|
| `tests/acceptance/5148/fit.test.ts` | #5148 AC1, AC2, AC3 (the whole file) | AC1 and AC3 judge by the first draft's `drawnIn` ("#5148's AC1 tree check", #5198); AC2 reads the same run, so the file is superseded whole and AC2 runs here unchanged |
| `tests/acceptance/5148/helpers.ts` | (its only user is `fit.test.ts`) | as above |
| `tests/acceptance/3234/card.test.ts` | #3234 AC1 only (its `AC1` describe) | #5198 AC2 names #3234's shown criterion, read here as AC1 (Readings 2). The file's AC2 test stands; its AC6 test is already superseded by `3234-redraft-ac6/`; the file is already kept by hand |

## What stands on the first draft's judge

These read `drawnIn` from `../3234/helpers.ts` unchanged (or a copy of it) and were not re-judged here. Each draws at
the reference window, where main never lays the evidence column out 0 pt wide (its minimum is `page_min / 2`, 320 pt,
`card/ask_page.rs`); no criterion of #5198 names them, and a later redraft may move them to this judge: #3234 AC2
(`card.test.ts`), AC3 and AC4 (`3234-redraft-ac3/answer.test.ts`), AC6 (`3234-redraft-ac6/`, its own copy), AC7
(`batch.test.ts`), AC10's idle test (`budgets.test.ts`) and AC11 (`shown.test.ts`).

## Readings, where the issue leaves a choice (a redraft may revisit them)

1. **"Where the picture's pixels show in the drive's frame"** is read as every pixel inside the node's bounds, 1 px in,
   matching the picture as drawn there, not a share of them: "drawn whole" admits no part hidden. The node still says
   where the picture is and its scale; the frame says whether it shows.
2. **"#3234's shown criterion"** is AC1 `#3234.3085aabe`: its judge is the one that names pictures a card armed
   without showing (`armedEarly`, "armed with pictures not shown"), which is what a page drawing into a 0-pt column
   and arming anyway does. #5148's README (Readings 3) calls this "#3234's arming rule to catch". AC2 of #3234 is
   about the scale a draw counts at, not whether it shows.
3. **The 0-pt column of AC1** is the one the base already draws: `ask-page-fixed-lane` at 960x640 (#5148), on
   #5148's fixture (one 320 × 200 px picture, "Which header for the checkout page?"). A column is 0 pt wide when an
   enclosing node of the picture's node is under 1 pt wide and has a height.
4. **AC2's plant** draws into the same 0-pt column and arms anyway; the test checks first that it is the wrong program
   the issue names (the first draft's AC1 judge passes it), so a plant that hides its picture from the tree as well
   fails its premise, not the criterion.
5. **#3234 AC1's run** is the first draft's, step for step, with each sample a `see` and a screenshot; only the judge
   changed. The wheel's target is still a picture's node.

## How to run

With cargo first on `PATH` (`/opt/homebrew/opt/rustup/bin`), on macOS:

```sh
npm ci --ignore-scripts && npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3234-redraft-5198 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/3234-redraft-5198/tsconfig.json
```

- **Builds.** `deep-drive` comes from #1101's `driveBin`: `--features deep-app/test-confirm`, and with `env-plants`
  for the plants, built in a grant of `scripts/throttle.mjs build` into this checkout's `target/` and copied out to
  `$TMPDIR/da1101-bin-<uid>-<checkout>/`, reused while newer than every Rust source. `deep-hook` and `deep-evidence`
  are built when missing. A cold build is long: build them first under `scripts/lease`.
- **Folders and processes.** Every HOME is a temp folder (#16's `makeHome`); the replica runs in the world's HOME and
  reads the pictures from that HOME's evidence store, as the judge does. Only what a test started is stopped, by PID.
- **Lane.** `lane.json`: alone (binary), both files slow, nothing timed: every wait is on the replica's clock.
- Vitest writes `node_modules/.vite/` under `--root`; delete it before committing.

## Files

- `helpers.ts`: IDs, plants, the PNG reader, the frame, the redrafted `drawnIn` and its trace, the replica at a size,
  #3234 AC1's arming judge, #5148's run and its judges. It imports the first draft's world, readers and `drawnIn` from
  `../3234/helpers.ts`, and copies and trims #5148's run and edge judge.
- `column.test.ts` (#5198 AC1, AC2; #5148 AC1, AC2, AC3), `fold.test.ts` (#3234 AC1), `lane.json`, `tsconfig.json`,
  `BASE-RUN.txt`, `BASE-FAILURE.txt`.
