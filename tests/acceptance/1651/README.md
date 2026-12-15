# Acceptance tests for #1651: Bigger text: one app scale grows type, spacing and rows together

Written first and blind, at base commit `ae97037c24` (main), from issue #1651 (its Scope, six acceptance criteria and
Proof), the issues it leans on (#1458 for the `type` and `space` roles and the snapshot's `runs` and `views`, #1462 for
the action table, the replica's `menus` and the real app's keys, #1453's rules, #383 for the canvas's own zoom), the
design (`docs/technical-design.md`: Look; Keymap, placement, window) and the base, before any implementation. The
implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.
`TASTE.json` is the one file here a person's call changes.

## What was read at the base

`crates/deep-canvas-marks/looks/clean.json` (`type`: title 15, body 13, small 11; `space`; `shell`),
`crates/deep-app/src/actions.json` and `actions.rs` (the table, the View menu, `menu_key`), `plain.rs`'s `planted`,
`hub.rs`'s `root`, `crates/deep-replica/src/drive/{mod,see,check}.rs` (`launch`, `see` with `runs` and `views`, `act
press`, `open`, `show`, `menus`, `screenshot` with a locator, `add_text`), and the suites `1458` (and its
`redraft-ac13`), `1462`, `1454` and `1498` (whose figure document is copied here).

## How to run

On macOS, Node 24 or later and cargo 1.99.1 first on `PATH`, the workspaces installed and built (`npm ci; npm run
build --workspaces`; `shown.test.ts`'s hub needs the built CLI):

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1651 --no-file-parallelism --testTimeout=600000
DA1651_SCREENS=<dir> node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/1651 --testTimeout=600000 shown
node node_modules/typescript/bin/tsc -p tests/acceptance/1651/tsconfig.json
```

- **Builds.** `helpers.ts` builds `deep-drive` with `--features env-plants`, then plain, each copied to
  `$TMPDIR/da1651-bin-<uid>/`; a clean run uses the plain build, a plant the other. `shown.test.ts` builds `deep-app`
  and `deep-hook` through #1462's helpers.
- **Folders and processes.** Every replica runs in its own home under `/tmp/da1651-*`, with `TZ=UTC`. Nothing touches the
  real `~/.deepbuild`. Only processes a test started are stopped, by PID.
- **Permissions.** Only `shown.test.ts` opens the real app; without Accessibility, Screen Recording and an unlocked
  screen, #1462's probe stops it `BLOCKED`, never passed. Dark is asked with `DEEP_APP_APPEARANCE=dark`, as #1458's
  redraft does; no system setting changes.
- **Lane.** `lane.json`: alone, `binary`.
- Vitest writes `tests/acceptance/1651/node_modules/.vite/` under `--root`; delete it before committing.

## Pinned surfaces

Where the issue leaves a shape open, this suite pins the smallest addition to the base. The implementation provides:

1. **The actions.** `crates/deep-app/src/actions.json` holds `Bigger`, `Smaller` and `Actual Size`, keyed ⌘+ (`cmd-=`,
   `cmd-+` or `cmd-shift-=`), `cmd--` and `cmd-0`, and the replica's `menus` lists them in `View` with those keys. Every
   test reaches a step by these keys, `act {kind: "press", keys}`, as the table writes them: Actual Size, then Bigger
   _n_ times (100%, 115%, 130%, 150%).
2. **The snapshot** is #1458's: `runs` (each chrome string with its `size` in points) and `views`. A terminal's text and
   a canvas document's text are not runs. A scale shows only through what draws: a run's `size` and a node's `bounds`;
   no field reports the scale.
3. **Rows** are the tree's nodes whose id starts `session:`, `ask:` or `project:` (#1459, #1462), or whose role is `row`,
   `list_item`, `table_row` or `tree_item`. A row keeps its id at every step.
4. **Kept per user.** The scale lives under the home's `~/.deepbuild`: a second `deep-drive` process launched over the same
   home starts at the last value.
5. **The replica's first value** is 100%: GPUI's test platform reports no system text size.
6. **The canvas panel** is a session's page showing a document through `show` (#1498's surface), on `Header layout`
   (`01QAHEAD000000000000000001`), opened with `open session/<id>`. Its document pixels are each drawn item's
   `screenshot` with `target: "locator"`, `locator: {item}`.
7. **The real app** (AC6) is the plain `deep-app` on #1462's real hub and helpers. Its keys are posted to its PID; the
   list's row `session:<id>` keeps that id as its `AXIdentifier`, so a step, 100% too, is read from its frame's height
   before a picture is taken. "Needs you" is read from a node's title, description or value: macOS gets a label's words as
   its `AXValue`. A Bigger keyed `cmd-+` is posted as ⌘⇧=, the keys a person presses for ⌘+.
