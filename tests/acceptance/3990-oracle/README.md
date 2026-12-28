# Acceptance tests for #3990, Oracle lane: an upstream engine's scroll, tree and tab container tests, pinned by commit, run against our output

Written blind, by a job that never saw an implementation of #3990 (none existed), from:

- issue #3990 (its Scope, Fields, design line, four criteria, Proof and Oracle lines);
- its design sections (`node scripts/design-section.mjs --issue 3990`): Control; Control: picks on rows and grid focus;
  Control: scroll;
- its Oracle page, `doneright/oracles/issues/3990.md` on branch `doneright` of `DeepBuildAI/deepbuild`;
- the three upstream files that page pins, read from their vendor copies under `doneright/oracles/vendor/` on that
  branch;
- the owner's surface contract for #3990 (the kinds' params, `state.ui` and `state.ui_focus`, the events, focus among
  containers, each kind's rules), and, for the scenario's shape only, `tests/acceptance/539/` (README and helpers),
  `tests/acceptance/3979-oracle/`, `tests/acceptance/467/helpers.ts`'s PNG reader, `scripts/lease`,
  `scripts/lanes.mjs` and `crates/deep-show/src/input.rs` (how an `input` event is read) at the base commit
  `850a2d2bf1267211780180b489cc7612e5368b2b`.

No other worktree, branch, pull request, stash or transcript was read. #136's rule applies: a linked test counts only
when run against our output, so every case builds our documents with `ui.scroll@1`, `ui.tree@1` and `ui.tabs@1`, plays
them through `deep-show run` and asserts on what its replies say (`state.ui`, `state.ui_focus`, `view`'s picture); no
engine is called directly. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

Scope: criteria 1 (`#3990.043633b6`), 2 (`#3990.a1a73cd1`) and 3 (`#3990.1f2c57b6`), the ones the page links upstream
tests to. Criterion 4 (`#3990.5c821e5c`, the planted twins) has none, and stays with `tests/acceptance/3990/`, as do
criterion 1's frame budget, criterion 2's expand and collapse, and criterion 3's keys and logic-fed `active`.

## Sources

| Criterion | Upstream, pinned | File | Cases | Use | License |
|---|---|---|---|---|---|
| 1 | the upstream engine's repository, commit `ed1daf0bf001b61586d9930840f2f1394092c079` | `tests/scene/test_scroll_container.cpp` | Default behavior; Scroll modes; Scroll values and property setters; ensure_control_visible and follow_focus | port: `scroll-container.test.ts` | MIT |
| 2 | the same commit | `tests/scene/test_tree.cpp` | Create and remove items; Clear items; Get last item; Get last item after removal; Previous and Next items, with hide root, wrapping, wrapping with hide root | port: `tree.test.ts` | MIT |
| 3 | the same commit | `tests/scene/test_tab_container.cpp` | tab operations (add, remove, move, set current tab); initialization; layout and offset (tabs are arranged next to each other); Mouse interaction (Click to change current) | port: `tab-container.test.ts` | MIT |

No upstream code is copied, so no file carries a license notice, and a blind suite's file carries no comment: this
table is each file's provenance, and each `describe` names its upstream case. Each case is re-expressed with upstream's
sizes and orders in our documents.

## Upstream's cases as ours

Every document is a figure on a page the panel shows at one page unit a px (the panel's rect is the page's size; the
camera probe checks it), with the input module in `requires.modules`.

- **Default behavior**: upstream's 20 × 20 content in a 100 × 100 container, and beside it one that overflows (300 ×
  200 content), both with no mode given: offset [0, 0], no focus, `ui_focus` null; the first's max [0, 0] and no bars,
  the second's max [200, 100] and both bars (auto, not off, by default).
- **Scroll modes**: upstream's 100 × 100 content (5 rows of 20, 100 wide) in containers of 50 and 150 under auto, off
  and show: bars and max as upstream's visibility checks say. Upstream's ensure_control_visible with the mode disabled:
  End on the off 50 × 50 container focuses row 4 and leaves the offset [0, 0], where End on the auto one moves it to
  [0, 50].
- **Scroll values and property setters**: upstream's 300 × 300 content in 100 × 100; its setters (25, 35) are a wheel
  of [25, 35] at the box's centre, read back exactly; then a wheel past each end reads [200, 200] and [0, 0] (the
  contract's clamp), with `drawn` each time.
