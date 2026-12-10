# #1578.1873d0ea, blind redraft: a card on a record of 200,000 events

Written blind at base `4989395ea` from issue #1578 (title and body), the two design sections it links (Socket roles and
contract versions, States people see), `AGENTS.md` and the suites `16`, `34`, `1454`, `1606` and `823`, whose helpers it
reuses. It never saw an implementation.

Criterion: "With a record of 200,000 events, presenting a card and pressing an option each paint within 100 ms at the
95th percentile on the reference Mac, and neither reads from position 0. The merge base reads the record from 0 on each
and fails, naming the step".

## Run

```sh
npm ci && npm run build --workspaces
CARGO_INCREMENTAL=0 cargo build --locked -p deep-app --bin deep-app --features test-confirm --features test-secrets
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1578-redraft-card-2/card.test.ts --testTimeout=3600000 --no-file-parallelism
```

Needs macOS with Accessibility for the process running it (#1454's probe and `step.swift` press and read the window
from outside the app). Alone in its lane (`lane.json`): it times the window.

## What the test reads, and how

- **The record.** `<home>/.deepbuild/ledger.db` is seeded with the hub stopped, through `packages/record`: one
  `session.start` and 199,999 `tool.before` events of one session, then 5 open `deep_ask.choice` asks raised through
  the asks core, as #1606's suite seeds asks. Then `deep hub run` starts on it in a temp home, with #34's OS prompt
  stand-in saying yes, `DEEP_HUB_TEST_SECRETS`, and `DEEP_HUB_TEST_READS` (#823's read log: every read of the record,
  its time, method and arguments).
- **The app.** The real `deep-app`, built with `test-confirm` and `test-secrets` (#1454's and #1606's stand-ins), with
  the OS stand-in saying `confirmed`. Nothing touches the real `~/.deepbuild`, Keychain or any running hub or app;
  processes are stopped by PID.
- **Presenting a card.** For each ask: once its Needs you row is in the window, `step.swift` presses the row (the press
  a screen reader sends) and reads the window's accessibility tree until the card's first option shows as an
  `AXButton`, then for 1 s more. The step's paint time is the larger of the time until the option showed and the
  longest single accessibility call to the window in that span, the press included: the window answers those on the
  thread that draws it, so a call held there is a frame not painted.
- **Pressing an option.** The probe presses the option and reads the window for 1 s; its paint time is the longest
  single call in that span, the press included. A press the card takes before it arms (500 ms after the frame that
  showed it) sends nothing, so the option is pressed again, up to 10 times, until an `ask.answered` for that ask
  reaches the hub (read with `events.read` after the seeded head); the press that answered is the reading, and every
  press is checked for reads from position 0.
- **No read from position 0.** Any read of the record from position 0 in the hub's read log (a `read` with `after` 0,
  or the `raw` SQL `events.read` runs, `FROM events WHERE log_pos > ?`, with 0 bound first), timed between the
  step's press and the end of its watch, fails the step, naming it and the ask.
- **The budget.** The 95th percentile (nearest rank) of the 5 readings per step, which is their largest, at most
  100 ms. Five because at the base the window's Needs you list showed no sixth ask after five were answered (a
  20-card run stopped there).

- **Where the time goes.** Each stage prints a timestamped line: seeding (every 50,000 events), hub up, app launched,
  each row shown, each step with its probe reading. Seeding is in batched transactions.

## Readings and doubts

- "Paint" is read from outside as the window answering its accessibility calls; a frame the app draws late while its
  thread is free isn't seen.
- A read from position 0 by anyone in the step's span counts, not only the app's: the read log names no caller.
- "On the reference Mac" is not checked; on another machine the times are a reading, not a budget.
