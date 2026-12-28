# Acceptance tests for #1689: the hub never branches on an agent's name (answer delivery routes family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): "Adapters declare what they can do, and delivery and gates
choose a route from those flags as each session has shown them, never from an agent's name") and base commit
`78ec768d5`, by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Node's test runner and built-ins only; the
`.mjs` files hold no comments but each timer's `// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, answer delivery routes, so its pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/`) | the allowlist must lose the three branches this family moves; that is the lint's own suite |
| AC2 | `#1689.a9974a50` | `ac2-reply-unseen.test.mjs`, `ac2-aborted-call.test.mjs`, `ac2-continuation-cap.test.mjs` (one test each) | each fails at its fake's assertion; its controls pass |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches with reasons is later work |

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`, and binds a deep tools connection to its session only
through deep-hook's OS peer check):

```
node --test --test-concurrency=1 'tests/acceptance/1689-delivery/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port, starts agent
stand-in processes, and drives `deep inbox answer` through the OS-confirmation stub. All three files are slow.

## What was read

`AGENTS.md`; the issue's body; the design's Five ways in (adapters, `adapter.caps`); `tests/agent-name-branches.test.mjs`
and its list; `packages/hub/src/answer-delivery.ts` (`cap()`, `deliver()`, `unwoken()`, `shown()`, `answered()`,
`waitAnswer()`, `placeOrRefuse()`, `stopWaiting()`), `stop-judging.ts` (`stopHold`, the continuation count),
`stop-reply.ts`, `core.ts` (`promptReply`, `startReply`, `askingNow`), `server.ts` (`holdFor`, `prompted`, the hello
binding, `versionHeard`, the method roles), `session-state.ts` (`mcpHello`), `mcp-operations.ts` (`bind`, `askFor`,
`waitFor`), `hub-shared.ts` (`placesItself`, `manyThreads`, `noWake`), `hookmap.ts` (versions, stamps),
`hook-replies.ts`, `answers.ts` (`said`, `waitingFor`), `process-versions.ts`, `socket-adapters.ts`, `adapter-facts.ts`;
`packages/adapters/src/{types,shipped,unchecked}.ts`; `adapters/{claude-code,codex,pi,paseo}.facts.json`;
`packages/contracts/schemas/adapter.caps@2.json` and `adapter.facts@{2,9,13,14}.json` (`continuation.cap`);
`packages/pi/src/index.ts` (its hook lines, deep tools connection, `session.wait` and `session.stop_waiting`);
`packages/hub/tools.json`; suites `1689/` (the house shape and the fake-adapter mechanism), `3923/` and `906/`
(Codex and Claude Code delivery, `deep_ask` arguments), `25/fallbacks/` (`test.send_back`, the cap), `1531/` (a deep
tools hello).

## What the base does

At `78ec768d5`, `answer-delivery.ts` branches on an agent's name at three delivery sites:

1. **`deliver()`**: `sessions.get(hook.session)?.agent === 'codex'` sends an answer in a hook's reply without reading
   the transcript, in flight until the hub writes it to deep-hook. Every other session's transcript is read first:
   an answer a turn already shows (a `user` entry with string content, a queued wake, a hook's context naming
   `answer to ask:<id>`) is recorded delivered and not sent again.
2. **`stopWaiting()`**: `?.agent === 'pi'` places the session's waiting answers through its own waiter when its running
   `deep_ask` is stopped (`session.stop_waiting`): one answered as the call was aborted, whose reply went unread.
   Any other session's answer stays on its row until something else offers it.
3. **`cap()`**: `registry().get('claude')` facts' `continuation.cap` is every session's cap on stop-hook continuations
   in one turn, read by `stop-judging.ts` `stopHold` (`r.continued >= cap()`): past it, a send-back goes by the next
   prompt.

The fake-adapter mechanism is in at the base: `DEEP_HUB_TEST_FACTS` names a folder whose `<agent>.facts.json` of an
agent no shipped adapter and no `ADAPTERS` key names registers `factsAdapter(facts, parts)` with the parts that
`<agent>.parts.mjs` exports, in the event loop's and the core's registries.