- **ensure_control_visible and follow_focus**: upstream's target outside the view is row 50 of 10,000 rows of 24 in a
  240-high box: focused by ArrowDown then PageDown × 5, and again by the d-pad's `down` × 50 after Home, the offset is
  [0, 984] (row 50 whole, at the viewport's bottom) and `drawn` [41, 50]; with `follow_focus: false` it stays [0, 0].
- **Tree cases**: upstream's root and children are rows (`parent` names the root); creating, inserting at index 0,
  removing, adding back and clearing are revisions of `rows` (a second `deep_show` of the same document); child counts
  and last items are `shown`; get_next_visible and get_prev_visible are ArrowDown and ArrowUp from the focused row, End
  the last item. Each test compares the whole walk, `shown` after each revision and `focus` after each step, with the
  expected row IDs. `wrap: false` for upstream's calls without wrapping, where a null next or previous is focus staying.
- **Tab cases**: upstream's child controls are `rect@1` panes in the pane area, one per tab, each where only it lies;
  adding, removing and moving children are revisions of `tabs` (a removed tab's pane item is removed too, named in the
  `deep_show` call's `removes`, as the base requires of a revision that leaves an item out);
  set_current_tab is a revision's integer `active`; get_current_tab is `index` and the current control `shown`;
  is_visible is the live `view`'s colour at the pane's own centre against a swatch of the same fill outside the
  container. Clicks are presses and releases; a click on a header's position is a press inside its span of the bar.

## Left out or changed, and why

- Scroll **Default behavior**: upstream's follow_focus defaults to off; the contract's to true, so the follow_focus case
  leaves it unset and expects the offset to move. Scroll hint mode and tiling, scroll_horizontal_by_default,
  draw_focus_border, clip_contents and the bar objects' existence: no counterpart (themes and editor features).
- Scroll **Scroll modes**: SHOW_NEVER (a hidden bar that still scrolls) and RESERVE have no mode in the contract.
  Upstream's resize of one container is two containers of each size in one document.
- Scroll **Scroll values and property setters**: custom steps, deadzone, scroll_horizontal_by_default, the hint modes
  and the focus border: no counterpart. The follow_focus setter is a flag no state reports; its behaviour is the next
  case. The clamp past each end is the contract's (criterion 1), beyond upstream's in-range values.
- Scroll **ensure_control_visible and follow_focus**: upstream reveals on both axes; the contract follows focus on y
  only (a row spans the content's width), so x stays 0. A programmatic ensure_control_visible without a focus change has
  no counterpart.
- Scroll **Configuration warnings**: no counterpart (a scroll's content is its rows, never child controls).
- Tree **Previous and Next items** (both): get_next and get_prev (siblings only) have no key; get_next_visible and
  get_next_in_tree agree in these fixtures (every row open), so both are ArrowDown.
- Tree **Previous and Next items wrapping with hide root**: upstream wraps from the last child to the hidden root (and
  from the hidden root to the first child); the contract never shows or focuses a hidden root, so ArrowDown from `c3`
  focuses `c1`, the first shown row. Upstream's wrap from the first child back to the last is kept.
- Tabs **set current tab**: upstream refuses −5 and 5 and keeps tab 1 current; the contract clamps an out-of-range
  `active` to the nearest tab, so −5 shows tab0 and 5 shows tab2, each alone. "Set to same tab" is the second press on
  the same header in Click to change current (a revision with no change is no revision).
- Tabs **initialization**: "cannot set current tab to an invalid value before tabs are set": upstream keeps tab 0 for
  100; the contract clamps, so `active: 100` over two tabs shows tab1. "children visibility before entering tree" and
  "setting current tab and changing child visibility after adding": panes have no visibility of their own that selects
  a tab.
- Tabs **change current tab by changing visibility of children** and `deselect_enabled`: no counterpart, as above.
- Tabs: get_previous_tab, the `tab_selected`, `tab_changed`, `tab_clicked` and `active_tab_rearranged` signals, titles,
  tooltips and the disabled and hidden flags: no counterpart in `state.ui`.
- Tabs **layout and offset**: the theme's side margin and **tab position** (a bar at the bottom, the child anchored under
  the bar): the contract has no bar position and never moves a pane. Upstream's header rectangles are read through
  presses at each header's span and at the bar's right end.
- Tabs **Mouse interaction**: upstream's click outside the tabs at the container's corner is a press on the inactive
  tab0's pane in the pane area, which must change nothing and meet no pane (`hit` null), after a press on the shown
  pane met it. **Drag and drop internally** and **to different TabContainer**: the contract has no drag to rearrange
  and no second container to drop into; reordering is a revision of `tabs`, ported in move tabs.

## Surfaces invented beyond the contract

- The panel's rect is the page's size, so a wheel's px delta and the page units it scrolls are the same number; the
  camera probe (a bare page of the same size, its scope read) fails the file if the panel shows another scale.
- A d-pad press is `{type: "pad", button: "down", value: 1}` then `value: 0` 40 ms later.
- `ui_focus` stays on its container across revisions of the document, so keys after a revision still reach the tree.
- A tabs container whose `tabs` go from none to some (an unchanged `active`) shows `tabs[clamp(active)]`, as at the
  first presentation: criterion 3 says it never hides all panes. Used in add tabs and in remove tabs' re-add.
- A pane counts as drawn when the colour at its centre in `view` is within 6 codes of a `rect@1` swatch with the same
  fill (`role: accent`) outside the container; a pane that isn't drawn shows the container's background there.
- Containers and panes are ordered by their `order` strings (`b1` … for containers, `c0` … for panes, above them).

## Run

```sh
npm ci   # once, in a fresh worktree
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  CARGO_TARGET_DIR=target NO_COLOR=1 node scripts/throttle.mjs test --wait 120 -- \
  npx vitest run --root tests/acceptance/3990-oracle --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/3990-oracle/tsconfig.json
```

Each file builds `deep-show` once, in `beforeAll`: `scripts/lease cargo build --locked --bin deep-show` in
`CARGO_TARGET_DIR` (the checkout's `target` when unset), copied to a temporary folder. Each test plays one scenario
(one or more documents in panels of their own, on the scope's virtual clock) through `deep-show run`, in a temporary
evidence store, deleted after it. `lane.json` runs the folder alone. No cargo is `BLOCKED:`, never a pass; nothing here
is timed. `BASE-FAILURE.txt` is the run at the base.
