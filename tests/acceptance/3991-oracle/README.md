# Acceptance tests for #3991, Oracle lane: an upstream engine's scroll and tab container tests, pinned by commit, run against our output

Written blind, by a job that never saw an implementation of #3991 (none existed), from:

- issue #3991 (its Scope, Fields, design line, four criteria, Proof and Oracle lines, and its suggested focus
  restoration);
- its design sections (`node scripts/design-section.mjs --issue 3991`): Recipe: shell@1 game shell, with its
  paragraph "As built (#3991)", the contract here; Control; and Check input: shell journeys, read whole;
- its Oracle page, `doneright/oracles/issues/3991.md` on branch `doneright` of `DeepBuildAI/deepbuild`;
- the two upstream files that page pins, read from their vendor copies under `doneright/oracles/vendor/` on that
  branch;
- for surfaces only, at the base commit `a1ac3cb9b43024b82f37ce94a27385a5708cc02a`: `tests/acceptance/851/` (README,
  `helpers.ts`, `shell.ts`), whose harness is copied here and cut down, never imported; `tests/acceptance/3990-oracle/`
  (README, helpers and tests, for the folder's shape); `packages/checks/playtest/shell.ts` and `deepbuild.json`;
  `crates/deep-logic/src/shell.rs` and `src/shell/journey.rs` (the journeys' moves); `crates/deep-replica/src/drive/game_shell.rs`;
  `crates/deep-canvas-input/src/ui.rs` (the params of `ui.scroll@1`); `crates/deep-canvas-marks/looks/clean.json` (its
  roles' colours, for the labels' contrast); `scripts/lease`.

No other worktree, branch, pull request, stash or transcript was read. #136's rule applies: a linked test counts only
when run against our output, so every case builds a shell document with the design's fields, plays it through the
`shell.journeys` check in a replica, and asserts on what the check and the replica's rows answer; no engine is called
directly. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding).

Scope: criteria 1 (`#3991.c809fa9e`) and 2 (`#3991.97e2dae9`), the ones the page links upstream tests to. Criteria 3
(`#3991.1fd1ed65`) and 4 (`#3991.2fcaa6d9`, the planted twins) have none and stay with `tests/acceptance/3991/`, as do
criterion 1's Confirm Drop layer and criterion 2's restoration after Confirm Drop, after a resize, and its contrast.

## Sources

| Criterion | Upstream, pinned | File | Cases | Use | License |
|---|---|---|---|---|---|
| 2 | the upstream engine's repository, commit `ed1daf0bf001b61586d9930840f2f1394092c079` | `tests/scene/test_scroll_container.cpp` | Default behavior | port: `scroll-container.test.ts` | MIT |
| 1 | the same commit | `tests/scene/test_scroll_container.cpp` | ensure_control_visible and follow_focus | port: `scroll-container.test.ts` | MIT |
| 1 | the same commit | `tests/scene/test_tab_container.cpp` | tab operations: set current tab; change current tab by changing visibility of children | port: `tab-container.test.ts` | MIT |

No upstream code is copied, so no file carries a license notice, and a blind suite's file carries no comment: this
table is each file's provenance, and each `describe` names its upstream case.

## Upstream's cases as ours

The fixture (`helpers.ts`, `shellDocument`) is a board holding one `shell@1` item, `game`, its screens 1280 × 720
boards letterboxed into the reference window, 1512 × 982 (scale 1.18125, 65.75 px down). Besides the six required
screens it has `hud` (`inventory_button` goes to `inventory`; `map_button` goes to `settings`), `inventory` (`modal:
true`: a `ui.scroll@1` list `inventory_list` at [340, 80, 600, 480] of 100 rows of 48, each row `slot_<k>` a press
with `row: k` that goes to `inspect`, and `close_button`, back, at [540, 600, 200, 64], exactly over the HUD's
`map_button`) and `inspect` (`modal: true`, `inspect_back`, back). Buttons are `raised` rects with `ink` labels. Its one
level, never entered, is a logic item whose program does nothing.

- **Default behavior** (criterion 2): upstream's scroll starts at 0. The layout journey's answer for the inventory
  screen gives `slot_0` to `slot_9`, the rows whole inside the list's 480 u at offset 0, a box inside the list's box at
  their row's place (y and height ± 1 px), and every other slot none; the journey passes, so every layer passes
  `ui.layout`.
- **ensure_control_visible and follow_focus** (criterion 1): upstream's target outside the visible area is `slot_37`,
  which the same check's layout answer gives no box at offset 0, so it takes no tap. The `moves` journey activates
  `hud_button`, `inventory_button` and `slot_37` with keys, a pad and touches alone: keys and the pad focus `slot_37`
  on the row before Item Inspect opens; touches reach it only by scrolling the list first. Every run shows the layers
  `[hud]`, `[hud, inventory]`, `[hud, inventory, inspect]` in turn, ends with `focus_stack` `[{hud, inventory_button},
  {inventory, slot_37}]`, the check passes and the three runs end on one full-state hash.
- **set current tab** and **change current tab by changing visibility of children** (criterion 1): upstream's current
  tab is the top layer, and its hidden tabs the layers under it. The `moves` journey opens Inventory over the HUD,
  activates `slot_2`, then backs out of Item Inspect and Inventory, with each device: no row with a layer over the HUD
  has focus off its top layer, the first focus on Inventory is `slot_0` (its first enabled control, never the HUD's),
  the layers go `[hud]`, `[hud, inventory]`, `[hud, inventory, inspect]`, `[hud, inventory]`, `[hud]`, and the last row
  is the HUD alone with an empty `focus_stack` and focus back on `inventory_button`, the control that opened Inventory.
  With touches, Inventory's back is a tap on `close_button`, which lies over the HUD's `map_button`: the run never
  shows `settings`. The check passes and the three runs end on one full-state hash.

## Left out or changed, and why

- Scroll **Default behavior**: upstream's follow_focus is off by default; the design's rows always follow focus, so
  nothing sets it. Scroll and hint modes, tiling, scroll_horizontal_by_default, draw_focus_border, clip_contents and
  the bars: no counterpart in a shell (themes and editor features).
- Scroll **ensure_control_visible and follow_focus**: upstream reveals on both axes; a shell list's rows span its width
  and follow focus on y only. Upstream reads the scroll offsets; a list's offset is viewer state no row reports, so the
  port reads it through what a tap can meet: no box at offset 0, then a tap that meets `slot_37`. A programmatic
  ensure_control_visible with no focus change has no counterpart.
- Scroll **Scroll modes**: no bar modes in a shell. **Scroll values and property setters**: the journeys have no move
  for a raw drag or a set offset (drags happen only as the replica's way to a row with touches); custom steps,
  deadzone and the rest have no counterpart. **Configuration warnings**: no counterpart.
- Tabs **set current tab** and **change current tab by changing visibility of children**: upstream hides the tabs that
  aren't current; the design keeps the layers under a modal drawn, taking no input, so the port asserts on focus and
  taps, never on what is drawn (the check judges from rows, never a frame). Upstream's previous tab on hiding is, here,
  back closing the top layer and returning focus to the control that opened it. The out-of-range tab is criterion 3's
  ninth layer, which the page gives no upstream test, so it stays with the main suite. `deselect_enabled`: no
  counterpart.
- Tabs **add**, **remove** and **move tabs**, **initialization**, **layout and offset**, **tab position**, **Mouse
  interaction** (tab headers and drag and drop), the signals, titles, tooltips and the disabled and hidden flags: a
  shell has no tab headers, no reordering and no layer that exists before it is opened.
- The planted twins (`focus-resets-on-back`, `focus-escapes-modal`) are criterion 4's and stay with the main suite.

## Surfaces invented beyond the design

- The journey `moves`, with the input's `moves: [{activate: ID} | {back: true}]` played in order with each device, as
  the base's playtest plug-in and replica already take it; the design names only `{activate: ID}` (with touches, on a
  row that shows no box).
- The check is `host.runCheck('shell.journeys', spec, …)` with its input in the spec's `play`, on an extension host with
  `packages/checks/playtest` installed and loaded, its replica one `deep-drive` (with `--features env-plants`) that the
  hub routes `{call: 'play', piece, …}` to as `{call: 'play', document, assets, …}`, as #851's suite reads it.
- A row's `layers` and `focus_screen` are screen IDs (an index is read as the screen's place: the six, then `hud`,
  `inspect`, `inventory`, the order the document lists them), `focus_stack` entries are `{screen, control}` by ID, and
  `focus` is the control's ID or none.
- The layout journey's answer gives each screen's controls' boxes at their lists' starting offset, 0, in its `screens`,
  with `box` null for a row that isn't whole in its list.
- A level that is never entered may be a logic item whose program, assembled by hand in `helpers.ts`, exports only its
  memory, `reads_at`, `writes_at`, `init` and `step`.

## Run

```sh
npm ci                                   # once, in a fresh worktree
scripts/lease npm run build --workspaces # the playtest plug-in reads built packages
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  CARGO_TARGET_DIR=target NO_COLOR=1 node scripts/throttle.mjs test --wait 120 -- \
  npx vitest run --root tests/acceptance/3991-oracle --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3991-oracle/tsconfig.json
```

Each file builds `deep-drive` once, through `scripts/lease cargo build --locked -p deep-replica --bin deep-drive
--features env-plants` in `CARGO_TARGET_DIR` (the checkout's `target` when unset), copied to a temporary folder, starts
one replica and opens one hub. Processes are the file's children, stopped by PID. No cargo is `BLOCKED:`, never a
pass; nothing here is timed. `lane.json` runs the folder alone. `BASE-FAILURE.txt` is the run at the base.