## The shapes chosen (the implementer builds exactly this)

No new cap and no new facts field: each behavior is carried by one the shipped adapters already declare.

| Site | Reads instead of the name | Claude Code | Codex | pi | paseo |
|---|---|---|---|---|---|
| `deliver()`: send without reading the transcript, in flight until written | the session's adapter's `caps.replyUnseen === true` (`adapter.caps@2`, `/replyUnseen`; `unwoken()` and `server.ts` already read it) | `false` | `true` | `false` | `false` |
| `stopWaiting()`: place the answers through the session's own waiter | `placesItself(agent)` (`/steer` and `/startTurn` both `true`, as `answered()`, `waitAnswer()` and `placed()` already read) | `false`, `false` | `false`, `false` | `true`, `true` | `true`, `true` |
| `cap()`: stop-hook continuations in one turn | the session's own adapter's facts `/continuation/cap` when it is a number, else `CONTINUATION_CAP` as today | `8` | none (default) | none (default) | none (default) |

- `cap()` takes the session (or its agent) and reads `adapterOf(agent)` facts, never `registry().get('claude')`; the
  reading it appends may keep saying the number. Codex, pi and paseo keep today's cap of 8: their facts name no `cap`.
- The paseo row of `stopWaiting()` changes nothing observable: paseo's plugin never calls `session.stop_waiting`, and
  `placeOrRefuse()` places only for a session whose waiter asked with `push` (`r.places`).
- A fake declares the same caps by copying a shipped adapter's caps at load time (`fixtures/*.parts.mjs` import
  `packages/adapters/dist/unchecked.js` `shipped().get(<name>).caps`), and the same facts by copying the shipped facts
  file at run time with `agent` renamed; the only fact varied is the Claude Code copy's `continuation.cap`, 2, a field
  every facts version already holds. Nothing unknown to `adapter.caps@2` or the facts schemas is added, so the fakes
  load the same on the base and the change, and stay right if a sibling change adds `adapter.caps@3` flags.

## The world

A home under `/tmp/d1689d-*` (a Unix socket path must fit in 104 bytes), the ask settings in `.deepbuild/config.json`,
`DEEP_HUB_TEST_CONFIRM` (the OS confirming you), `DEEP_HUB_TEST_SEND_BACK=1` (`test.send_back`), and a git repository
`work` every session works in. `DEEP_HUB_TEST_FACTS` names a folder holding copies of the shipped `claude-code`,
`codex`, `pi` and `paseo` facts, and three fakes, each `<name>.facts.json` plus a one-line `<name>.parts.mjs` that
re-exports `fixtures/<name>.parts.mjs`:

- `kestrovane`: Codex's facts and caps (`replyUnseen: true`, `daemon` in its facts, so its deep tools bind by stamp).
- `pellimond`: pi's facts and caps (`steer` and `startTurn` true).
- `thrandisk`: Claude Code's facts with `continuation.cap` 2, and Claude Code's caps.

The hub's environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_` and billing variables. Hook
lines go to the socket as deep-hook sends them (hello, line, acknowledgement, reply), naming as `ppid` the process that
stands for the agent. `fixtures/agent.mjs` is that process when a session needs deep tools: it opens connections that
say hello as `mcp` (the hub binds them by the OS peer, its own pid), and makes the calls the test gives it on stdin,
printing each reply. Your answer is `deep inbox answer ask:<id> green`. The ask is a `deep_ask` choice with no
recommendation (Blue header, Green header), so it is not provisional and the call waits for the answer. A step that
doesn't happen (an ask never filed, a refused answer, a connection that never binds) stops the test `BLOCKED`, never
failing the criterion.

## The tests

