# AC10 of #25, second blind redraft: the stop-hook continuation cap

Criterion AC10 `#25.3d50cff2`, the issue's criterion that begins "With the cap at 8". Written blind from issue #25,
the design sections it links and base commit `d56098cc92`.

## How to run

With the workspaces built (`npm run build --workspaces`; the test reads `packages/cli/dist/main.js` and
`packages/hub/dist/wire.js`, and stops `BLOCKED` without them):

```sh
npx vitest run --root tests/acceptance/25-redraft-cap2 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/25-redraft-cap2/tsconfig.json
```

The file starts one hub (`deep hub run`, `HOME` a fresh `/tmp/dc25c2-*`, `DEEP_HUB_TEST_SEND_BACK=1`,
`DEEP_HUB_TEST_CONFIRM` stubbing the OS confirmation), one agent stand-in process per session
(`fixtures/agent.mjs`, copied from `tests/acceptance/1689-delivery/fixtures/agent.mjs`), and `deep inbox answer`
for each answer. It stops only the processes it started, by PID, and removes its temporary home. A run takes about
three minutes: each session's four `deep_ask` calls wait 40 s together before they say still waiting.

## Surfaces

- Claude Code's hooks, sent to the hub's socket as deep-hook sends them (one hook line per connection; the reply's
  `stdout` is what Claude Code reads). A Stop continues when that `stdout` is `{"decision":"block","reason":…}`.
  After each block the test writes Claude Code's `Stop hook feedback:\n<reason>` user entry into the transcript.
- `deep_ask` through the session's own `deep mcp` connection (bound by the hook's parent process), each a choice with
  `recommended: null`, so the ask stays open and the agent's stop is held for it. An ask with a recommended option
  is answered at once by design and holds no stop.
- `deep inbox answer ask:<id> <option>`: you answer while the stop is held.
- `test.send_back` on a `cli` connection: a send-back planted for the session's next stop.
- `events.read`: the session's `session.reading` events, the row's readings.

## What each test does

A turn: SessionStart, a typed prompt, four `deep_ask` calls (PreToolUse, call, PostToolUse), then nine Stops in a
row, each one continuation: answer, send-back, answer, send-back, answer, send-back, answer, send-back, send-back.
An answer's Stop is held: the test fires it, checks it is still open 1.5 s later, then answers.

1. No tool call between the nine Stops. Stops 1 to 8 each come back as `decision: block` carrying their
   continuation (the answer's `ask:<id>` and option label, or the send-back's text). The ninth Stop gets no block;
   the next typed prompt's reply carries the ninth send-back; a `session.reading` of the session recorded after the
   eighth Stop names 8 and the next prompt.
2. A Bash tool call (PreToolUse, PostToolUse) after the fourth continuation. All nine Stops come back as
   `decision: block` carrying their continuation, and the next prompt doesn't carry the ninth again.

A Stop of an answer that ends before the answer is given was never held, and fails test 1 or 2 at its assertion.

## Timing gate

One gate, on a held Stop that ends with no block after its answer was given: the test reads `INCONCLUSIVE` only
when `deep inbox answer` exited 60 s or more after that Stop was fired (the hub's 60 s stop hold) and the hub
recorded, for that session, a reading that the hold ended with nothing answered. The test runs to a verdict when
each `deep inbox answer` exits within 60 s of its Stop. Every other unblocked Stop fails at its assertion.

## Wrong programs

`twins.json` maps `#25.3d50cff2` to two line twins under `twins/<name>/lines.json`:

| Twin | What it plants | Where it fails |
|---|---|---|
| `counter-never-resets` | the per-turn count isn't reset at a tool call (`answer-delivery.ts`) or at a typed prompt (`core.ts`) | test 2, stop 9 of 9: "must go back through the Stop hook", naming the turn and session |
| `no-counter` | no continuation is counted (`stop-reply.ts`), so the cap never applies | test 1, the ninth Stop: "its ninth stop in a row with no tool call between was blocked, past Claude Code's cap of 8", naming the turn and session |

## Readings of the issue

- "Held-stop answers" are answers given while their Stop is held for an open ask; "planted send-backs" are
  `test.send_back` reasons. The ninth continuation is a send-back.
- "Naming the turn" is the turn's prompt ID and its session ID in the failure message.
- "The session's row saying why" is a `session.reading` event of that session, recorded after the eighth Stop,
  whose text names 8 and the next prompt.
- The two runs are two sessions on one hub, each one turn.
