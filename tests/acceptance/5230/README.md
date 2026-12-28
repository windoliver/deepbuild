# Acceptance tests for #5230, written blind

Written at base `d34176c8ec` from the issue (#5230), `AGENTS.md` and `docs/technical-design.md` (asks and "I did it",
Channel, The trusted path is a device you paired, Reads and writes a slow link can afford, Dogfooding, Repo guards),
with #65's suites as surfaces and helpers: `../65/helpers.ts` and its fixtures, `../65/redraft-1579/helpers.ts`,
`../65/redraft-1579/fixtures/phone.ts`, and the cases the issue names, `../65/redraft-1579/proof.test.ts` (the Proof)
and `../65/redraft-1579/answers.test.ts` (AC10). Hub sources were read only for wire names: `stream.subscribe` and its
`{id, event}` frames, and the refusal's "on the <channel> channel" wording.

## The worlds

#65's worlds, imported as they are: a real hub (`deep hub run`) under a `/tmp/dh16-*` home, the channel plug-ins
installed with `deep install`, providers as stand-ins on 127.0.0.1, the phone paired and signing in the design's
current format, the app's device paired and signing the same way, a spec repo whose one check `task-done` passes once
`done.txt` exists, and an agent paseo runs with its bound `deep mcp`. Every process is stopped by PID; `~/.deepbuild`
is never touched. No network beyond 127.0.0.1, no model, no real phone.

`helpers.ts` adds one thing: an app connection held open (`Wire`), so the test can subscribe to the hub's stream and
send the app's signed answer (`signedAppAnswer`, signed as `../65/redraft-1579/helpers.ts` signs) the moment a frame
arrives, without opening a connection first.

## Criteria and tests

- `#5230.e50c22f7` The Proof case passes on main: the phone's "I did it" starts the task's check again, and the task
  closes on its result. `task.test.ts`:
  - "a task done and answered "I did it" on the paired phone has its check started again, passes, and closes on the
    phone, chat, email and in Needs you": the Proof's task case (deep_ask kind unblock, proved by `task-done`);
    after done.txt is written and the phone answers `done`, a `run.started` for `task-done` must follow in the
    record, its `run.finished` must be `passed`, the task must close on chat, email and in Needs you, the phone must
    no longer offer it, and the agent's `deep_ask` must get `done`.
  - ""I did it" on the phone with the step not done starts the check again, which fails, and the task stays open in
    Needs you": the design's "a check that still fails sends the ask back"; the run must start again and not pass, and
    the task must not be closed once its run has finished, so a hub that closes on the word fails.
- `#5230.b4dc39b7` A second answer that arrives while the first is being recorded is refused naming the first answer's
  channel. `answer-race.test.ts`, "the app's C, sent the moment the record shows the phone's B answered, is refused
  naming B and the paseo channel, and only B is recorded": a choice ask on the phone; the app's signature is first
  shown to count on another open ask; an app connection subscribes to the stream, and when the `ask.answered` frame
  for the phone's B arrives, the app's signed C is written at once on an already open app connection, with no timer.
  The record must hold one answer, B; C's reply must be a refusal naming B and `paseo`.

## How to run

Node 24 first on `PATH`, macOS, the Rust toolchain, as #65's redraft says:

```sh
npm ci && npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook
NO_COLOR=1 scripts/lease node node_modules/vitest/vitest.mjs run tests/acceptance/5230 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5230/tsconfig.json
```

Each test sets its own 7-minute bound; the three run well inside the folder's 20-minute cap.

## Limits

The race case sends C when the stream shows `ask.answered`; whether C reaches the hub before `channel.answered` is
appended depends on how far apart the hub writes the two. A hub that writes them together leaves no window, and the
case then checks the ordinary refusal. The test never waits on time to widen the window.