8. **The plants**, selected by `DEEP_HUB_PLANT` and read through `deep_app::plain::planted` in an `env-plants` build only:

   | Plant | Criterion | The wrong program |
   |---|---|---|
   | `row-height-outside-roles` | AC1 | the list's session rows take a bare height, their 100% height in points, so at 150% they keep it while their text grows |
   | `fixed-width-label` | AC2 | a session's page draws its header's state word in a `label` node with the id `planted-fixed-label`, its width fixed at its 100% width in points, so at 150% the word draws past it |
   | `canvas-zooms-with-scale` | AC4 (mutant) | the app scale also multiplies the canvas document's zoom on a session's page |
   | `scale-85-step` | AC5 | the steps keep the first list's 85%: ⌘− from 100% reaches 85%, where the small role draws at 9.35 pt |

Each plant's test holds the clean run to the same judge first (`expect.soft`), so a program that already fails can't
make its plant look caught, and a plant the build ignores fails as "wasn't caught".

## The fixtures

`fixtures/pages.events.jsonl` is #1458's record, copied: `Header layout` with its open choice ask
(`ask:01QAASK0000000000000000006`), `Checkout page`, and #327's batched authority asks. `fixtures/figure.doc.json` is
#1498's figure document, copied: a caption, a long note cut with an ellipsis, and a bound number.

## Criterion to tests

IDs are `criterionId` in `scripts/proof-change.mjs`.

| Criterion | ID | Test | Wrong programs it fails on |
|---|---|---|---|
| AC1 1.5× text and rows | `#1651.6a198652` | `sizes.test.ts`: each shipped page and the card at 1512×982, light, at 100% and then 150% in one replica: each string at 1.5× its 100% size (its role's), each row 1.5× its 100% height; the plant fails naming `deepbuild/sidebar` | the base (⌘+ unbound: strings stay 11, 13, 15 pt); `row-height-outside-roles` |
| AC2 no overlap | `#1651.d09b52b2` | `overlap.test.ts`: each shipped page and the card at 150%, 1512×982, light and dark: the page is at 150% (every string 16.5, 19.5 or 22.5 pt), no two siblings cross by more than 2 px each way, and no run ends more than 1 px past the smallest node holding its start; the plant fails naming `deepbuild/session` and `planted-fixed-label` | the base (not at 150%); `fixed-width-label` |
| AC3 the keys | `#1651.353c4a66` | `keys.test.ts`: the table and View hold the three actions and keys; from ⌘0, ⌘+ reads 1.15, 1.3, 1.5, then 1.5 with every size unchanged; ⌘0 reads 1; two ⌘+ read 1.3; a second replica over the same home reads 1.3 | the base (no actions; ⌘+ reads 1) |
| AC4 canvas pixels | `#1651.f859594c` | `canvas.test.ts`: the figure on `Header layout`'s page, each item's crop at 100% and at 150% byte-equal, with the chrome around it at 150% | the base (chrome not at 150%); `canvas-zooms-with-scale` |
| AC5 10 pt floor | `#1651.e55300d5` | `floor.test.ts`: each shipped page and the card, ⌘− until the scale stops shrinking: no string under 10 pt; the plant fails naming the small role | `scale-85-step` (the base passes the clean half, having one step, and fails "wasn't caught") |
| AC6 shown to you | `#1651.c937af9e` | `shown.test.ts`: from the real app at 1512×982, Needs you and `Header layout`'s page at 100% and 150%, light and dark, each once its page and step are on the tree, to `$DA1651_SCREENS` with `run.json`; then `TASTE.json` | no call recorded (`INCONCLUSIVE`); the base (⌘+ grows no row) |

The scale a page is at is read as the median ratio of its strings' sizes to the same strings at 100%, to 0.001.

## The taste call (AC6)

`$DA1651_SCREENS` (a temp folder without it) gets eight pictures, `<needs-you|session>-<100|150>-<light|dark>.png`, and
`run.json` (the app's SHA-256). `TASTE.json`'s `verdict` is `null` until a person calls it: no call, an anonymous one, or
one on other files reads `INCONCLUSIVE`; `looks_wrong` fails quoting its note; `looks_right` on exactly these files
passes. A call's `files` holds all nine with their SHA-256, `run.json` too, as the run prints them. A kept folder
holding exactly a recorded call's files, from the same app binary, stands without new pictures. No criterion reads a
picture to judge it; AC6's checks read the tree.

## Disputes and assumptions a redraft may revisit

1. **"Every shipped page"** is `launch.center`'s list and the question card, as #1458's suite reads it.
2. **A row's role.** The base names no row role on every page; Pinned 3 counts the list's rows by id and any node a page
   marks a row. A page with no row passes the row half.
3. **AC2's slack** is #1458's and `check.rs`'s: crossings of 2 px or less and runs 1 px or less past their holder are ink,
   not overlap. Cut text is allowed (#1453 rule 10); only text drawn past its parent fails.
4. **AC4's crops** are the document's items, not the canvas's whole box: the chrome may change the panel's size, but the
   document's own zoom and pixels may not. An item moved by a fraction of a pixel would read as changed.
5. **AC4 and its mutant.** The criterion names no wrong program; `canvas-zooms-with-scale` is this suite's mutant, so the
   byte-equal judge is shown to bite.
6. **AC5's smallest step** is found by pressing ⌘− until the sizes stop changing (at most six presses).
7. **The system's text size** (the scale's first value on the real app) is not tested: no criterion names it.
