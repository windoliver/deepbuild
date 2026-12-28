# Acceptance tests for #3990: `ui.scroll@1`, `ui.tree@1` and `ui.tabs@1`

Written first, by a blind job that saw only the issue, its design sections, the owner's surface contract and the base
commit `850a2d2bf` ("Merge pull request #5343"). No implementation existed, and no other worktree, branch, pull request,
stash or session was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job. Upstream tests ported to the same contract live in `tests/acceptance/3990-oracle/`, another job's.

## What was read

- The issue #3990: its Scope, Fields, design line, four criteria and Proof line.
- `node scripts/design-section.mjs --issue 3990`: Control; Control: picks on rows and grid focus; Control: scroll. And
  `docs/canvas-primitives.md`'s Paint (fill and stroke), for the rule that a fill names a look role, never a color.
- The owner's contract for this issue: the three kinds' params, `state.ui` and `state.ui_focus`, the events, focus
  among containers, each kind's rules, drawing, the `ui.draw` and `ui.hit` timings, and the two planted names.
- At the base, only for surfaces and conventions: AGENTS.md; `tests/acceptance/539/` (README, `helpers.ts`), whose
  scenario shape, `Script` and camera mapping are copied and cut down here; `tests/acceptance/542/helpers.ts` (the wheel
  event); `tests/acceptance/3979/` (`lane.json`, `twins.json`, `tsconfig.json`); the timed tests of `1636/`, `2888/` and
  `5068/`; `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `scripts/loads-lint.mjs`,
  `scripts/lanes.mjs` (a lane file's `why`), `scripts/proof-runs.mjs` (`twins.json`), `scripts/proof-change.mjs`
  (`criterionId`), `scripts/lease`, `scripts/throttle.mjs`; `crates/deep-show/src/input.rs` and `input/actions.rs` (the
  event and pad parse); `crates/deep-canvas-marks/looks/clean.json` (role names).

Every expected value comes from the issue and the contract's rules, written as literals.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s; every test's title starts `AC<n> #3990.<id>`.

| AC | ID | File (tests) | What it asserts |
| --- | --- | --- | --- |
| AC1 | `#3990.043633b6` | `ac1-scroll-follow.test.ts` (2) | A `ui.scroll@1` of 10,000 rows of 24 u in a 200 × 240 u box: at the start offset [0, 0], max [0, 239,760], drawn [0, 9]; a wheel of 2,400 px down gives 0 < y < max with drawn `[floor(y / 24), min(10,000, ceil((y + 240) / 24)) − 1]`; wheels of 1,000,000 px down (and 300 px right) and 5,000 px more give [0, 239,760] and drawn [9990, 9999]; wheels of 1,000,000 px up (and 300 px left) and 5,000 px more give [0, 0] and [0, 9]. Then, from a fresh presentation, once by ArrowDown and once by the d-pad's down: the first press focuses the list at row 0 and moves nothing, 50 more focus row 50, and the offset is [0, 984], drawn [41, 50] |
| AC1 | `#3990.043633b6` | `ac1-frame-budget.test.ts` (1, timed) | After a wheel to the bottom, a press on row 9993 with `timings: true` (it must focus row 9993): `ui.draw + ui.hit`, one warm-up and five fresh `deep-show` processes, each with the one-minute load and the idle cores read around it, judged by `judgeLimit` against 2 ms. PASS passes, FAIL fails, anything else fails `INCONCLUSIVE:` with the reading |
| AC2 | `#3990.a1a73cd1` | `ac2-tree-focus.test.ts` (2) | A 3-level tree (`root`; `a` with `a1`, `a2`; `b` with `b1`, `b2`; `c`), with `hide_root: false` (19 steps) and `hide_root: true` (18 steps): entering, wrapping previous and next, collapse and expand by ArrowLeft and ArrowRight, a child by ArrowRight, a parent by ArrowLeft, a revision removing `b` and its children, a revision moving `c` before `a`, wrapping again, End. After every step the focused row ID and `shown` equal the literals the contract's rules give, the open state kept across revisions included |
| AC3 | `#3990.1f2c57b6` | `ac3-tabs-panes.test.ts` (1) | A `ui.tabs@1` over panes `p1`–`p4`, `rect@1` items of distinct fills stacked over one pane area (`p4` added later, `p2` removed later). Eleven steps: the first presentation, a press on header 2, ArrowLeft, ArrowRight, ArrowRight at the end, revisions changing `active` to 1, adding `p4`, reordering to p3, p4, p1, p2, removing the shown `p2`, `active` −1 and `active` 3 of 3. After each: `shown` and `index` the expected literals; the live view's pane area shows the shown pane's fill; a press in the pane area sets `hit` to the shown pane and selects no inactive pane; `deep-show` exits 0 with a reply per call |
| AC4 | `#3990.5c821e5c` | `ac4-planted.test.ts` (2) | `ui_skips_follow_focus`: AC1's row-50 judgement, by keys and by the d-pad, fails naming row 50 not shown whole. `ui_tabs_hit_inactive_panes`: AC3's judgement fails naming a press in the pane area that met `p3` or `p4` while another pane showed |

