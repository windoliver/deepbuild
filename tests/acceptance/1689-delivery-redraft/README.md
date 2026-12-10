# Blind redraft of two acceptance tests for #1689 (answer delivery routes family)

A redraft of `ac2-reply-unseen.test.mjs` and `ac2-aborted-call.test.mjs` of `tests/acceptance/1689-delivery/`, for
criterion `#1689.a9974a50` (AC2: "Each moved family keeps its tests green, and a fake adapter that declares the same
caps and facts gets the same behavior through the real hub"). Written blind by a job that saw only the issue's body,
the design, base commit `78ec768d5`, the first draft and that draft's run on the base, never an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof). `ac2-continuation-cap.test.mjs` is not redrafted: its
first draft reads as intended on the base, and stays in `tests/acceptance/1689-delivery/`. Node's test runner and
built-ins only; the `.mjs` files hold no comments but each timer's `// deadline:` marker, so what they would say is
here. Nothing here was built or run by this job (`node --check` only).

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`, and binds a deep tools connection to its session only
through deep-hook's OS peer check, on macOS and Linux alike):

```
node --test --test-concurrency=1 'tests/acceptance/1689-delivery-redraft/*.test.mjs'
```

`lane.json` runs the folder alone; both files are slow (a real hub, stand-in processes, the CLI, a 15 s wait on the
base). `twins.json` is `{}`: each test fails on the merge base at its fake's assertion.

## What was read

The first draft (its README, helpers, tests, fixtures) and its two base runs. `AGENTS.md`; the issue's body; the
design's Five ways in. In `packages/hub/src`: `session-state.ts` (`verify`, `mcpHello`, `waiterUnbound`, `startOf`),
`children.ts` (`peerOf`, `parentOf`, `startOf`), `mcp-operations.ts` (`mcpCall`, `bind`, `rebound`, the stamps,
`askFor`, `askWait`, `waitFor`), `core.ts` (`handleHook`, `routeHook`, where a verified PreToolUse pushes its stamp,
`buildReply`, `startReply`, `promptReply`, `entryLater`), `hookmap.ts` (`MOMENTS`, `mapRequest`, the stamp's digest,
`versionOf`), `server.ts` (`hook`, `holdFor`, `coreReply`, the hello roles, the method roles, `versionHeard`),
`process-versions.ts`, `answer-delivery.ts` (`deliver`, `shown`, `answered`, `offer`, `waitAnswer`, `placeOrRefuse`,
`stopWaiting`), `answers.ts` (`waitingFor`, `answerText`, `said`), `hook-replies.ts` (`coreReplyLine`),
`socket-adapters.ts`, `adapter-facts.ts`, `hub-shared.ts`, `claude-settings.ts` and `codex-settings.ts` (the deep_ask
relations, `sessionHomes`). `packages/pi/src/index.ts` (its hook lines, its one deep tools connection, `listen`, the
abort's `session.stop_waiting`). Suites that drive `deep_ask` through a real hub: `tests/acceptance/3923/` (Codex) and
`906/` (Claude Code), and `1689/` (the fake-adapter mechanism).

## What the first draft's base run showed, and what changed

Both files stopped `BLOCKED` in their own controls, before any fake was read:

1. `ac2-reply-unseen`: Claude Code's stand-in `deep_ask` was refused `unbound` ("no PreToolUse stamped for it is
   unspent"). Cause, from `verify()`: a hook is checked against its session only when its transcript sits under the
   agent's home (`~/.claude/projects` for every name but Codex's, whose is `~/.codex/sessions`). The draft's Claude
   Code transcript sat at `<home>/<id>.jsonl`, so no hook of it was verified, no session was established, the
   PreToolUse pushed no stamp and the deep tools connection bound to nothing.
2. `ac2-aborted-call`: pi's stand-in never bound. Cause, from `verify()` and the pi package: pi's hook lines carry its
   session file as `transcript_path`, and `verify()` refuses a line with no absolute transcript (only a Codex line
   without one and a paseo line are let off). The draft's pi payload had no `transcript_path`.

Changes:

- **Transcripts where `verify()` accepts them.** Claude Code: `<home>/.claude/projects/<folder>/<id>.jsonl` (as `906/`).
  Codex: `<home>/.codex/sessions/<y>/<m>/<d>/rollout-…-<id>.jsonl` with its `session_meta` (as `3923/`). pi: a session
  file of its own under `<home>/.pi/agent/sessions/`, named in every hook as `transcript_path` (as the pi package
  sends). The fakes: under `<home>/.claude/projects/`, since the base's `verify()` lets only the names `codex` and `pi`
  keep theirs elsewhere; the fake with Codex's facts keeps Codex's file shape there (`session_meta` naming a covered
  `cli_version`, the prompts' rollout entries).
- **The binding.** As the first draft, a stand-in process is the agent: hooks name it as `ppid`, and it opens the deep
  tools connections itself (hello `mcp`), so the OS peer the hub reads through `deep-hook peer` is the session's own
  process, as the pi package's is inside pi. A hello that lands before the core has established the session binds to
  nothing, so: for Claude Code's, Codex's and the Codex-shaped fake's `deep_ask`, a call refused `unbound` is called
  again on a new connection for up to 30 s (a refused call spends no stamp and files no ask); for pi and the pi-shaped
  fake, a connection is opened again until its hello's role is `mcp:<session>`, for up to 30 s. A connection that
  didn't bind is closed (`fixtures/agent.mjs` gained `close`).
- **Reply-unseen's ask is asked as `3923/` and `906/` ask it**: a choice that recommends blue, so `deep_ask` returns
  at once (provisional) with the ask's handle, and you answer green after the call is over. Your answer then waits for
  the session's next prompt, which is what the test reads. The test stops `BLOCKED` if the record says it was
  delivered or stalled before that prompt. The first draft answered while the call waited; whether such an answer
  still goes with the next prompt is not what this criterion is about.
- **Each session has its own git repository**, so no session's reply carries a line about a sibling session's ask.
- **Codex-shaped prompts** each start a new turn ID and write their rollout entries, as `3923/` does.
- **Aborted-call uses one deep tools connection per session**, as the pi package does (its waiter and its tool calls
  share one), so `session.wait` reaches the hub before `deep_ask`. It stops `BLOCKED` if the waiter was answered
  before `session.stop_waiting` was sent: then the stop handed nothing over and the test would prove nothing.

## The shapes chosen (unchanged from the first draft; the implementer builds exactly this)

No new cap and no new facts field: each behavior is carried by one the shipped adapters already declare.

| Site | Reads instead of the name | Claude Code | Codex | pi | paseo |
|---|---|---|---|---|---|
| `deliver()`: send without reading the transcript, in flight until written | the session's adapter's `caps.replyUnseen === true` (`adapter.caps@2`, `/replyUnseen`; `unwoken()` and `server.ts` already read it) | `false` | `true` | `false` | `false` |
| `stopWaiting()`: place the answers through the session's own waiter | `placesItself(agent)` (`/steer` and `/startTurn` both `true`, as `answered()`, `waitAnswer()` and `placed()` already read) | `false`, `false` | `false`, `false` | `true`, `true` | `true`, `true` |
| `cap()`: stop-hook continuations in one turn | the session's own adapter's facts `/continuation/cap` when it is a number, else `CONTINUATION_CAP` as today | `8` | none (default) | none (default) | none (default) |

The `cap()` row is the first draft's `ac2-continuation-cap.test.mjs`, not redrafted here. A fake declares the same caps
by copying a shipped adapter's caps at load time (`fixtures/*.parts.mjs` import `packages/adapters/dist/unchecked.js`
`shipped().get(<name>).caps`), and the same facts by copying the shipped facts file at run time with only `agent`
renamed. Nothing unknown to `adapter.caps@2` or the facts schemas is added.

## The world

A home under `/tmp/d1689r-*` (a Unix socket path must fit in 104 bytes), the ask settings in `.deepbuild/config.json`,
`DEEP_HUB_TEST_CONFIRM` (the OS confirming you), and `DEEP_HUB_TEST_FACTS` naming a folder with copies of the shipped
`claude-code`, `codex`, `pi` and `paseo` facts and two fakes, each `<name>.facts.json` plus a one-line
`<name>.parts.mjs` that re-exports `fixtures/<name>.parts.mjs`:

- `kestrovane`: Codex's facts and caps (`replyUnseen: true`; `daemon` in its facts, so its deep tools bind call by
  call, by stamp).
- `pellimond`: pi's facts and caps (`steer` and `startTurn` true). Its hooks carry pi's own event names
  (`session_start`), which its copied facts map.

The hub's environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_` and billing variables. Hook
lines go to the socket as deep-hook sends them (hello, line, acknowledgement, reply). Your answer is
`deep inbox answer ask:<id> green`, and the test waits for its `ask.answered` in the record. A step that doesn't
happen (a refused start aside, which fails with its own message) stops the test `BLOCKED`.

## The tests

1. **`ac2-reply-unseen.test.mjs`**: three sessions, each with its own stand-in and repository: Claude Code (control),
   Codex (control), `kestrovane`. Each starts, takes a prompt, fires the PreToolUse of its `deep_ask` (which stamps the
   call), asks through its stand-in, and you answer green. Each transcript then gets a `user` entry whose text names
   `answer to ask:<id>: Green header` (what the base's `shown()` reads as a turn showing it), and each session sends
   its next prompt. Claude Code's reply must not carry the answer; Codex's must carry `ask:<id>` and `Green header`;
   `kestrovane`'s must carry them as Codex's does.
2. **`ac2-aborted-call.test.mjs`**: pi (control), then `pellimond`, each with its own stand-in and repository:
   `session_start`, one deep tools connection bound to the session, a waiter (`session.wait` with `push`), a `deep_ask`
   with no recommendation, which waits, your answer green (the call returns it, `answered`), then
   `session.stop_waiting`, as the pi package sends when the call is aborted. Within 15 s the waiter must be handed
   `asks` naming the ask and text with `Green header`, for pi and for the fake. No hook is sent during those 15 s, so
   nothing but `stopWaiting()` offers the answer.

## Expected failure at the base

Not run by this job. Read from the code at `78ec768d5`:

1. `ac2-reply-unseen`: Claude Code's and Codex's assertions pass; the test fails at `the fake adapter kestrovane,
   which declares replyUnseen, had its transcript read as showing ask:<id>'s answer`: `deliver()` skips the read only
   for `agent === 'codex'`, so the fake's `user` entry reads as shown, the answer is recorded delivered and its prompt's
   reply carries nothing.
2. `ac2-aborted-call`: pi's assertion passes; the test fails at `the fake adapter pellimond, which declares steer and
   startTurn, had ask:<id>'s answer … left on its row`: `stopWaiting()` ends the call's hold for every session but
   places only for `agent === 'pi'`.

Wrong programs these also catch: `deliver()` skipping the read for every agent (Claude Code's control fails), or
reading every transcript (Codex's fails).

## Not covered: by hand

- **The fakes' transcripts sit where the base's `verify()` puts every name but `codex` and `pi`**
  (`~/.claude/projects`), and `pellimond`'s events keep pi's names because the base's `MOMENTS` table is keyed by the
  name `pi`. Both are other families' name branches (transcript reading, the hook map). If the change that moves those
  makes an adapter with Codex's facts keep its rollouts under `~/.codex/sessions`, the fake's file moves with it in a
  redraft; neither can be driven for a fake on the base any other way.
- An answer given while a Claude Code or Codex `deep_ask` still waits (the first draft's order) is not driven: the
  ask is answered after the call returns, as `3923/` and `906/` do.
- That the waiter was not handed the answer in the moment between the call's return and `session.stop_waiting` is
  read once, without waiting; a hand-over inside that moment would read as the stop's.
- Which of Codex's caps or facts `deliver()` reads is not pinned by a fake that differs from Codex in nothing; review
  holds the change to `replyUnseen`. `stopWaiting()` for a session that doesn't place itself, and paseo's row.
- "Each moved family keeps its tests green": `tests/acceptance/906/`, `3923/`, `25/fallbacks/`, the pi package's
  suites and `packages/hub/test/` files over delivery, run on the change beside the merge base's; and the lint's
  allowlist shrunk by the moved branches.
- macOS and Linux both: the binding is the OS peer check (`deep-hook peer`) and `ps -o lstart=`, the same on both;
  this job ran neither.
