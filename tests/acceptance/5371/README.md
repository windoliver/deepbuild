# Acceptance tests for #5371: the terminal tab draws bold in JetBrains Mono Bold

Written first and blind, at base commit `5f4657f3b4` (origin/main), from issue #5371 (its Change, four acceptance criteria
and Not in scope) and the base, before any implementation. `node scripts/design-section.mjs --issue 5371` links no
section. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding). `TASTE.json` is the one file here a person's call changes.

## What was read

- Issue #5371 (body) and its design-section output (none linked).
- At the base: `crates/deep-text/src/fonts.rs` (`FACES`, `Face::bytes`, `face_of`), `crates/deep-text/src/shape.rs`
  (`register`: a family's faces register from the font folder), `crates/deep-fonts/src/lib.rs` (`folder`: the faces are
  read from a `fonts` folder beside the binary, else the checkout's `crates/deep-text/fonts`), `crates/deep-app/src/cells.rs`
  (the Terminal tab's grid: 8 × 16 pt cells, one mono label per row piece, bold spans at weight 700, tracking from the
  mono face's advance), `crates/deep-canvas-cells/src/emulator/cell.rs` (`pieces`), `crates/deep-shell/src/ui/glyph_tiles.rs`
  and `crates/deep-replica/src/drive/{glyphs.rs,see.rs,locate.rs,mod.rs}` (`see`'s runs, `probe` `{item}`'s `box`, the
  `screenshot` reply).
- The suite `tests/acceptance/5299/` (README, helpers, tests, TASTE.json, lane.json), whose replica driver this suite
  copies into its own `helpers.mjs`. #1498's fixture record is used here, read only.

## Why pixels and the font folder

No surface at the base names the face file that drew a glyph: `see`'s runs carry the family (`JetBrains Mono`) and the
weight asked for (700), which are the same for Medium and Bold. The replica reads its faces from a `fonts` folder beside
its binary, so each AC1 run copies `deep-drive` into a scratch folder whose `fonts/` links every file of
`crates/deep-text/fonts` but one withheld. The bold cell's pixels name its face: drawn from `JetBrainsMono-Bold.ttf`, the
cell changes when that file is withheld and stays the same when `JetBrainsMono-Medium.ttf` is withheld. At the base the
cell is drawn from Medium, so it stays the same without the Bold file and fails, naming the cell.

## The fixture and the expected values

On a 40 × 10 terminal, session `01DD1498FA0000000000000001`, a program writes:

```
row 0  hello
row 1  B ESC[1mB ESC[0m B                 the bold cell is (2, 1)
row 2  ESC[1mBBBBBBBBBB ESC[0m B          cols 0-9 bold, col 11 a plain B after bold text
row 3  BBBBBBBBBB B                       all plain, col 11 a plain B after plain text
row 4  plain text 0123456789 {}[]()<>=+-*/
```

- The Bold face: `crates/deep-text/fonts/JetBrainsMono-Bold.ttf`, OS/2 weight class 700.
- Its advance: every horizontal metric 600 at 1000 units per em, as `JetBrainsMono-Regular.ttf`'s (read from the font
  file's `head`, `hhea` and `hmtx`; at the base Regular and Medium read `[600]` at 1000).
- A cell is the grid's `probe {item: "terminal"}` box divided by 40 × 10, in the screenshot's device pixels.
- Rows without an attribute: 0 and 3 to 9.

## Criterion to tests

IDs are `#5371.` + the first 8 hex of SHA-256 of the criterion's text, trimmed, whitespace collapsed. Each `describe` is
the criterion's text exactly; each test's title starts `AC<n> #5371.<id>`.

| Criterion | ID | File | Test |
|---|---|---|---|
| AC1 `ESC[1mB` draws B in the Bold face, light and dark | `#5371.5cadc0c4` | `ac1-bold-face.test.mjs` | (a) `JetBrainsMono-Bold.ttf` is bundled at weight 700; (b) in light, then in dark: the cell (2, 1) is inked, differs with the Bold file withheld and equals with the Medium file withheld; (c) twin: the check fails a cell drawn the same without the Bold file, naming `cell (2, 1) "B"` |
| AC2 bold keeps the one-cell advance, 600/1000 em | `#5371.041b769a` | `ac2-one-cell.test.mjs` | (a) every advance of the Bold file is 600 at 1000 units per em, as Regular's; (b) in dark: the bold B cells (1..8, 2) are pixel-identical, and the plain B at (11, 2) after bold text equals the one at (11, 3) after plain text; (c) twin: the check fails drifting cells, naming them |
| AC3 no-attribute text draws byte for byte as on the merge base | `#5371.f8064202` | `ac3-plain-unchanged.test.mjs` | in light, then in dark: the grid's box and the pixels of rows 0 and 3 to 9 equal those of the merge base's own `deep-drive`, built from `git archive` in `$TMPDIR/dd5371-base-<12 hex>/`; twin: one changed byte fails, naming the row |
| AC4 Shown to you | `#5371.ea3cba18` | `ac4-shown.test.mjs`, `TASTE.json` | on a reference Mac (Mac15,7, Mac15,12, Mac17,10 or Mac18,1) only, else INCONCLUSIVE: the replica at the reference window (3024 × 1964) in light and in dark, plain and bold text in a session's Terminal tab; judged only by `TASTE.json`'s verdict on exactly those files by SHA-256, INCONCLUSIVE until it is recorded |

## How to run

On macOS (the replica draws on Metal), Node 22 or newer and cargo on `PATH`, from the repo root. No `npm ci` is needed.
Each replica file builds `deep-drive` (`cargo build --locked -p deep-replica --bin deep-drive`, the same for head and
merge base) through `scripts/lease` (`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`), honors `CARGO_TARGET_DIR`, and
copies this checkout's binary to `$TMPDIR/dd5371-bin-<uid>/`.

```sh
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5371/ac1-bold-face.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5371/ac2-one-cell.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5371/ac3-plain-unchanged.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5371/ac4-shown.test.mjs
```

- **Not macOS.** Every replica test reports INCONCLUSIVE, never PASS. The font-file tests and the twins run anywhere.
- **Folders and processes.** Every replica gets a HOME and TMPDIR under `/tmp/dd5371-*`, and every withheld-font binary
  its own `/tmp/dd5371-fonts-*`, removed after the file. Only what a test started is stopped, by PID. No network.
- **Kept between runs.** `$TMPDIR/dd5371-base-<12 hex>/` and `$TMPDIR/dd5371-bin-<uid>/`. Delete them by hand.
- **Lanes.** `lane.json`: alone, every file slow.
- **At the base, read from its code, not run.** AC1 (a) and AC2 (a) fail: the Bold file is not bundled. AC1 (b) fails
  in both themes naming `cell (2, 1) "B"`: drawn the same with the Bold file withheld, and differently with Medium
  withheld. AC2 (b) and AC3 pass (Medium also advances 600; the base is its own merge base). AC4 is INCONCLUSIVE until
  the call is recorded. Twins pass.
- **AC4.** Attach the pictures in `target/acceptance/5371/` to the PR, show them in the session, and record the one call
  in `TASTE.json` (`verdict` `looks_right` or `looks_wrong`, `who`, `when`, `files` by name → SHA-256 as the run printed,
  `note`, `maker`), by the owner's delegation of taste criteria (AGENTS.md, Delivery).
