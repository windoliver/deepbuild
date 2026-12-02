# Acceptance tests for #991: terminal emulator: wide cells, scroll regions and line edits, synchronized output, scrollback in bytes, bounded buffers and scrolling patches

Written first and blind, from issue #991 (updatedAt 2026-11-03T17:03:43Z: its scope, its seven acceptance criteria and
its proof line), the design sections it links and base commit `91f756592` ("Merge pull request #4049 from
windoliver/feat/294-web-compressed-sound", origin/main when this job ran), by a job that never saw an implementation;
none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

- `node scripts/design-section.mjs --issue 991`: `docs/technical-design.md`, Stream and raw input ("ordered output to an
  extension's own views, with backpressure for terminals") and Panels and devices (trusted ring), of which Cell grid ("A
  terminal's cells, as frames and row patches against a revision, with cursor, scroll, links and images … It can never:
  Become evidence of an agent's state") and Panel.
- `AGENTS.md`, `GLOSSARY.md`.
- `tests/acceptance/402/` (README, `helpers.ts`, `cellgrid*.test.ts`, `terminal*.test.ts`, `backpressure.test.ts`,
  `budgets.test.ts`, `tsconfig.json`), the suite of the dependency #402, as the model: this suite imports its helpers.
  `tests/acceptance/990/taste.test.ts` and `TASTE.json` for the shape of a taste call; several `lane.json` files.
- At the base, for surfaces only: `crates/deep-canvas-cells` (`emulator.rs`, `module.rs`, its README and
  `tests/oracle/README.md`), `crates/deep-show/src/terminal.rs` (`terminal_open`, `cells`, `cell`, `updates` on the
  virtual clock), `host.rs` and `serve.rs` (the panel host process, `stream_stats`, `screenshot`), `main.rs` (the
  `planted` names), `crates/deep-app/src/cells.rs` and `select.rs`.

## What the base already does, which these tests don't credit

`deep-show run` and `serve` open terminals, feed them, and answer `cells`, `cell`, `updates`, `rows` and `stream_stats`
(#402); the emulator joins a combining mark, a ZWJ sequence and a variation selector into one cell's grapheme, keeps
scrollback counted in rows (10,000 by default), an alternate screen, hyperlinks and scroll up (`CSI S`); `Terminal::copy`
copies cells (#1498); `serve` takes a `screenshot` on macOS (#990). At the base every character takes one cell and no
cell has a width; `DECSTBM`, insert and delete line, insert and delete character and scroll down are unhandled; mode
2026 is ignored; the parameter buffer and the hyperlink map are unbounded and an operating-system command is kept up to
1 MiB; a scroll that moves the screen marks every row dirty. `deep-show` has no `select`, `find`, patch, parser or glyph
surface and none of the planted names below.

## Run them

```sh
npm ci                          # once, if node_modules is missing
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/991 --no-file-parallelism
npx tsc -p tests/acceptance/991/tsconfig.json
```

Every file first builds `deep-show` once with `cargo build --locked --bin deep-show` (#402's `useShow`), copies it out of
`target/debug` into `/tmp/dh402-bin-*`, and fails each of its tests when the build fails. Tests make folders under
`/tmp/dh402-*`, give each child a `HOME` of its own, use no network, no model and no real `claude`, `codex` or `pi`, and
stop only the processes they started, by PID. A run with `--root` may leave `node_modules/.vite` in this folder; delete
it. `lane.json` says the folder runs alone and that `memory.test.ts` is slow.

- **Virtual clock, every platform that builds `deep-show`:** `corpus.test.ts`, `wide.test.ts`, `sync.test.ts`,
  `caps.test.ts`, `patches.test.ts` (`deep-show run`; `caps.test.ts` pipes about 16 MB of scenario, 18 s at the
  base).
- **Real processes:** `memory.test.ts` (`deep-show serve`): ten Node programs each write 50 MiB of colored lines through
  a PTY to a panel host of its own, once for the criterion and once for its planted twin. It reads each host's resident
  memory (`/proc/<pid>/status` on Linux, `ps -o rss=` elsewhere). It is not timed: no reading depends on the clock.
- **INCONCLUSIVE, never PASS:** `taste.test.ts` (AC7) fails with a message starting `INCONCLUSIVE:` anywhere but a
  reference Mac (Mac15,7 or Mac15,12), when a recording is missing, when no taste call is recorded, or when the call
  was made on other files. See The taste call.

`BASE-FAILURE.txt` is the run at the base (25 s on Linux, the build apart): 18 tests fail, each for the reason it lists;
the one that passes checks the fixtures' own shape.

Nothing missing passes (invariant 2): a reply without a field a test reads fails the test naming the field; a run that
answers `bad_input` fails every test that drove it.

## The surface under test

The issue names behaviours and the `cells@1` output, not a code API, and allows the emulator to be replaced by a
library "behind the same `cells@1` output". So the tests read only what `deep-show` answers (#402's surface, used as
that README defines it) plus the smallest additions below. Nothing here reads the emulator's own types.

- **`cell`** gains **`"w": 1 | 2`** and **`"continuation": bool`**. A wide character's first cell has `w: 2`; its second
  is `{"g": "", "continuation": true}` (its `w` isn't read). Every other cell has `continuation: false`.
- **`cells`** gains **`"cell": [px, px]`** (a cell's size) and **`"glyphs": [[{"col", "x", "g"}]]`**: for each screen
  row, the glyphs the cells module's painter places, in order, each with its grid column and its left edge in px from
  the grid's left. Blank cells and continuations draw no glyph.
- **`cells`** gains **`"parser": {"params": B, "control": B, "osc": B}`**, `B = {"cap", "peak", "dropped"}`: each parser
  buffer's cap, the most it ever held and the excess it dropped and counted; `params` in parameters, `control` (the
  bytes of one control sequence) and `osc` (the bytes of one operating-system command) in bytes.
- **`{"call": "select", "at", "terminal", "from": [x, y], "to": [x, y]}`** (run) → `{"copy": string}`: what a selection
  of the screen's cells from one to the other, both included, in either order, copies (#1498's selection by cell).
- **`{"call": "find", "at", "terminal", "text"}`** (run) → `{"found": [{"x", "y", "cols"}]}`: each place on the screen
  the text shows, in reading order: its first column, its row and the columns it spans.
- **`updates`** with **`"patches": true`** gives each update its **`"patch"`**, the patch as sent:
  `{"scroll": [{"top", "bottom", "n"}], "rows": [{"y", "text", …}]}`. A scroll moves screen rows `top` to `bottom`
  (0-based, both included) up by `n` (down for a negative `n`), blanking the rows it vacates, and is applied before the
  rows; a row entry replaces screen row `y`, its `text` right-trimmed, and may carry whatever else encodes its cells.
  **An update's bytes are `JSON.stringify(patch)`'s UTF-8 length**, and its `rows` count is the patch's rows.
- **Synchronized output**: `cells` at `at` answers what the cell grid shows then. While mode 2026 is set it is the last
  complete frame; an update open for more than 1 s (of the hub's clock) is closed.
- **`terminal_open` in `serve`** as #402: `host.pid` is the terminal's own panel host, which holds its emulator and
  scrollback. A terminal opened without `history` has the default scrollback.

### Planted programs

Reachable only through `planted`, each only to prove a test fails on a wrong program.

| Name | Where | The wrong program | Test |
|---|---|---|---|
| `cells_one_cell_wide` | `run` | the emulator gives every character one cell, as the merge base does | AC2 |
| `scrollback_in_rows` | `serve` setup | the host keeps 10,000 rows of scrollback, each row's cells, as the merge base does | AC3 |
| `cells_draws_mid_update` | `run` | the grid shows the cells drawn so far while a synchronized update is open | AC4 |

AC1 and AC6 name the merge base as their wrong program; `BASE-FAILURE.txt` is that run.

## Criteria to tests

| ID | Criterion, in short | Test, and how it fails on the wrong program |
|---|---|---|
| AC1 | a conformance corpus ends with the expected grid for each stream, cell by cell with widths; the merge base fails at the first wide character and the first scroll region, naming the stream and the cell | `corpus.test.ts`: each stream in `fixtures/corpus/` is fed a chunk every 10 ms; every cell is read with `cell` and compared with the fixture's grapheme and width, then the rows' text, the cursor, the alternate screen and (where no scroll region is involved) the scrollback's rows. The failure is `stream <name>: cell (x, y) holds …, where the expected grid has …`, the first cell in reading order |
| AC2 | 10 Chinese characters fill 20 columns, glyphs on even columns, a selection copies them once, search finds a word; a planted one-cell emulator fails, naming the column | `wide.test.ts`: `终端里的十个中文字符` then `\|ok`: the cursor at column 20, even columns `w: 2`, odd columns continuations, `\|` at column 20; `glyphs` on columns 0, 2, … 18 at `col × cell[0]` px; `select` over columns 0 to 19 (both directions) copies exactly the 10 characters; `find` gives `中文` at column 12 spanning 4. Each fails on `cells_one_cell_wide` with `column <n>: …` |
| AC3 | 10 terminals each fed 50 MB of colored output stay under 4 MB each beyond the screen; a row-counted scrollback fails, naming the terminal | `memory.test.ts`: each program draws one screen, the test reads each host's resident memory, releases the programs, samples every 250 ms until every stream has drained and each grid shows its program's last line; the most a host grew must be under 4 MiB. Fails `terminal T<n>: its memory grew … MB beyond the screen`, also on `scrollback_in_rows` |
| AC4 | a synchronized update with half a frame drawn and a 500 ms pause shows the previous frame throughout, then the new one whole; a planted emulator that draws mid-update fails | `sync.test.ts`: frame A, then mode 2026 set with rows 1 to 6 of frame B, then 500 ms later rows 7 to 12 and the reset: `cells` 1, 100, 250, 400 and 499 ms in shows A, and 50 ms after the reset B whole. Fails on `cells_draws_mid_update`: `… the grid shows the half frame`. Second test: an update never closed shows A at 500 and 990 ms and its cells at 1.1 s |
| AC5 | 10 MB of semicolons in one control sequence, then 100,000 hyperlinks each overwritten, leave the buffers at their caps and the map at the links on screen; a scroll-up of 65,535 moves at most the screen's rows into the scrollback | `caps.test.ts`: caps of 32, 4,096 and 65,536; peaks within them; at least 10,000,000 − 4,096 control bytes and 1 MiB − 65,536 title bytes counted as dropped; the text after the sequence drawn; `links` holds one entry, the last link, which cell (0, 0) names. Second test: 100 lines on 10 rows (91 in the scrollback), then `CSI 65535 S`: the screen is blank and the scrollback grew by at most 10 and lost none |
| AC6 | a line every 10 ms in a scroll region of 40 rows sends one new row and one scroll each, under 1 KB at 120 columns; the merge base sends the whole region and fails, naming the bytes per update | `patches.test.ts`: 200 colored lines of 120 columns into `CSI 2;41 r` on a 120 × 42 screen: every update's patch is one scroll `{top: 1, bottom: 40, n: 1}` and the one row 40, under 1,024 bytes, `rows: 1`; the patches applied in order rebuild the screen `cells` shows. Fails `update <n> …: <bytes> bytes per update …`; without a patch in the reply, the bytes are a floor (rows × columns) |
| AC7 | Shown to you: screenshots and recordings, one taste call, INCONCLUSIVE without it | `taste.test.ts`; see The taste call |

## The corpus is synthetic

No model runs here, so no session of Claude Code, Codex or pi could be recorded. Each file in `fixtures/corpus/` is a
**synthetic** byte stream (`"synthetic": true`) written to reproduce the escape-sequence patterns its `imitates` line
names, with made-up prompts (`user0@host00`):

| Stream | Size | What it exercises |
|---|---|---|
| `claude-code` | 40 × 12 | synchronized updates (2026), `CSI 2K`, `CSI A`, `CSI G` redraws, Chinese, an emoji, output scrolling into the scrollback |
| `codex` | 40 × 12 | `DECSTBM` over rows 1 to 8, line feeds at the region's bottom, `CSI S` in the region, the region reset, Chinese and an emoji above a composer that must not move |
| `pi` | 40 × 12 | whole frames and changed lines inside synchronized updates, `CSI A`/`B`/`C`, Chinese and emoji |
| `editor-split` | 30 × 10 | the alternate screen, two regions, `CSI M` (delete line), `CSI L` (insert line), `CSI T` (scroll down), `CSI S`, `CSI @` (insert character) before wide cells, `CSI P` (delete character) |
| `progress` | 40 × 8 | `DECSTBM` over all but the last row, `ESC 7`/`ESC 8`, a bar redrawn on the last row, Chinese and emoji in the scrolling log |
| `mixed-text` | 12 × 6 | wide characters, a combining accent, a ZWJ emoji sequence, an emoji presentation selector, a wide character wrapping from the last column |

`expect.rows` gives each screen row's `text` (right-trimmed) and `widths`, one digit per column: `1` a cell of width 1
(blank ones included), `2` the first cell of a wide character, `0` its continuation. The grids were worked out by hand
from the sequences' definitions and each stream's text, cursor and alternate-screen state was cross-checked by playing
it into tmux 3.4 (a raw PTY); tmux differs only on `❤️`, where the issue's "with emoji presentation" decides (below).

**Still open:** recorded streams from real sessions of Claude Code, Codex and pi, a real editor and a real progress
display, each with its grid. They need a model or a person at a terminal, and they go in this folder by a redraft.

## The taste call (AC7)

No test can judge a picture, and no test above reads one. On a reference Mac `taste.test.ts` asks the app (`serve`'s
`screenshot`, #990) for three screenshots into `target/acceptance/991/`: `chinese-line.png` (the line of AC2),
`agent-split-scroll.png` (the `codex` stream played by a program) and `synchronized-half-frame.png` (a program that keeps
a synchronized update open with half of frame B drawn over frame A, closing each within 700 ms by restoring A). It then
needs `synchronized-update.mov` and `scrolling-region.mov` in the same folder; the check run records them from the app
(this suite adds no recording call), and without them the run is INCONCLUSIVE. Last it reads
`tests/acceptance/991/TASTE.json`: `{"issue": 991, "criterion": "AC7", "verdict": "looks_right" | "looks_wrong", "who",
"when", "files": {name: sha256}}`. No file, or a call on other files, is INCONCLUSIVE; `looks_wrong` fails;
`looks_right` on exactly these five files passes. The file is the owner's (or the owner's delegate's, AGENTS.md
Delivery) to write, once, after seeing the files on the PR.

## Readings where the issue leaves a choice

- **Widths.** CJK ideographs and fullwidth punctuation (`，` `。`) are 2; `✅` `⏳` `🚀` `🙂` (Emoji_Presentation) are 2;
  a ZWJ sequence (`👩‍💻`) is one grapheme of 2; `❤` followed by U+FE0F is 2, by the issue's "with emoji presentation";
  box drawing, braille, `✻ ✽ ⏺ ⎿ › • └ ⏎ ⌃ ✓ …` are 1 (East Asian Width neutral or ambiguous, not a CJK locale). A wide
  character with one column left wraps: the last column stays blank.
- **`DECSTBM` homes the cursor**; a line feed at the region's bottom scrolls the region only; insert and delete line act
  from the cursor's row to the region's bottom. Whether rows leaving a region that starts at the screen's top enter the
  scrollback is left open: `codex` and `progress` carry `"history": null`.
- **"4 MB", "50 MB", "4 KB", "64 KB", "1 KB"** are binary: 4,194,304, 52,428,800, 4,096, 65,536 and 1,024, as #402 read
  its 50 MB.
- **"The terminals' memory … beyond the screen"** is the growth of the terminal's panel host's resident memory over
  what it held with one screen of the same colored output drawn, at its highest of all samples. It is the process's
  memory, not a count the emulator reports, so an allocator's overhead is part of it.
- **"The parser's buffers at their caps"** is read from `parser`: a peak within the cap, with the excess counted. What a
  sequence past its cap does (run with what was kept, or be ignored) is left open; the text after it must draw.
- **"The hyperlink map at the links on screen"**: every link is written on cell (0, 0), so one is on screen.
- **"Moves at most the screen's rows into the scrollback"**: the scrollback's row count grows by 0 to 10 on a 10-row
  screen and keeps the 91 rows it had.
- **"One new row and one scroll"**: the program's cursor sits on the region's last row, so every line feed scrolls. The
  first update (clearing, header, footer, the region) may be any size.
- **"Shows the previous frame throughout"** is read at five instants of the pause, on the hub's virtual clock; "a redraw
  for any reason" is each of those `cells` reads. **"Held over 1 s is closed"** is read at 990 ms and 1.1 s.

## Not tested, and why

- Which of the two the change does (extend the emulator or pin a library) and its stated reason: the PR's words.
- A redraw forced by a resize or a pop-out during a synchronized update, and the 1 s close on the wall clock in `serve`.
- Rows "stored compactly (runs of the same pen stored once)": only its effect, AC3's memory.
- Scrollback's content after the 50 MB (which rows a 4 MB budget keeps): no criterion.
- The proof line's "on this branch and on the merge base" numbers: the PR's, from this suite's output on both.
- The logic grid and recordings played in a cell grid (#1967): no criterion here.
