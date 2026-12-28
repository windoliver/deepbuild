# Acceptance tests for #5443: five Needs you questions share one visible "Which st…" label

Written first and blind, at base commit `5a2aa8ea13` (main, Merge pull request #5505), from issue #5443 (Scope, three
acceptance criteria, Proof) and the design sections it links, before any implementation and without reading any branch or
session working on it. The implementer does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

- Issue #5443. `node scripts/design-section.mjs --issue 5443`: Needs-you view; An ask, and your answer getting back.
- At the base: `crates/deep-app/src/rows.rs` (the row's slots, its title fitted beside the word and time, #3282's kept ask
  time, the plants `title-under-word`, `title-shows-8`, `row-24`), `crates/deep-app/src/chrome.rs` (`list_width`),
  `crates/deep-canvas-marks/looks/clean.json` (`list_min` 208, `page_min` 640, `sidebar` 260); the suites `5213` (README,
  helpers: the five fixture asks), `1808` (README with its AC6 at line 125, helpers, `window.test.ts`), `1461` (README's AC10,
  `redraft/rows.test.ts`, helpers), `1462` (README: F6, the arrows, Return, Escape) and `124-redraft-4688`'s note that
  `deep-drive` renders on macOS only.

## How to run

macOS only, as #1808's: with Node 24.22 and cargo first on `PATH`, the workspaces built:

```sh
npm ci --ignore-scripts && npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5443 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/5443/tsconfig.json
```

- **Builds.** `tests/acceptance/1808/helpers.ts`'s `driveBins`: `deep-drive` with `deep-app/test-confirm`, plain and with
  `env-plants`, copied out of the target per checkout. It is asked for before any world is made, so on Linux every test
  stops `BLOCKED: the replica draws on macOS only` before a build or a hub (`BASE-FAILURE.txt`).
- **Folders and processes.** #1808's `makeWorld`: temp HOMEs, a real hub per world, stopped by PID; no network, no model.
- **Lanes.** `lane.json`: alone, all three files slow. Vitest writes `tests/acceptance/5443/node_modules/.vite/` under
  `--root`; delete it before committing.
- No file needs the real window: the replica draws the real app's tree (design: Replica) with its strings and accessible
  names, which is what every criterion reads. The issue's before and after real-window captures are the PR's evidence, not
  a test here.

## The world and the surface

One world (#1808's `makeWorld`): the five asks of `tests/acceptance/5213/helpers.ts`'s `asksOpen(5)`, each in its own
session in `shop` titled for its topic (Release notes, Search index, Order history, Price list, Stock counts), each a
choice ask "Which store keeps the <topic>?" due in two days. The hub's doctor may add its own rows beside them; only the five
are judged.

Read through `deep-drive`'s `see`: each row `ask:<ULID>` with its slots `<row>:mark`, `:title`, `:word`, `:time`, the
strings drawn (`runs`, with `cut`), `focus`, the record's `rows` (each row's `title`) and `address`.

## Criterion to tests

IDs are `criterionId` in `scripts/proof-change.mjs`.

| Criterion | ID | Test | Wrong program it fails on |
|---|---|---|---|
| AC1 five topics distinguishable at the reference window | `#5443.559cba1c` | `topics.test.ts`: at 1512×982, no input, each row's title slot draws text that leads to its own question alone, no two rows draw the same text, none clipped, each row's name holds its full question | the base (all five draw "Which st…"); `title-shows-8`, naming every row |
| AC2 narrow width legible, name, key equals click | `#5443.4587340e` | `narrow.test.ts`: at 848×982 the list is 208 (its narrowest): topic, kind and due time each drawn, none over another, inside the row and list, the kind drawn clear, the topic still leading to its own question, the name holding it; then for each row, Escape, the arrows until the keyboard is on it, Return, and a click on it, both open `ask/<ULID>` whose page says the full question | the base (the topics are alike); `title-under-word`, naming the row whose topic draws over its kind or time |
| AC3 #1808 row contract and #1461 AC10 kept | `#5443.763dc341` | `contract.test.ts`: at 1512×982 and at 848×982, each of the five rows 32 tall, mark 16 wide 16 from the list's edge, title 8 after it, then word, then a time at least 32 wide ending 16 from the right edge, all inside the row; the title one line inside its slot, never under its word or time by more than a glyph, the word drawn clear, the title slot's text (its accessible name) whole or its start cut at an ellipsis, never clipped; the time drawn (#3282); the row's name holding that text and the full question | `row-24`, naming every row |

Every plant already exists at the base (`crates/deep-app/src/rows.rs`, read through `plain::planted` in the `env-plants`
build); none is new. The implementer must keep each behaving as named, on ask rows too: `title-shows-8` draws every row's
title as its first 8 characters and an ellipsis; `title-under-word` draws it whole over the slots to its right; `row-24`
makes every row 24 tall.

## Readings where the issue leaves a choice (a redraft may revisit them)

1. **"Visible topic"** is the text drawn over the row's title slot, its runs joined left to right. It "leads to" a question
   when every piece of it between ellipses is in that question, case and spacing aside; it must lead to its own question and
   no other of the five. A topic drawn from the session's title ("Release notes") passes, since the question holds it.
2. **"Before choosing a row"** is the window as it opens, with no input; it opens on the first open ask's page.
3. **"Narrow supported width"** is the list at its narrowest, `list_min` 208, at the narrowest window that still shows the
   list beside the page (208 + `page_min` 640 = 848), 982 tall.
4. **"Keyboard selection opens the same card as a click"** is Escape to the list, Down (then Up) until `focus` is the row,
   Return; then a click on the row; both addresses `ask/<ULID>`, each page saying the full question.
5. **"#1808 row contract"** is #1808's AC6 as its README reads it (reading 9) applied to these five rows, with "its title"
   the text the row gives its title slot, the `<row>:title` node's accessible name (at the base, the full title), and the
   row's own name holding that text and the full question. Settled before the first commit on the implementer's dispute:
   reading "its title" as the record row's `title`, which for an ask is its question (`packages/hub/src/rows.ts`), leaves
   no one-line 32-tall row that keeps AC6 and AC1 together, since all five questions share their first 22 characters; and #1461's AC10 from its `redraft/rows.test.ts` numbers. The owner's standing decision holds:
   an ask row's time beats #1808's 12-character floor, so no floor is checked and the time must be drawn.

## Files

`helpers.ts`, `topics.test.ts` (AC1), `narrow.test.ts` (AC2), `contract.test.ts` (AC3), `lane.json`, `tsconfig.json`,
`BASE-FAILURE.txt`.
