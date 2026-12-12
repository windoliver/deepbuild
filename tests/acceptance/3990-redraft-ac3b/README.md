# Blind redraft of #3990's AC3, with AC4's tabs half as its planted twin

Written blind, from issue #3990's body, its three design sections (`node scripts/design-section.mjs --issue 3990`: Control;
Control: picks on rows and grid focus; Control: scroll), the owner's surface contract for #3990 and the base commit
`850a2d2bf` ("Merge pull request #5343"), by a job that saw no implementation; none existed. No other worktree, branch,
pull request, stash or `tests/acceptance/3990*` folder was read. The implementer doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft.

## What was read

- The issue: its Scope, Fields, the design line it adds, its four acceptance criteria and its Proof line.
- The owner's contract: `deep-show run` scenarios as #539's suite drives them; the `ui.tabs@1` params (`box`, `tabs`,
  `active`, `bar`); `state.ui` and `state.ui_focus`; the press, key and pad events; focus among containers; the tabs'
  shown-pane rules, hit rule and drawing; the planted name `ui_tabs_hit_inactive_panes`.
- At the base, for surfaces and conventions only: AGENTS.md (Proof); `tests/acceptance/539/` (README, helpers,
  fixtures, one test); `tests/acceptance/3979/lane.json`; `crates/deep-canvas/src/show.rs` (`whole_diff`) and
  `crates/deep-show/src/main.rs` (a `deep_show` call's `removes`); `crates/deep-canvas/src/scope.rs` (a press's `hover`,
  a click's `selection`, a double click's fly); `scripts/alone-lint.mjs`, `scripts/twins-lint.mjs`,
  `scripts/proof-runs.mjs` (twins.json's shape).

## Criteria

| AC | ID | Test | What it judges |
| --- | --- | --- | --- |
| AC3 | `#3990.1f2c57b6` | `ac3-tabs-panes.test.ts`, the first test | After each of eleven steps (presentation, a header press, two keys, revisions changing `active` to 2, −1, 3 and 64, adding, reordering and removing tabs), exactly one pane shows, deep-show still answers, and a press in the pane area meets only the shown pane |
| AC4 (tabs half) | `#3990.5c821e5c` | `ac3-tabs-panes.test.ts`, the second test | The same judgement under the planted `ui_tabs_hit_inactive_panes` fails, naming an inactive pane the press meets |

`twins.json` maps AC3's ID to `ui_tabs_hit_inactive_panes`. The scroll and tree criteria and AC4's scroll half are other
jobs'.

## Run it

```sh
npm ci
node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/3990-redraft-ac3b \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/3990-redraft-ac3b
```

The file builds `deep-show` once in `beforeAll` with `scripts/lease cargo build --locked --bin deep-show` in this tree's
own `target` (`CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0`, the 1.99.1 toolchain's bin on `PATH` when it exists),
so `lane.json` runs the folder alone for `binary`. Evidence stores are temporary folders, deleted after each test. Only
`../467/helpers.ts`'s PNG reader is imported from another suite.

## The fixture

One figure, 256 × 256 u, in a 896 × 896 px panel, a 2D orthographic camera over the page. `tabs`, a `ui.tabs@1` at order
`a1`: `box` [16, 16, 192, 192], `bar` 32, so the pane area is [16, 48, 192, 160]. The panes are `rect@1` items with that
same box and distinct look-role fills, stacked above the container: `pane_a` ink (`a2`), `pane_b` muted (`a3`), `pane_c`
focus (`a4`), `pane_d` session_readout (`a5`). Below the box, one 40 × 32 u swatch per fill (`swatch_pane_a` …, order
`a6`) gives the colors the live view draws each fill in. At the base the default look draws them (27, 29, 34),
(139, 143, 151), (79, 70, 229) and (176, 32, 127) on a white ground; its accent is ink's color, so accent isn't used.

| Step | Sent | `shown`, `index` |
| --- | --- | --- |
| 1 | tabs [a, b, c], active 0 | a, 0 |
| 2 | a click on header 2's centre | c, 2 |
| 3 | `ArrowLeft` (the tabs hold focus from the press) | b, 1 |
| 4 | `ArrowLeft` | a, 0 |
| 5 | revision: active 2 | c, 2 |
| 6 | revision: active −1 | a, 0 |
| 7 | revision: active 3 (n) | c, 2 |
| 8 | revision: tabs [d, a, b, c], `pane_d` added, active 3 | c, 3 |
| 9 | revision: tabs [c, d, a, b], active 3 | c, 0 |
| 10 | revision: tabs [d, a, b], `pane_c` removed (`removes: ["pane_c"]`), active 3 | d, 0 |
| 11 | revision: active 64 | b, 2 |

After each step: `scope`, `view`, then 1 s later a click (press, release 60 ms on) at the pane area's centre (112, 128).

## Surfaces and readings invented beyond the contract

- **Exactly one pane shows**: the step's `scope` reply has `state.ui.tabs` `{kind: "ui.tabs@1", shown, index}` equal to
  the table's, and the live `view` at (112, 128) draws the shown pane's fill, within 6 code values of its swatch in the
  same picture. The panes overlap whole, so no point is a pane's own; steps 1, 3, 4, 6, 8, 9 and 11 show a pane with a
  higher-order inactive pane over it, which an inactive pane that draws would cover. A fill no swatch matches is no
  pane shown. The swatch fills must differ by more than 40 codes, or the fixture fails.
- **Still answering**: each step's `scope` reply carries `state`, and the run exits 0 with one reply per call.
- **A press meets only the shown pane**: the release's reply has `state.ui.tabs.hit` equal to the shown pane, and neither
  its `state.selection` nor its `state.hover` (the scope's press) names an inactive pane. The click comes 1 s after the
  previous call so the base's double click never flies the camera.
- **A header press** is a click at the header's centre, header k of n at x = 16 + (k + 0.5) × 192 / n, y = 32.
- **Kept by ID**: steps 8 to 10 keep `active` at 3, so `shown` follows the contract's add, reorder and removal rules, not
  a changed `active`.
- Page points map to panel px through `state.camera` and `state.rect` from a first run's `scope`.
- Every revision is a whole document; the one that drops `pane_c` names it in `removes`. Each is judged `presented` with
  no error issue.
- The doc ID `01JB3990D00000000000000001`, the session `sess-3990`, the scope's 120 Hz clock and the display are #539's
  forms.

## The base

`BASE-FAILURE.txt` holds the run on the base: every revision is presented with no error issue, its notices say
`ui.tabs@1` is `unknown_kind` and skipped, `state.ui` is missing at every step, every pane draws and the press meets the
topmost, and the planted name answers the scenario `bad_input`.
