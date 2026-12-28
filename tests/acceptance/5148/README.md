# Acceptance tests for #5148: a taste card at the 960x640 window

Written first and blind, at base commit `f982cff48a` (main), from issue #5148 (no comments: its problem and three
acceptance criteria), its epic #1453 ("The rules" and "What is never cut"), the design as `node
scripts/design-section.mjs --issue 5148` prints it (An ask, and your answer getting back) and the base's code, before
any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## What was read

- Issue #5148; #1453's rules 14 (one lane, `min(720, page − 48)`) and the never-cut list (the card's one piece of
  evidence and its arming).
- At the base, for its surfaces only: `crates/deep-app/src/card/ask_page.rs`, `card/pictures_drawn.rs`, `card.rs`
  (`evidence`, `id_of`), `rows.rs` (`in_lane`), `words.rs` (the box), `plain.rs` (`planted`), `pictures.rs`,
  `crates/deep-replica/src/main.rs`, `scripts/quiet-check.mjs` (the busy fixture's picture) and
  `crates/deep-replica/fixtures/quiet-busy.events.jsonl`; the suites `3234`, `1808`, `1461`, `1101`, `1464` and `16`
  for the helpers imported.

## How to run

With cargo first on `PATH` (`/opt/homebrew/opt/rustup/bin`), on macOS:

```sh
npm ci --ignore-scripts && npm run build --workspaces
node scripts/throttle.mjs test --wait 10 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5148 --no-file-parallelism --testTimeout=1800000
node node_modules/typescript/bin/tsc -p tests/acceptance/5148/tsconfig.json
```

- **Builds.** `deep-drive` comes from #1101's `driveBin` (as #3234's suite has it): `--features deep-app/test-confirm`,
  and with `env-plants` for the plant, each built in a grant of `scripts/throttle.mjs build` into this checkout's
  `target/` and copied out to `$TMPDIR/da1101-bin-<uid>-<checkout>/`, reused while newer than every Rust source.
  `deep-hook` is built when missing (#1461's `needBuilds`). A cold build is long: build `deep-hook` and both
  `deep-drive`s first under `scripts/lease`.
- **Folders and processes.** Every HOME is a temp folder (#16's `makeHome`); the replica runs in the world's HOME and
  reads the picture from that HOME's evidence store. Only what a test started is stopped, by PID.
- **Lane.** `lane.json`: alone (binary), `fit.test.ts` slow, nothing timed: every wait is on the replica's clock.
- Vitest writes `tests/acceptance/5148/node_modules/.vite/` under `--root`; delete it before committing.

## Surfaces (the implementation must provide these)

1. **The window.** `deep-drive`'s `launch` with `from: "record_copy"` and `size: [960, 640]`, in points
   (`crates/deep-replica/src/main.rs`: the app's opening size, #1454). The snapshot's `window.size` must read
   `[960, 640]`, else the run is BLOCKED, never a pass.
2. **The fixture.** One session (project `shop`) with one taste ask, "Which header for the checkout page?" (the busy
   fixture's question), raised as #3234's `makeWorld` raises one: `deep_ask.taste`, options `looks-right`
   (recommended and default) and `send-back`, pinned to a manifest in the hub's evidence store listing **one 320 × 200
   px PNG**, the size `scripts/quiet-check.mjs` gives the busy fixture's ask `ask/01MCBW7ZYMG3TCX2E2GEC5NJ2G`, where
   #1464 found the bug. The page is opened with `open` of `ask/<ULID>`.
3. **Drawn whole** is #3234's reading (its `drawnIn` and `Trace`): the node `picture:<sha256>`'s bounds inside the
   window and every enclosing node with a size; the run reads it shown once samples draw it whole at half its pixel
   size or more across the arming interval (`ARM_AFTER_MS`, 500 ms) unbroken. **Armed** is the node
   `card-option:looks-right` with value `armed`. The run samples `see` every 100 ms of the replica's clock for up to
   3 s after the page draws the picture's node.
4. **The lane** is every node whose id is `lane` (`rows.rs`'s `in_lane`). **The card's options** are the nodes
   `card-option:looks-right` and `card-option:send-back`. **The box** is every node whose id is `box` (`words.rs`).
   Each must be on the page at the run's last sample; at every sample, each node's own bounds must end at or before the
   window's right edge (`window.size[0] × scale`, device pixels), 1 px of slack.
5. **Plant.** `ask-page-fixed-lane`, read through `deep_app::plain::planted` with `DEEP_HUB_PLANT=ask-page-fixed-lane`
   in a `deep-drive` built with `env-plants`: the ask's page keeps the base's layout, the lane in a fixed-width column
   `lane + 2 × space(4)` (768 pt) beside the evidence, which takes what's left, whatever the window's width
   (`card/ask_page.rs` at the base). At the base the page already behaves like this plant, so the plain run there
   fails AC1 and AC2.

## Tests

| Criterion | Test | Fails on |
|---|---|---|
| AC1 `#5148.7a4fb237` | `fit.test.ts` AC1: the clean run at 960x640 draws the picture whole at half its size or more for the arming interval, and the accepting option reads armed | the base, and `ask-page-fixed-lane` |
| AC2 `#5148.de4526fe` | `fit.test.ts` AC2: the same run's lane, both options and the box end inside the window's right edge | the base (observed: the lane, both options and the box end at 1004 pt of 960) |
| AC3 `#5148.2d7bfc46` | `fit.test.ts` AC3: a run with `ask-page-fixed-lane` fails AC1's judge, naming the picture's hash | a build that doesn't plant it (the page then draws the picture and arms) |

AC1 and AC2 share one clean replica run; AC3 is one planted run.

## Readings, where the issue leaves a choice (a redraft may revisit them)

1. **"Draws that picture whole"** is read with #3234's rule for shown (half its pixel size or more, for the arming
   interval), since the card arms only on that. The picture, 160 × 100 pt at 2×, draws at its own size in any column
   at least 184 pt wide, so the reading doesn't decide where the page puts the evidence: beside the lane, above the
   card, or anywhere else rule 14 allows.
2. **Rule 14 against the base's layout.** The base puts the evidence beside a lane of fixed width; rule 14 gives the
   lane `min(720, page − 48)`, which at a 700-pt page leaves nothing beside it. The tests judge only what the criteria
   name, the picture drawn and armed and nothing past the right edge, not where the evidence goes.
3. **#3234's `drawnIn` skips enclosing nodes with no size.** At the base the evidence column is 0 pt wide (the issue),
   and the base run (BASE-FAILURE.txt) shows `drawnIn` reading the picture as drawn whole at half its size or more
   inside that column: the tree's half-size judge doesn't fire at the base, and AC1 fails there on the card's own
   arming alone ("1 of 1 not shown yet"). A page that draws the picture into a column of no size and arms its card
   anyway would pass AC1; that is #3234's arming rule to catch, not this suite's.
4. **"Arms after the arming interval"** is read as the accepting option armed within 3 s of the replica's clock after
   the page draws the picture's node. Whether a card arms too early is #3234's AC1, not judged here.
5. **"No part of the lane"** is read as the lane node's own bounds, and the options' and the box's own bounds; a
   descendant laid out past its lane isn't judged. Only the right edge is judged, as the criterion names.
6. **The plant fails "the first criterion"**: AC3 passes when AC1's judge, run on the planted build, names the
   picture's hash, whether as not drawn whole at half its size or as the card never arming.

## Files

- `helpers.ts`: IDs, the plant, the window, the fixture, the replica at a size, the run and its two judges.
- `fit.test.ts` (AC1, AC2, AC3), `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