1. **`ac2-reply-unseen.test.mjs`**: three sessions, each with its own stand-in: Claude Code (control), Codex (control),
   `kestrovane`. Each starts, takes a prompt, fires the PreToolUse of its `deep_ask` (stamping the call), asks through
   its stand-in, and you answer green while the call waits. Then each transcript gets a Claude Code `user` entry naming
   `answer to ask:<id>: Green header`, and each session sends its next prompt. Claude Code's reply must not carry the
   answer (its transcript shows it); Codex's must carry `ask:<id>` and `Green header`; `kestrovane`'s hook must be
   acknowledged with no error and its reply must carry them as Codex's does.
2. **`ac2-aborted-call.test.mjs`**: pi (control), then `pellimond`, each with its own stand-in: `session_start`, two
   deep tools connections bound to the session, a waiter (`session.wait` with `push`), a `deep_ask` that waits, your
   answer green (the call returns it), then `session.stop_waiting`. Within 15 s the waiter must be handed `asks`
   naming the ask and text with `Green header`, for pi and for the fake.
3. **`ac2-continuation-cap.test.mjs`**: Claude Code (control), then `thrandisk`: a start, a prompt, one tool call, then
   three stops in a row, each after a PostToolUse (no PreToolUse, so the count runs on) and a planted send-back. Claude
   Code's three stops must each be sent back with their reason (under its cap of 8). The fake's first two must be
   sent back; its third must exit 0 without its reason, and its next prompt's reply must carry that reason.

## Expected failure at the base

Not run: this job builds and runs nothing, so no `BASE-FAILURE.txt` is recorded. Read from the code:

1. `ac2-reply-unseen`: the controls pass; the fake fails at `had its transcript read as showing ask:<id>'s answer`:
   the base's `deliver()` sends without reading only for `agent === 'codex'`, so `kestrovane`'s transcript entry is
   read as shown, recorded delivered, and its next prompt carries nothing.
2. `ac2-aborted-call`: pi passes; the fake fails at `left on its row instead of handed to its waiter within 15 s`: the
   base's `stopWaiting()` places only for `agent === 'pi'`.
3. `ac2-continuation-cap`: the control passes and the fake's first two stops are sent back; it fails at `had its stop
   3 in a row sent back past its own cap`: the base's `cap()` reads Claude Code's 8 for every session.

## Twins

`twins.json` is `{}`: every test here fails on the merge base at its assertion. Wrong programs they catch: each name
branch left in place (the base); `deliver()` reading every transcript, or skipping it for every agent (test 1's Claude
Code control fails); `cap()` reading the shipped Claude Code facts file, or a cap of 2 for everyone (test 3's control
fails). Wrong programs they don't: `deliver()` keyed on another of Codex's traits (`versionFromProcess`, the facts'
`daemon`), and `stopWaiting()` placing for every session; see Not covered.

## Not covered

- Which of Codex's caps or facts the implementer reads in `deliver()` is not pinned by a fake that differs from Codex
  in only `replyUnseen`: a fake whose caps drop `replyUnseen` but keep Codex's facts would need a parts file that edits
  a copied cap, which the brief's copy-at-load-time rule leaves out. The shape above names `replyUnseen`; review holds
  the change to it.
- `stopWaiting()` for a session that doesn't place itself (Claude Code's `session.stop_waiting` is never called; the
  pi package alone calls it), and the paseo row.
- The delivered outcome after a replyUnseen reply is written (`hookSent` via `hook-gone`): `server.ts` already reads
  `replyUnseen` for it at the base, so a fake gets it already.
- The paseo bind and owner sites (`answer-delivery.ts` around lines 1214, 1248, 1269, 1280), `mcp-operations.ts`
  `askWait()`'s `agent === 'codex'`, `server.ts` `holdFor()`'s pi, paseo and Codex names and its context branch: other
  families.
- "Each moved family keeps its tests green" is by hand: the suites over these routes, `tests/acceptance/906/`,
  `3923/`, `25/fallbacks/` (the cap), the pi package's suites over `session.stop_waiting`, and `packages/hub/test/`
  files over delivery, run on the change beside the merge base's, showing no new failure; and the AC1 lint's allowlist
  shrunk by the three moved branches.
