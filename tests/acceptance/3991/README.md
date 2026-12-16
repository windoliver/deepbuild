# #3991 acceptance tests: nested modal layers on `shell@1` with a focus stack

Written blind, before any implementation, by a job that saw only issue #3991, the design sections it links and the
base commit `a1ac3cb9b` (main `80408a1fe` plus the issue's design paragraph). No other worktree, branch, pull request,
stash or session was read. Every expected value comes from the issue's text, the design or this suite's own fixture
shells. The implementing agent never edits these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue: Scope, Fields, the design line, four criteria, Proof and the suggested focus restoration.
- `node scripts/design-section.mjs --issue 3991`: Recipe: shell@1 game shell, whose paragraph "As built (#3991)" is
  the contract here, and Control. Also `docs/canvas-primitives.md`'s Check input: shell journeys and Control: game
  containers (the `ui.scroll@1` params).
- At the base, only for surfaces: AGENTS.md; `tests/acceptance/851/` (README, `helpers.ts`, `shell.ts`), copied and
  cut down here, never imported; `tests/acceptance/3605/` (README, `helpers.ts`) for the `moves` journey's input;
  `tests/acceptance/3990/` (`criteria.ts`, `lane.json`, `twins.json`, `tsconfig.json`); `packages/checks/playtest/shell.ts`;
  `crates/deep-logic/src/shell.rs` and `shell/journey.rs`, `shell/run.rs` (the moves, the answer's `screens`, the
  32-control cap, levels and custom settings); `crates/deep-replica/src/deep_drive.rs`, `drive/game_shell.rs` and
  `drive/plant.rs`; `crates/deep-canvas-marks/looks/clean.json` (role colors); `scripts/alone-lint.mjs`.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s; every test's title starts `AC<n> #3991.<id>`.

| AC | ID | File | What it asserts |
| --- | --- | --- | --- |
| AC1 | `#3991.c809fa9e` | `ac1-open-act-back.test.ts` (1) | The `moves` journey on the stack shell with keys, a pad and touches, at 1512 × 982: the check passes; each run shows layers `[hud, inventory, item_inspect, confirm_drop]` with `focus_stack` `[{hud, bag_button}, {inventory, slot_37}, {item_inspect, drop_button}]`, ends on the HUD alone with an empty `focus_stack` and a hash other than the HUD's before any layer opened; the three runs end on one full-state hash |
| AC2 | `#3991.97e2dae9` | `ac2-restore-layout.test.ts` (2) | In the same three runs, the row at which Confirm Drop closes has focus `drop_button` on `item_inspect`, and the row at which Item Inspect closes has focus `slot_37` on `inventory`; the check reports no `shell.focus`. The `layout` journey at 1512 × 982 and 2400 × 1080 passes, and its answer marks `inventory`, `item_inspect` and `confirm_drop` `modal: true`, lists all 100 rows, gives each labelled control a box and a `contrast` of at least 4.5, and no control with a box is under 24 × 24 px, outside the frame or over another past 1 px |
| AC3 | `#3991.1fd1ed65` | `ac3-refusals.test.ts` (2) | The deep shell with keys: the title opens `deep`, then `deeper` 8 times; the check fails `ui.modal_depth` naming `deep` and `deeper`, the run's `refusals` hold one `ui.modal_depth` naming them, and it ends with layers title and 8 × `deep` and 8 `focus_stack` entries. The trapped shell: the replica's `refused` is `ui.focus_trap` naming `stuck`, with no step, and the check fails `ui.focus_trap` naming `stuck` |
| AC4 | `#3991.2fcaa6d9` | `ac4-planted.test.ts` (2) | `focus-escapes-modal`, pad only: AC1's judgement fails with a `shell.focus` failure naming `inventory` and `bag_button`. `focus-resets-on-back`, three devices: AC2's restore judgement fails with a `shell.focus` failure naming `slot_37` |

`twins.json` maps AC1 to `focus-escapes-modal`, AC2 to `focus-resets-on-back`, and AC4 to both.

## Run them

```sh
npm ci && npm run build --workspaces
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  CARGO_TARGET_DIR=<this tree>/target NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/3991 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3991/tsconfig.json
```

Each file builds `deep-drive` with `--features env-plants` once (`scripts/lease cargo build --locked -p deep-replica
--bin deep-drive --features env-plants`, the 1.99.1 toolchain's bin on PATH where it exists), copies it out of
`target/`, and opens one extension host per hub with `packages/checks/playtest` installed and loaded, its replica one
`deep-drive` process (planted by `DEEP_DRIVE_PLANT` in ac4). Processes are this suite's children, stopped by PID.
`lane.json` runs the folder alone.

## Fixtures (`shell.ts`)

Every screen is a 1280 × 720 u board. Each control is a `rect@1` filled `raised` with a `text@1` label in `ink`, 20 u in
from its sides (`<ID>_label`), so each labelled control's contrast in the clean look is graphite on mist, well past
4.5:1. The six required screens hold a heading; the title holds the one control a shell needs.

- **The stack shell**: title `play_button` {go: hud}; `hud` (not modal) `bag_button` {go: inventory} at (40, 40);
  `inventory` (modal) a `ui.scroll@1` `inventory_list` at [340, 140, 600, 432] with 100 rows of 48 u, the row controls
  `slot_0` … `slot_99` (`row: i`, {go: item_inspect}), and `inventory_close` (back) below it; `item_inspect` (modal)
  `inspect_close` (back) above `drop_button` {go: confirm_drop}; `confirm_drop` (modal) `drop_toggle`, a toggle
  {set: custom.dropped}, above `confirm_cancel` (back). `settings.custom.dropped` is a toggle, default 0.
  `inspect_close` stands first in Item Inspect's focus order, so a plant that focuses the first control there misses
  `drop_button`.
- **The deep shell**: title `deep_button` {go: deep}; `deep` (modal) `deeper` {go: deep} and `deep_close` (back).
- **The trapped shell**: title `play_button` {go: stuck}; `stuck` (modal) with no controls and `back: none`.

The moves: stack `[{activate: play_button}, {activate: bag_button}, {activate: slot_37}, {activate: drop_button},
{activate: drop_toggle}, {back: true} × 3]`; deep `[{activate: deep_button}, {activate: deeper} × 8]`; trapped
`[{activate: play_button}]`.

## Surfaces invented beyond the design

- **The `moves` journey** is the base's (the check's `moves` input, played per device and size): `{activate: ID}` and
  `{back: true}`, the device's own inputs, as #3605's suite reads it.
- **The level.** A shell lists 1 to 64 levels and no journey here enters one, so the fixture's one level is a board
  whose item `l1`, a `rect@1`, is what `done: l1.done` names; no program is needed.
- **Rows.** `screen`, each of `layers`, a `focus_stack` entry's `screen` and `focus_screen` are read as the screen's ID or
  its index in the shell's order (the six, then the others in the document's order). A `focus_stack` entry is
  `{screen, control}` with the control's ID. `refusals` sits in the play's `shell` beside `steps`; its `screen` is read
  the same way.
- **The answer's screens** are the base's `shell.screens` (`controls: {ID → {box, …}}`), with the contract's `modal`
  and `contrast` added.
- **Failures** start with their code (the plug-in's convention). Names are matched as whole words, case-blind; `_` is
  part of a word.
- **Labelled controls only** carry a contrast to check: rows have no text, so the design's null applies to them.

## At the base

`BASE-FAILURE.txt` is the run at the base. AC1's and AC2's stack shell is refused by the 32-control cap
(`shell.control`: the inventory lists 101 controls). AC3 has no modal layers: the ninth `deeper` is not refused, no
`layers` or `focus_stack` exist, and the trapped shell plays. AC4's replicas don't start: `Plant::parse` knows neither
plant.

## Not tested, because no criterion here reaches it

The `ui.tree@1` cap, `enabled: false` traps, resizing between plays, the tie case in an offset parent, the back
journey's count of a closing press, the offset reset when a layer closes, and the first pad move after a restore.
They are follow-ups for the implementer's own tests.