`twins.json` maps AC1 and AC3 each to its plant, and AC4 to both.

## Run them

```sh
npm ci   # once in a fresh worktree, or `cp -cR` a sibling's node_modules whose package-lock.json matches
PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  CARGO_TARGET_DIR=<this tree>/target NO_COLOR=1 \
  node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/3990 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/3990
```

Each file builds `deep-show` once in `beforeAll` (`scripts/lease cargo build --locked --bin deep-show`, honoring
`CARGO_TARGET_DIR`, with the 1.99.1 toolchain's bin on PATH where it exists) and copies it to a temporary folder.
Evidence stores and binaries are temporary and deleted. Node built-ins, vitest, `../467/helpers.ts`'s PNG reader
(imported read only) and `scripts/benchmark.mjs` (imported); no process is started but `scripts/lease`, `cargo` and
`deep-show`, each waited for. `lane.json` runs the folder alone (its files start cargo and read `target/`) and lists the
timed file and the slow ones.

## Surfaces invented beyond the contract

The contract leaves these open; each is the smallest reading the criteria need.

- **The page and the panel.** Every document is a 400 × 400 u figure with the contract's camera; the panel is
  `[0, 0, 800, 800]`. Panel points come from the camera `scope` reports in a first run, as #539's suite maps them.
- **Items.** `items` is keyed by ID, each item with `id`, `name` and a fractional `order` string. The tabs container's
  order is below its panes', so the panes draw over its background.
- **Presented.** A `deep_show` reply counts as presented when its outcome is `presented`, it has no error, and no issue
  is `unknown_kind`.
- **Fills.** The Paint rules allow only look roles, so the panes fill with `term_red`, `term_green`, `term_blue` and
  `term_yellow`. Each role is also drawn as a 16 × 16 u swatch below the tabs' box. The live view's pixel at the pane
  area's centre (200, 216) belongs to a pane when it is within 8 code values of that pane's swatch in the same picture.
- **Reading the state.** A tabs step's `shown` and `index` come from a `scope` after the step. `hit` and the selection
  come from the reply to the release of a press at the pane area's centre. "Selects no inactive pane" means no element
  of `state.selection` names one. A tree step's state comes from a `scope` after it, and a scroll's from the reply to
  the event or a `scope`.
- **Events.** A wheel is one `{type: "scroll", phase: "change", pos, delta}` event. A d-pad press is `value: 1`
  followed 25 ms later by its release, `value: 0`. A press is a down and an up 60 ms apart.
- **The wheel's units.** The contract doesn't say whether a px delta passes through the camera, so the test pins
  exact offsets only at the clamped ends. In between it checks 0 < y < max and that `drawn` matches the offset.
- **The frame reading.** It is taken on the debug build the file builds. One run is one `deep-show` process. Its
  reading is the second of two presses on row 9993, after a wheel to the bottom. `judgeLimit` gets five runs with
  their loads and idle cores. A run that leaves under one core idle reads INCONCLUSIVE, so on a loaded machine the
  test fails `INCONCLUSIVE:` and the criterion's box stays unticked.
- **The tree's removal** removes `b` with its children, so no row is left with a parent that names no row.

## At the base

All three kinds are unknown at the base: their items are skipped, and no `state.ui` exists. Every AC1, AC2 and AC3 test
fails there because `state.ui` is missing. Both AC4 tests fail because the planted names answer `bad_input`.
`BASE-FAILURE.txt` is the run at the base.

## Not tested, because no criterion here reaches it

`h_mode` and `v_mode` beyond the defaults, `bars`, horizontal content wider than the box, `follow_focus: false`,
PageUp, PageDown, Home and End on the scroll, Tab and Escape among containers, presses on tree rows and disclosure zones,
`wrap: false`, a tree row whose parent names no row, an `active` read from a logic array, headers past the bar's ends,
and the drawing of rows, outlines and headers. They are follow-ups for the implementer's own tests.
