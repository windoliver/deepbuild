# Blind redraft for #1454: ⌘K, installed panels, the first screen and the taste call, on the real window

A fresh run of the blind job for all seven criteria of #1454, written from the issue, the design and the base commit `58c845f6b`. The first draft stays as it is, and the implementing agent doesn't edit these files (AGENTS.md, Proof).

**Status: drafted without a run.** Nothing here has been built, launched or run yet: only `tsc`, the comment and wait ratchets and the twins lint. Every window test, its texts, sizes and timings are untried until the suite's slot on the Mac.

**Why this folder and not `tests/acceptance/1454/redraft-2047/`:** `twinsOf` in `scripts/proof-runs.mjs` reads `twins.json` from the first folder under `tests/acceptance/` only, so a nested folder can't carry twins of its own.

## What was read

- `AGENTS.md`; `docs/technical-design.md`: Dogfooding, Wrong programs, Built to be hard to get wrong, Replica, Panels and devices (trusted ring); `docs/extension-guide.md` and `docs/extension-guide/plugin/`.
- Issue #1454's body. No comment, PR, other branch or worktree.
- The base: `tests/acceptance/1454/helpers.ts` and `probe.swift` (as merged tooling), `tests/acceptance/1002/first-screen-redraft/` and `tests/acceptance/994/first-screen-redraft/` (the folders AC6 names), `tests/acceptance/{26,806}/` helpers, `tests/acceptance/67/fixtures/runbook/` (a package's shape), `scripts/proof-runs.mjs`, `scripts/lanes*.mjs`, the ratchets, and the product code the surfaces run through: `crates/deep-app/src/{installed,commands,open,notice,panel_rules,setup,notify,main}.rs`, `packages/hub/src/{panels,trusted-actions,install}.ts`, `packages/extension-host/src/host.ts`.
- Not read: `tests/acceptance/1454/{commands,panel,shown,answer,canvas}.test.ts`, its `README.md`, `BASE-FAILURE.txt`, `fixtures/` and `panel-redraft/`. `helpers.ts` there exports the first draft's fixture names; this suite uses none of them.

## Criterion → test → wrong program

| Criterion | ID | Test | Twin (before lane) | Also |
|---|---|---|---|---|
| AC1 "In the real app, answering a card on a live fixture session reaches that session, and the record shows the answer once" | `#1454.67866115` | `answer.test.ts` | `answer-dropped`: the card's answer is never sent to the hub | - |
| AC2 "⌘K opens in the real app and lists a page and a command" | `#1454.ecdbb26a` | `commands.test.ts`, first test | `k-wrong`: ⌘K keeps an installed view's pages and drops its commands | `judges.test.ts` |
| AC2 "Opening one fills the page" | `#1454.ecdbb26a` | `commands.test.ts`, second test | `k-wrong`: a page opens with no parameter | `judges.test.ts` |
| AC3 "A panel installed by `deep install` draws in the real app with no flag" | `#1454.a94aca43` | `panel.test.ts`, first test | `kit-inverted`: the app mounts only views whose kit didn't pass | `judges.test.ts` |
| AC3 "a panel that fails its kit doesn't load, naming the kit" | `#1454.a94aca43` | `panel.test.ts`, second test | `kit-inverted` | `judges.test.ts` |
| AC4 "A session's canvas drawn by `deep_show` appears in the real app's window" | `#1454.913e347e` | `canvas.test.ts` | `canvas-unfollowed`: the app's canvas panel never follows the hub's shows | - |
| AC5 "`render` holds no branch on fixture state" | `#1454.cbcbeda8` | `lint.test.ts`, first test | `render-reads-fixture`: ⌘K's `render` branches on a `decorations.is_none()` | - |
| AC5 "A planted `decorations.is_none()` fails the lint, naming the line" | `#1454.cbcbeda8` | `lint.test.ts`, second test | `lint-misses-decorations`: `scripts/render-lint.mjs` no longer reads `decorations` | - |
| AC6 "#1002's and #994's first-screen criteria pass on the real window through their blind redrafts" | `#1454.2c46f342` | `first-screen-1002.test.ts`, `first-screen-994.test.ts` | `first-screen-wrong`: the count reads a number while setup is needed, and a denied ask's row doesn't say not notified | `judges.test.ts` |
| AC7 "Shown to you ... one taste call, recorded; without it INCONCLUSIVE, never PASS" | `#1454.f1f3739d` | `shown.test.ts` | `k-wrong` (the state judges fail before any picture) | `judges.test.ts`, the taste call |

Each twin is `twins/<name>/lines.json`, edits of product source only (`crates/deep-app/src/{installed,setup,notify,answer,main,commands}.rs` and `scripts/render-lint.mjs`), matched on the base's lines. A change that rewrites those lines makes a twin stale, which the lane names.

## The surface

- **The app:** the real `deep-app` with no arguments, in a temp home under `/tmp` with a real hub and a live agent stand-in (`sessionWorld`, #26's), read from outside its process: the accessibility tree, `screencapture -l<window>` and Vision. A press is the one a screen reader sends; ⌘K and the typed query are key events posted to that process alone.
- **The packages** are written at run time by `helpers.ts` into a temp folder, with `packageDigest` of their files, and installed with `deep install <folder>`:
  - `blind/ledger`: a `read` action, and the view `ext.ledger.board` in the `sidebar` area with the page `Ledger` (`book`: `north`, `south`) and the command `Count ledger books`. Its panel draws `Ledger board ready`, or `Ledger book <book>` as a page.
  - `blind/faint`: the view `ext.faint.board`, whose panel draws `#9a9a9a` text on `#ffffff`, under the ink floor `panel@1` holds from revision 2 (`draws-faint-text`).
- **AC1** raises a taste ask from the live session's own `deep mcp`, presses its row and its option as a screen reader does, and reads the hub's record and what `deep_ask` or `deep_wait` gave the session. The record is read first, so a card that sends nothing fails at the judge and never waits on the session.
- **AC4** is #806's figure, shown by a live session with `deep_show`, judged in the window by its title, its caption and three bars of the color the hub's own snapshot holds.
- **AC5** is `scripts/render-lint.mjs`, the surface the base carries, on the checkout and on a temp copy of `crates/deep-app/src` with one line planted in a view's `render`. **`lint.test.ts` runs headless, anywhere:** no app, no window, no build, no permission; it imports nothing from the window helpers.
- **AC6** runs each folder's `first-screen.test.ts` as a child vitest from the repo root, only its tests whose names carry a `#<issue>.<id>` tag, and reads the JSON report. No other issue's ID is written here: the pattern is built from the issue number.
- **A clear screen:** `cover.swift` reads the lock, whether the window is on screen, and how much of it other apps' windows cover. Any of those is `BLOCKED`, checked after launch and again before each verdict. Without Accessibility or Screen Recording `probeBinary` stops `BLOCKED`.

### What the implementation must provide, which the issue leaves open

1. `deep install <folder>` of `blind/ledger` exits 0 and doesn't say "not loaded".
2. `deep install` of `blind/faint` names `panel@1`, names `ext.faint.board` and says it is not loaded.
3. ⌘K, with an installed view: a node named exactly `Ledger: north` and one named exactly `Count ledger books`; after `ledger` is typed, both read on the window's pixels.
4. A press on `Ledger: north` draws `Ledger book north` right of the list (past 18% of the window's width) and closes ⌘K.
5. The installed panel draws `Ledger board ready` on the page: at once, or after its page is opened from ⌘K by the view's name, `ext.ledger.board`, as the design gives a `sidebar` view.
6. The refused panel's words are on no node and no pixel, ⌘K lists no `ext.faint.board`, and one node's name, or the pixels, hold both `ext.faint.board` and `panel@1`.
7. `DEEP_APP_APPEARANCE=light` still forces light.

## The taste call

`shown.test.ts` writes `after-answer.png`, `commands.png`, `panel.png`, `canvas.png`, `answer.gif` and `run.json` (the app's SHA-256) to `$DA1454R_SCREENS`, a temp folder without it. Each picture is 3024 × 1964 px of the one window; another size is INCONCLUSIVE. Before each picture a judge confirms the state: the answer in the record once and at the session, ⌘K listing both entries, the panel drawn, the figure's bars in the window. `TASTE.json` holds no call, so the run ends INCONCLUSIVE, never PASS. A kept folder holding a recorded call's files from the same app stands. Attaching them to the PR and showing them is the implementing agent's.

## How to run

Node 24.22 first on `PATH`, workspaces built, cargo and `swiftc` on `PATH`, the screen unlocked, Accessibility and Screen Recording granted to the process that runs the tests.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/1454-redraft-2047/tsconfig.json
npx vitest run tests/acceptance/1454-redraft-2047/judges.test.ts tests/acceptance/1454-redraft-2047/lint.test.ts
caffeinate -di npx vitest run --no-file-parallelism tests/acceptance/1454-redraft-2047/commands.test.ts tests/acceptance/1454-redraft-2047/panel.test.ts tests/acceptance/1454-redraft-2047/answer.test.ts tests/acceptance/1454-redraft-2047/canvas.test.ts
caffeinate -di npx vitest run --no-file-parallelism tests/acceptance/1454-redraft-2047/first-screen-1002.test.ts
caffeinate -di npx vitest run --no-file-parallelism tests/acceptance/1454-redraft-2047/first-screen-994.test.ts
DA1454R_SCREENS=<dir> caffeinate -di npx vitest run --no-file-parallelism tests/acceptance/1454-redraft-2047/shown.test.ts
```

The first two lines start no app.

Worst case for each window test, by its own timeout: `answer`, `canvas`, each of `commands`' two and `panel`'s two, 15 minutes; each first-screen file and `shown`, 19 minutes. With the binaries built, a launch waits at most 3 minutes for its window and each judge at most 1. The builds are `../1454/helpers.ts`'s and the first-screen redrafts' own (`cargo build` of `deep-app`, `deep-replica`, `deep-show`, `deep-hook`, and `plant-posts-unchecked` in #994's file); this suite adds no cargo call. `swiftc` compiles `cover.swift` and the probes into `$TMPDIR`.

## What the implementer must wire

- `lane.json` here makes the folder run alone (`shared: the screen`). If the alone lint wants the reason in `scripts/lanes.mjs` too, add `tests/acceptance/1454-redraft-2047/` under `shared: the screen`.
- In `scripts/lanes-lists.mjs`: name the first draft's `tests/acceptance/1454/{commands,panel,shown}.test.ts` as `redrafted` to this folder and `byHand`, if the owner retires them.
- `shown.test.ts` can't pass until a person records the call, so the owner decides whether it is `byHand`.
- Each first-screen file may need more than the lanes' 20 minutes on a cold build; both stop their child at 18 minutes and read `BLOCKED`.

## Disputes and assumptions a redraft may revisit

1. **Where "naming the kit" shows.** Both `deep install` and the window must name `panel@1`. The issue says only "naming the kit".
2. **"Draws with no flag"** is read as: the app started with no arguments shows the panel, at once or once its page is opened from ⌘K. A `sidebar` view has no other place in the design.
3. **The reference window only** for AC2 and AC3: `../1454/helpers.ts` sizes the window at launch. The opening size, 960 × 640, is judged only in AC6's suites.
4. **AC6 runs tagged tests only.** #994's untagged Scope tests are not criteria, and are left out to fit the time cap. #994's planted test is tagged, so its plant build runs.
5. **One twin a criterion.** `kit-inverted` fails both AC3 tests, but "naming the kit" alone is shown wrong only on written readings in `judges.test.ts`.
6. **The faint panel** assumes strings are colors a panel may pass to `.bg` and `.text_color`, as `panel_rules.rs`'s own test builds them.
7. **The OS confirmation** for the card's press in `shown.test.ts` is the hub's test stand-in that #26's hub always starts with; the plain app is shown, never a `test-confirm` build.
8. **AC1's wrong program** drops the answer; "once" against a doubled answer is held by `answerFailures`' count, with no twin of its own, since a second signed send is the hub's to refuse.
9. **AC5's lint is the base's script**, `scripts/render-lint.mjs`, which the issue doesn't name; the test pins its `FAIL render: <path>:<line>:` line and exit codes.
10. **Cover.** Windows of other apps in layers 0 to 8 above the app's count as cover; over 1% of its area is `BLOCKED`.

## Files

`answer.test.ts`, `commands.test.ts`, `panel.test.ts`, `canvas.test.ts`, `lint.test.ts`, `first-screen-1002.test.ts`, `first-screen-994.test.ts`, `shown.test.ts` (tagged); `judges.test.ts` (no tag, no app); `helpers.ts`; `cover.swift`; `TASTE.json`; `twins.json`, `twins/`; `lane.json`; `tsconfig.json`.
