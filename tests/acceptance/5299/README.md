# Acceptance tests for #5299: the terminal tab draws a program's bold and inverse

Written first and blind, at base commit `cbe7d5bd3f` (main plus #3453's implementation, which #5299 depends on), from
issue #5299 (its problem, Scope, six acceptance criteria and Proof), the design sections it links (Look; Stream and raw
input), the owner's surface brief for this job and the base, before any implementation. The implementing agent does not
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). `TASTE.json` is
the one file here a person's call changes.

## What was read

- Issue #5299 (body) and `node scripts/design-section.mjs --issue 5299`.
- At the base: `crates/deep-canvas-cells/src/emulator.rs` (`ATTRS`, SGR 1 and 7), `crates/deep-show/src/{terminal.rs,
  host.rs,serve.rs}` (`cell_json`, `color_runs`, `grid_json`, serve's `cells` and `cell`), `crates/deep-app/src/cells.rs`
  (`Screen::from_reply`, `row`, the Terminal tab's `cells@1` item and its `runs`), `crates/deep-replica/src/drive/{core.rs,
  plant.rs}` (the replica's `cells`, the plant names), `crates/deep-canvas-marks/looks/clean.json`.
- The suite `tests/acceptance/3453/` (README, helpers, six tests, TASTE.json, BASE-FAILURE.txt), whose approach this
  suite copies into its own `helpers.mjs`. #1498's fixture record is used here, read only.

## The fixture and the expected values

A program writes `hello\r\n`, then `ESC[7mXY ESC[0m`, a space, and `ESC[1mB ESC[0m`, on a 40 × 10 terminal: X at cell
(0, 1) and Y at (1, 1) are inverse, B at (3, 1) is bold, every other cell has no attribute.

The expected colors are the clean look's own, read from `crates/deep-canvas-marks/looks/clean.json` as
`look::terminal_colors` reads them (the theme's `term_background`, else its ground; its ink): light ground `#ffffff`,
default text `#1b1d22`; dark ground `#040405`, default text `#f2f3f5`. An inverse X or Y with no colors of its own is
drawn in the ground as ink on the default text as ground: in light `#ffffff` on `#1b1d22`, in dark `#040405` on `#f2f3f5`.

## The surfaces

From the brief (#3453's, at the base, and the output contract):

- **The replica, `deep-drive`**, built `cargo build --locked -p deep-replica --bin deep-drive --features env-plants`,
  launched with `theme` light or dark on `tests/acceptance/1498/fixtures/record.events.jsonl`, session
  `01DD1498FA0000000000000001`: `terminal` (the program's writes), `open`, `probe` and a `hid` click on the page's
  `Terminal` button, `see`, `wait_for`, `screenshot`. The Terminal tab's `cells@1` item value in `see`'s snapshot carries
  `bg` and `runs`, each row's `[from, to, fg, bg]` covering every cell.
- **`deep-show serve`**: the setup line's `"appearance"`, `terminal_open` with `session` and a real program on a PTY,
  then `cells` and `cell` with `terminal`.
- **`deep-show run`**: a session's terminal opened with a recorded feed, then `{"call": "cells", "session", "tab":
  "terminal", "appearance"}`.
- **Runs name a bold cell**: a run of bold cells is `[from, to, fg, bg, "bold"]`, never mixing bold and regular cells; a
  run without bold keeps exactly four elements.
- **Inverse swaps** in every run and in the hub's `cell` reply, whose `attrs` stay as they are (`["inverse"]` here).
- **The plant** `DEEP_DRIVE_PLANT=grid-ignores-attributes` (`crates/deep-replica/src/drive/plant.rs`, `env-plants`): the
  replica's copy of the canvas core resolves every cell as if it had no attributes.
- **The merge base** is `git merge-base HEAD origin/main` when the suite runs.

Mine, beyond the brief (a redraft may revisit them):

1. **Serve's `cells` reply carries `runs`.** At the base it carries none (the host's `grid_json`); the brief lists it
   among the replies where runs are given, and AC2 names "the run", so AC2 reads the run covering X and Y there. The
   wait for the program's write is a poll of `cells` until row 1 reads `XY B`.
2. **AC4 is held on the hub's `cells` reply from `deep-show run`**, the reply the real app's tab paints, comparing its
   `bg`, `fg` and the runs of every row but the attribute row with the merge base's own `deep-show`, built from
   `git archive` in `$TMPDIR/dd5299-base-<12 hex of the merge base>/`. The replica's copy is not compared with a merge
   base build.
3. **AC3's second test** reads the same bold run from `deep-show run`'s `cells` reply, as the issue's Proof asks of the
   hub's reply.
4. **AC6's pictures** go to `target/acceptance/5299/` (`terminal-tab-light.png`, `terminal-tab-dark.png`, `run.json`),
   showing rows of plain, bold, inverse and bold inverse text.

## Criterion to tests

IDs are `#5299.` + the first 8 hex of SHA-256 of the checkbox's text, trimmed, whitespace collapsed, `- [ ] ` dropped.
Each `describe` is the criterion's text exactly; each test's title starts `AC<n> #5299.<id>`.

| Criterion | ID | File | Test |
|---|---|---|---|
| AC1 inverse `XY` in the replica's tab, light and dark | `#5299.cb252df6` | `ac1-inverse.test.mjs` | in light, then in dark: the tab's `cells@1` runs covering (0, 1) and (1, 1) draw the look's ground as ink on its default text; a miss names the cell and its run |
| AC2 serve's `cells` reply swaps the same cells | `#5299.797a9d02` | `ac2-serve.test.mjs` | in light, then in dark (setup `appearance`): a real program on a PTY; serve's `cells` runs covering X and Y swapped as in AC1, and `cell` (0, 1) gives `fg` the ground, `bg` the default text, `attrs` `["inverse"]`; a miss names the run |
| AC3 bold `B`, named by the tab's `cells@1` record | `#5299.6c14dfe3` | `ac3-bold.test.mjs` | (a) the replica in dark: the tab's run covering (3, 1) is `[3, 4, fg, bg, "bold"]`; (b) `deep-show run`'s `cells` reply, the same; a miss names the cell |
| AC4 no-attribute cells keep the merge base's runs byte for byte | `#5299.6ee858a4` | `ac4-plain-unchanged.test.mjs` | in light, then in dark: `deep-show run`'s `cells` reply on the fixture plus rows of the 8 colors, the 8 bright, the 8 backgrounds and true color; `bg`, `fg` and every row's runs but row 1 equal the merge base's `deep-show`'s, as JSON text |
| AC5 the planted grid fails AC1, naming the cell | `#5299.98d2b64c` | `ac5-plant.test.mjs` | AC1's check in dark with `grid-ignores-attributes`: a problem starting `cell (0, 1) "X"` |
| AC6 Shown to you | `#5299.d60ef9ab` | `ac6-shown.test.mjs`, `TASTE.json` | on a reference Mac (Mac15,7, Mac15,12, Mac17,10 or Mac18,1) only, else INCONCLUSIVE: the replica at the reference window (3024 × 1964) in light and in dark, plain, bold and inverse text in a session's Terminal tab; judged only by `TASTE.json`'s verdict on exactly those files by SHA-256, INCONCLUSIVE until it is recorded |

## How to run

On macOS (the replica draws on Metal), Node 22 or newer and cargo on `PATH`, from the repo root. No `npm ci` is needed.
Each file builds what it uses through `scripts/lease` (`CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`), honors
`CARGO_TARGET_DIR`, and copies this checkout's binaries to `$TMPDIR/dd5299-bin-<uid>/`.

```sh
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5299/ac1-inverse.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5299/ac2-serve.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5299/ac3-bold.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5299/ac4-plain-unchanged.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5299/ac5-plant.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-concurrency=1 tests/acceptance/5299/ac6-shown.test.mjs
```

- **Folders and processes.** Every replica, serve and run gets a HOME and TMPDIR under `/tmp/dd5299-*`, removed after
  the file. Nothing touches the real `~/.deepbuild`. Only what a test started is stopped, by PID. No network, no model.
- **Kept between runs.** `$TMPDIR/dd5299-base-<12 hex>/` (the merge base's tree and its own target) and
  `$TMPDIR/dd5299-bin-<uid>/`. Delete them by hand when done.
- **Lanes.** `lane.json`: alone, every file slow.
- **At the base.** `BASE-FAILURE.txt`.
- **AC6.** Attach the pictures in `target/acceptance/5299/` to the PR, show them in the session, and record the one call
  in `TASTE.json` (`verdict` `looks_right` or `looks_wrong`, `who`, `when`, `files` by name → SHA-256 as the run printed,
  `note`).
