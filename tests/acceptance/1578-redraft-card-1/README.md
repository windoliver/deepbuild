# Blind redraft for #1578, criterion `#1578.1873d0ea`

Written blind at base `4989395ea` from issue #1578's title and body, the two design sections it links (Socket roles and
contract versions; States people see) and the base's code and suites. No implementation of #1578 was read.

> With a record of 200,000 events, presenting a card and pressing an option each paint within 100 ms at the 95th
> percentile on the reference Mac, and neither reads from position 0. The merge base reads the record from 0 on each
> and fails, naming the step

## Run

```sh
npm ci && npm run build --workspaces
node node_modules/vitest/vitest.mjs run tests/acceptance/1578-redraft-card-1 --testTimeout=2400000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1578-redraft-card-1/tsconfig.json
```

Needs macOS in a logged-in, unlocked session, and Accessibility and Screen Recording for the process running it (#1454's
probe reads and presses the window from outside). Builds `deep-app` with `test-confirm` and `test-secrets` (copied to
`$TMPDIR/da1578c-bin-<uid>/`) and compiles `window-thread.swift` there. `CARGO_TARGET_DIR` is honoured.

## What `card.test.ts` reads, and how

- **The record.** Before the hub starts, `ledger.db` in a temp `HOME` is filled through `@deepbuild/record` and the asks
  core: one session's `session.start` and its `user.ask` events, 200,000 events in all. Each card's ask is then
  raised by #26's agent stand-in through its own `deep mcp` (`deep_ask`, #1454's `raise`), since asks seeded with no
  live session stay held and never reach the list.
  The hub then runs as `deep hub run` with #34's OS-prompt stand-in saying yes, #1606's secret-store stand-in, and
  `DEEP_HUB_TEST_READS`, which logs every read the hub's record serves, with its time and arguments.
- **The app.** The real `deep-app` with the OS prompt's stand-in saying yes and its key store's stand-in, launched and
  placed by #1454's `App`. Before each card the test waits until the list shows its question and no read from
  position 0 has come for 5 s, so the app's start is over.
- **The steps.** For each ask: presenting its card is an accessibility press on its Needs you row, done when an
  `AXButton` holding the first option's label is in the window; pressing an option is an accessibility press on that
  button, done when the hub's `events.read` (from the seeded head, never from 0) holds an `ask.answered` for the ask.
  Each step's reading runs from the press to 1 s after it is done.
- **Painting.** `window-thread.swift` asks the app for its windows over Accessibility in a loop through each step; the
  app answers on the thread that drives the window, the one that paints. For each 60 Hz frame in the step, the frame's
  wait is how long from its moment the window's thread took to answer next. The step's 95th percentile must be within
  100 ms.
- **Position 0.** A read the hub's record served during the step with `after` 0 is a read from position 0.
- **Failures** name the step: `presenting the card "<question>"` or `pressing "<option>" on "<question>"`.

## Doubts

- Paint is read as the window's thread answering, not as frames counted on screen: a thread busy folding can't paint,
  but a thread that answers might still draw late.
- The reads log can't tell the app's reads from the hub's own; a read from 0 the hub made for itself during a step would
  count against the app.
- At the base the app reads the history from 0 once per hub start and keeps it, so no step read from 0 there: the
  base fails on painting only (`BASE-FAILURE.txt`), not on the criterion's "reads the record from 0 on each".
- The reference-Mac gate isn't applied: the readings are untimed ones on a shared machine.
