# Acceptance tests for #3453: the terminal tab follows the window's appearance

Written first and blind, at base commit `1c55869618` (main, Merge pull request #5264), from issue #3453 (its problem,
Scope, six acceptance criteria and Proof), the design sections it links (Look; Stream and raw input; States people see)
and the base, before any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding). `TASTE.json` is the one file here a person's call changes.

## What was read

- Issue #3453 and `node scripts/design-section.mjs --issue 3453`.
- At the base: `crates/deep-app/src/{chrome.rs,cells.rs,views.rs,views/terminal.rs}`, `crates/deep-show/src/{terminal.rs,
  host.rs,serve.rs}`, `crates/deep-canvas-cells/src/emulator.rs` (OSC 10/11), `crates/deep-canvas-marks/src/look.rs`
  (`terminal_colors`) and `looks/clean.json`, `crates/deep-replica/src/{main.rs,terminal.rs,drive/mod.rs,drive/core.rs,
  drive/hubcopy.rs,drive/frames.rs,drive/plant.rs}`; the suites `990` (queries, taste), `1003` (cells, `deep-show run`),
  `402` (serve), `1498` (the replica's `terminal` call and Terminal tab; its fixture record is used here, read only),
  `2694`, `3083` (the merge base's deep-show), `5213` (TASTE.json).

## What the base does, and where each test reads it

- The hub's canvas core resolves a terminal's cells with `Colors::of`, which reads only `look.light`; its `cells` reply
  carries the ground, the ink and each run's colors. The app's Terminal tab paints that reply as given.
- The terminal host (`deep-show host`, started by `deep-show serve`) sets OSC 10/11's answers from the same light colors.
- The replica (`deep-drive`) keeps its own copy of the canvas core (`drive/core.rs`), whose terminal draws the palette's
  defaults, `#e8e8e8` on `#101010`, in either theme, and answers none of its program's queries.

The expected colors are the clean look's own, read from `crates/deep-canvas-marks/looks/clean.json` as
`look::terminal_colors` reads them (the theme's `term_background`, else its ground; its ink): light `#ffffff` on which
`#1b1d22`, dark `#040405` on which `#f2f3f5`.

## The surface, and what the implementation must provide

### The replica: `deep-drive`

Built `cargo build --locked -p deep-replica --bin deep-drive --features env-plants`, launched on
`tests/acceptance/1498/fixtures/record.events.jsonl` and driven over stdin as #124 and #1498 drive it. The session is
`01DD1498FA0000000000000001`. Existing calls used: `launch` with `theme`; `terminal` (`{session, size: [40, 10],
output}`, the program's writes; its answer's `terminal.input` is every byte sent to the program since it opened);
`open` `session/<id>`; `probe` and a `hid` click on the page's `Terminal` button; `see`; `wait_for`; `screenshot`.

Added here, none of which exists at the base:

1. **The Terminal tab's `cells@1` item names what it drew.** In `see`'s `snapshot.items`, the tab's item value gains
   `bg`, the ground it filled, and `runs`, each row's `[from, to, fg, bg]` as `#rrggbb`, the text color and fill it drew
   each cell in, covering every cell of the row, as the hub's `cells` reply gives them. A test reads a cell's drawn
   colors from the run that covers it, else the ground. No test reads a picture's pixels.
2. **`window` takes `{"appearance": "light" | "dark"}`**: the platform tells the window its appearance changed, as it
   tells a real one; then one frame of the clock, as the call's other fields do.
3. **The replica's terminal answers its program's queries**: OSC 10/11's answers to the program's writes land in
   `terminal.input`, as the real host's do, in the form `ESC ] 1x ; rgb:RRRR/GGGG/BBBB` ended by BEL or ST (the high
   byte of each channel is the color).
4. **The plant** below.

### The hub's terminal side: `deep-show serve` (#402, #990)

A real program on a real PTY in a session's terminal (`terminal_open` with `session`), its host a process of its own.
The program writes `hello`, then `OSC 11 ; ? BEL` and `OSC 10 ; ? BEL` in one write, and logs every byte it reads.
`cell` answers a cell as drawn. Added here: **the setup line's `"appearance": "light" | "dark"`**, the appearance of the
app that hosts the terminal (light when absent); the host answers and serve draws in it. The base ignores the field.

### The hub's canvas core: `deep-show run` (#402, #1003)

A session's terminal opened with a recorded feed, then `{"call": "cells", "session", "tab": "terminal"}` as the base app
sends it. AC3 compares the reply's `bg`, `fg`, `cursor`, `text`, `runs` and `glyphs` (what `Screen::from_reply` reads).

### The plant

Selected by `DEEP_DRIVE_PLANT=terminal-keeps-start-colors`, read by `crates/deep-replica/src/drive/plant.rs` in the
`env-plants` build (an unknown name makes `deep-drive` print `{"ready": false, ...}`, as at the base).

| Plant | Criterion | The wrong program | Must fail naming |
|---|---|---|---|
| `terminal-keeps-start-colors` | AC5 | the terminal the replica's copy of the hub hosts keeps the colors it opened with when the window's appearance changes | the answer to `OSC 11 ; ?` |

## Criterion to tests

IDs are `#3453.<first 8 hex of SHA-256 of the criterion's text, whitespace collapsed>` (`scripts/proof-change.mjs`).
Each `describe` is the criterion's text exactly; each test's title starts with its ID.

| Criterion | ID | File | Test |
|---|---|---|---|
| AC1 dark: empty cell on the dark terminal background, default text in the dark ink | `#3453.dc2528c9` | `ac1-dark-cells.test.mjs` | the replica launched dark, `hello` written: cell (39, 9) drawn on `#040405`, cell (0, 0) in `#f2f3f5`, each miss naming the cell |
| AC2 dark: `OSC 11 ; ?` and `OSC 10 ; ?` read back what the tab draws | `#3453.78ca26ac` | `ac2-answers.test.mjs` | (a) the replica dark: both answers equal the dark look's colors and the colors its tab draws; (b) `serve` with `appearance: "dark"`: a real program's two answers equal the dark look's and serve's drawn empty and text cells; each miss names the answer |
| AC3 light: cells and both answers byte-equal to the merge base's | `#3453.441ee376` | `ac3-light-unchanged.test.mjs` | the merge base's `deep-show` (`git merge-base HEAD origin/main`, from `git archive`, built in its own target under `$TMPDIR/dd3453-base-<sha>/`) and this checkout's: `run`'s `cells` reply to the session's Terminal tab, and on `serve` in light the program's two answers and the two cells, equal |
| AC4 true color drawn as sent, both appearances | `#3453.d3984086` | `ac4-true-color.test.mjs` | the replica in light, then in dark: `XY` sent as `#2c2c2c` on `#000000` (24-bit SGR, far from every status color, #1003's pair) drawn in exactly those |
| AC5 light to dark while open; a later query answers dark | `#3453.e76844f0` | `ac5-change.test.mjs` | the replica launched light, tab open (drawn in the light look's colors), `window {appearance: "dark"}`, then the next frame's cells in the dark look's colors and a later `OSC 11 ; ?` answered `#040405` |
| AC5's planted twin | `#3453.e76844f0` | `ac5-change.test.mjs` | the same steps with `terminal-keeps-start-colors`: the check fails with a line naming the answer to `OSC 11 ; ?` |
| AC6 Shown to you | `#3453.0449622d` | `ac6-shown.test.mjs`, `TASTE.json` | on the reference Mac (Mac15,7 or Mac15,12) only, else INCONCLUSIVE: the replica at the reference window (1512 × 982 at 2×) in light and in dark, a session's Terminal tab with default text, the 16 colors, true color, bold and inverse; pictured to `terminal-tab-light.png` and `terminal-tab-dark.png` with `run.json`; judged only by `TASTE.json`'s verdict on exactly those files by SHA-256, INCONCLUSIVE until it is recorded |

## How to run

On macOS (the replica draws on Metal), Node 22 or newer and cargo on `PATH`, from the repo root. No `npm ci` is needed.
Each file builds what it uses through `scripts/lease` (`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`), copies
this checkout's binaries to `$TMPDIR/dd3453-bin-<uid>/`, and honors `CARGO_TARGET_DIR`.

```sh
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3453/ac1-dark-cells.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3453/ac2-answers.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3453/ac3-light-unchanged.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3453/ac4-true-color.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3453/ac5-change.test.mjs
DA3453_SCREENS=<dir> node scripts/throttle.mjs test --wait 60 -- node --test tests/acceptance/3453/ac6-shown.test.mjs
```

All at once: `node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/3453/*.test.mjs`.

- **Folders and processes.** Every replica, serve and run gets a HOME and TMPDIR under `/tmp/dd3453-*`, removed after
  the file. Nothing touches the real `~/.deepbuild`. Only what a test started is stopped, by PID. No network, no model.
- **Kept between runs.** `$TMPDIR/dd3453-base-<12 hex of the merge base>/` (the merge base's tree and its own target,
  3.7 GB at the base) and `$TMPDIR/dd3453-bin-<uid>/`, so a second run doesn't rebuild the merge base. Delete them by hand
  when done.
- **Lanes.** `lane.json`: alone, every file slow.
- **At the base.** `BASE-FAILURE.txt`: AC1, AC2 (both), AC4 (both, for the missing drawn colors), AC5 and its twin fail;
  AC3 passes by design; AC6 is INCONCLUSIVE off the reference Mac.
- **AC6.** Without `DA3453_SCREENS` the pictures go to `target/acceptance/3453/`. Attach them to the PR, show them in
  the session, and record the one call in `TASTE.json` (`verdict` `looks_right` or `looks_wrong`, `who`, `when`,
  `files` by name → SHA-256 as the run printed, `note`).

## Readings where the issue leaves a choice (a redraft may revisit them)

1. **"A replica of a session's terminal tab draws"** is read from the replica's own drawn item, not from pixels, since
   AC6 says no criterion above reads a picture; so the item must name its colors (contract 1).
2. **The replica's light colors.** At the base the replica draws `#101010` in light, while the real tab draws the light
   look's `#ffffff`. AC3 ("byte-equal to the merge base's") is held on the hub's `cells` reply and the host's answers,
   which the real tab paints and a program reads, not on the replica's copy; AC5 asks the replica to draw the light
   look's colors before its change, as Scope's first line asks of every appearance.
3. **How the appearance reaches the hub.** Neither the issue nor the design names it. The replica's appearance is its
   launch theme and the platform's `window` change; serve's is its setup's `appearance`. AC3 sends `cells` as the base app
   does, with no appearance, and expects light.
4. **Scope's drafted line** (two windows in different appearances) has no criterion and no test.
