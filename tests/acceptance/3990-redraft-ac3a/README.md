# Blind redraft a for #3990: criterion 3 (`ui.tabs@1`) and the tabs half of its planted criterion 4

Written from issue #3990's body, the design sections it links (`node scripts/design-section.mjs --issue 3990`: Control;
Control: picks on rows and grid focus; Control: scroll), the owner's surface contract for #3990 and the base commit
`850a2d2bf` ("Merge pull request #5343"), by a job that never saw an implementation; none existed, and no other worktree,
branch, pull request, stash, transcript or `tests/acceptance/3990*` folder was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a further blind redraft.

## What was read

- The issue: its Scope, Fields, Design line, four acceptance criteria and Proof line ("On the merge base `ui.scroll@1`,
  `ui.tree@1` and `ui.tabs@1` are refused as `unknown_kind`").
- The owner's contract: `deep-show run` as `tests/acceptance/539/` drives it; the figure document; `ui.tabs@1 {box,
  tabs, active, bar}`; `state.ui.<id> = {kind, shown, index, hit}` and `state.ui_focus`; presses, keys and the focus
  rules among containers; the tabs rules (headers, `active` clamped, the shown pane kept by ID, inactive panes neither
  drawn in `view` nor met by input, `hit`); a pane tested in `view` by its own fill at a point only it covers; the
  planted name `ui_tabs_hit_inactive_panes`.
- At the base, only for surfaces and conventions: AGENTS.md (Proof); `scripts/proof-change.mjs` (`criterionId`);
  `scripts/alone-lint.mjs`; `tests/acceptance/539/` (README, `helpers.ts`, `twins.json`, `tsconfig.json`) and
  `tests/acceptance/542/fixtures.ts` (the figure's form), `tests/acceptance/3979/lane.json`; `../467/helpers.ts`'s PNG
  reader (imported read only); `crates/deep-show/src/main.rs` (the `deep_show` call's `removes`);
  `crates/deep-canvas/src/show.rs` (`whole_diff`, `unintended_removal`); `crates/deep-canvas/src/scope.rs` (a click
  selects the item it hits, `state.selection`); `crates/deep-canvas-marks/looks/clean.json` (the shipped look's
  `term_bright_*` roles, the panes' fills).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: `#3990.` + the first 8 hex digits of the SHA-256 of each criterion's text, trimmed,
white space collapsed.

| AC | ID | File (tests) | What it asserts |
| --- | --- | --- | --- |
| AC3 | `#3990.1f2c57b6` | `ac3-tabs-walk.test.ts` (1) | The tabs walk below in one `deep-show run`: every revision presented with no error and no `unknown_kind`; after each of its 19 steps `state.ui.tabs` shows the expected pane at the expected index, a press at the point every pane covers hits the shown pane and selects no inactive one, and the live `view` shows the shown pane's fill there and at its own point while no other pane's fill shows at that pane's own point; the run exits 0 with one reply per call (still answering) |
| AC4 (tabs half) | `#3990.5c821e5c` | `ac4-planted-tabs-hit.test.ts` (1) | AC3's own judgement on the walk run with `planted: "ui_tabs_hit_inactive_panes"` fails, and a failure names a press in the pane area that hit or selected an inactive pane |

`twins.json` maps AC3's ID to `ui_tabs_hit_inactive_panes`.

## The fixture and the walk (`tabs.ts`)

A 240 × 200 u figure in a 480 × 400 px panel, its camera over the page. `tabs` is `ui.tabs@1` with `box: [20, 20, 200,
160]`, `bar: 32` (headers y 20 to 52, the pane area below) and `order: "b0"`. The panes are four `rect@1` items inside
the pane area, stacked over its middle, each reaching into a corner of its own, in distinct fills of the shipped look:

| Pane | `box` | `order` | Fill role (sRGB) | Its own point |
| --- | --- | --- | --- | --- |
| `pane_a` | [20, 52, 140, 90] | c1 | `term_bright_red` (#fd1429) | (50, 71) |
| `pane_b` | [80, 52, 140, 90] | c2 | `term_bright_green` (#0f9f66) | (190, 71) |
| `pane_c` | [20, 90, 140, 90] | c3 | `term_bright_blue` (#1585f4) | (50, 161) |
| `pane_d` | [80, 90, 140, 90] | c4 | `term_bright_yellow` (#8c8c13) | (190, 161) |

Every pane covers (120, 116), where each step presses; the topmost there is the highest `order` present, so whenever
the shown pane isn't the topmost an inactive pane is under the press. A revision's document holds exactly the panes its
`tabs` names. Expected values follow the contract's rules:

| # | Step | Shown, index |
| --- | --- | --- |
| 1 | presented: tabs [a, b, c], active 1 | b, 1 |
| 2 | a press on header 2 of 3 | c, 2 |
| 3–5 | ArrowLeft three times | b, 1; a, 0; a, 0 (stops at the first) |
| 6 | ArrowRight | b, 1 |
| 7 | revision adding d first: [d, a, b, c], active 1 (unchanged) | b, 2 (kept by ID) |
| 8–9 | ArrowRight twice | c, 3; c, 3 (stops at the last) |
| 10–11 | ArrowLeft twice | b, 2; a, 1 |
| 12 | revision reordering: [c, d, b, a], active 1 | a, 3 (kept by ID) |
| 13 | revision removing the shown a: [c, d, b], `removes: ["pane_a"]` | b, 2 (its index 3 clamped) |
| 14 | revision: active −1 | c, 0 |
| 15 | a press on header 1 of 3 | d, 1 |
| 16 | revision: active 3 (n) | b, 2 |
| 17 | a press on header 0 of 3 | c, 0 |
| 18 | revision: active 64 | b, 2 |
| 19 | revision: active 1 | d, 1 |

After each step: `scope`; a press and release at (120, 116) (it also keeps the tabs focused for the next key); `view`.
Pixels are read at the page point mapped through the scope's camera and rect, to within 16 codes of the fill.

## Run them

```sh
npm ci   # once, in a fresh worktree
PATH=$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/3990-redraft-ac3a \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/3990-redraft-ac3a
```

Each file builds `deep-show` once in `beforeAll` (`scripts/lease cargo build --locked --bin deep-show`, the tree's own
`target` or `CARGO_TARGET_DIR`) and copies it to a temporary folder; evidence stores are temporary and deleted.
`lane.json` runs the folder alone (binary). No test reads a timing or the machine's load.

## Surfaces invented beyond the contract

- The panes overlap rather than share one box, so each has a point only it covers, which the contract allows `view` to
  be tested by; all four still lie in the pane area and cover the press point.
- "Meets only the shown pane" is read as both `hit` equal to the shown pane and `state.selection` (the scope's click,
  which the press goes on to) naming no inactive pane; the shown pane may be selected or not.
- A revision is accepted when its `deep_show` reply's `outcome` is `presented` with no error issue and no
  `unknown_kind` in its `issues` or `notices` (at the base the tabs item's `unknown_kind` is a notice).
- The view's PNG may be at another scale than the panel's px (the base draws a 480 × 400 px panel as 240 × 200); points
  are read at the image's own scale.
- Fill colors are the shipped clean look's `term_bright_*` roles, read from `view` as sRGB.

## Not tested here

`active` as `<logic ID>.<array>`; d-pad presses; Tab and Escape among containers; `ui.scroll@1` and `ui.tree@1`
(criteria 1 and 2) and the scroll half of criterion 4; the frame budget.

`BASE-FAILURE.txt` is the run at the base.
