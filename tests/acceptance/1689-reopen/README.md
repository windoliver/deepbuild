# Acceptance tests for #1689: a session that starts again after it ended

Written first, blind, from issue #1689 (its body and comments), the design sections it links
([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and no core rule
branches on an agent's name) and base commit `6b41876e1`, by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's `// deadline:` marker,
so what they would say is here.

This suite covers one family of the issue's several, the single branch below, so the pull request says
`Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-reopen.test.mjs` (1) | fails at the fake's assertion (the hub reads the agent's name) |
| AC3 | `#1689.4556b56f` | none; this branch is judged movable, not must-keep | open |

The test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/` and uses it for its OS peer check of the stand-in):

```
node --test --test-concurrency=1 'tests/acceptance/1689-reopen/*.test.mjs'
```

`lane.json` runs the folder alone: the test starts a real hub (`deep hub run`), which binds the OTLP port, and agent
stand-in processes the hub binds deep tools to. `ac2-reopen.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body and comments; `tests/agent-name-branches.json`; at the base, `core.ts` (`handleHook`,
the branch at ~1461 and what follows it), `session-state.ts` (`verify`, its resume and pi takeover paths, `sessionOver`,
`forgetEnded`, `mcpHello`'s `served`, `waiterUnbound`), `adapter-facts.ts` (`ownProcess`), `hub-shared.ts`
(`manyThreads`, `ENDED_KEPT`), `hookmap.ts` (`momentOf`), the other readers of `session.ended` (`agents`, `olderSet`,
`hub-canvas`, `peer-sender`, `mcp-operations`, `trusted-actions`, `transcripts`, `stacks`);
`packages/adapters/src/{types,facts,shipped}.ts`; the four shipped facts files (`process`, `mapping`, `events`,
`transcripts`, `daemon`); `packages/contracts/schemas/adapter.facts@2.json` and `@16.json` (`process`);
`tests/acceptance/1689-singles/`, `1689-core/`, `1689-stop-hold/` and `1689-delivery-redraft/` for the house shape,
the fake-adapter mechanism, the stand-in and where the base's `verify()` wants a fake's transcript.

## What the base does

`core.ts` ~1461, in a hook verified against its session: `if (meta.event === 'SessionStart' && meta.agent === 'pi')
session.ended = false`. pi replaces a session inside one process and can take it up again there, so the same session
ID starts again from the same process; `verify()` accepts that start as the session's own (same PID, process start,
transcript and folder), and this line opens the session again. For every other name the session stays ended. An ended
session then refuses or skips: binding a deep tools connection by its process (`mcpHello`'s `served` keeps only
sessions not ended, so the process's deep tools bind to nothing), a waiter (`waiterUnbound`: "session … has ended"),
the Agents page's live sessions, the older-set notices, the canvas's sessions, peer senders, the console check of
trusted actions, the transcript watch, and the cursor written for it.

Claude Code and Codex reopen an ended session elsewhere, in `verify()`: a `resume` start (Codex's `startup` too) of
an ended session whose process's command line matches the adapter's `process.commandLines` is taken over and
`ended: false` is set there. Cursor and Grok run Claude Code's hooks under their own names; `ownProcess` gives them no
command lines, so they never reopen. paseo's facts map no `SessionStart`, so no paseo hook reaches this moment.

## The shape chosen (the implementer builds exactly this)

**The existing fact `process.commandLines`, read from the session's adapter's facts (`adapterOf(meta.agent).facts`,
so Cursor and Grok read Claude Code's): a verified `SessionStart` of an ended session opens it again when those facts
give no `process.commandLines`.** No new cap or fact.

Its reason: `process.commandLines` is, in its schema's words, what "a session's start or resume is checked against".
An adapter that declares them has its ended session taken back up only through that check, in `verify()`. An adapter
that declares none (pi: its package runs inside pi, whose process is what is checked, and its facts, on
`adapter.facts@2`, have no `process` section) has no command line to check, so its start from the process its hooks
already verified is the session's own start again.

| Agent | `process.commandLines` in the facts it reads | Verified `SessionStart` of an ended session, same process |
|---|---|---|
| Claude Code | yes | stays ended (base) |
| Codex | yes | stays ended (base) |
| Cursor, Grok | yes (Claude Code's facts) | stays ended (base) |
| pi | no `process` section | opened again (base) |
| paseo | `process` without `commandLines` | no `SessionStart` is mapped, so never reached (base) |

The test does not depend on reading `commandLines` exactly: its fakes copy a shipped agent's whole facts and parts,
so any shape read from facts or caps that keeps each shipped agent's base behavior passes it. The one it catches is a
shape read from the name.

## The world

A home under `/tmp/d1689r-*` (a socket path must fit in 104 bytes). The hub's environment drops this process's `DEEP_`,
`NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_`, `CURSOR_`, `PASEO_` and `PI_` variables and
sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose folder holds copies of the four shipped facts files and two fakes:

| Fake | Facts | Parts |
|---|---|---|
| `orvendale` | pi's, `agent` renamed | pi's (`shipped().get('pi')` without `facts` and `mapHook`) |
| `brenlowick` | Claude Code's, `agent` renamed | Claude Code's (`shipped().get('claude')` without `facts` and `mapHook`) |

Both fakes register on the base: neither declares a field the base's schemas lack.

Each session works in its own git repo. pi's session file sits under `~/.pi/agent/sessions/<cwd slug>/`, as the pi
package names it in `transcript_path`, with `agent_version` the newest version its facts cover. The fakes' files sit
under `~/.claude/projects/<cwd slug>/`: the base's `verify()` accepts a transcript anywhere only for the name `pi`, and
under `~/.claude/projects` for every name but `codex`, so that is where a fake's hooks are verified at all. If the
transcript family moves that check to a fact, the fake's file moves with it in a redraft. pi and `orvendale` send
pi's own event names (`session_start`, `session_shutdown`), which the base's hook map reads through the facts'
`mapping` moments; `brenlowick` sends Claude Code's (`SessionStart`, `SessionEnd`).

Hook lines go to the hub's socket as deep-hook sends them, with the PID of an agent stand-in (`fixtures/agent.mjs`,
from `1689-delivery-redraft/`) that opens deep tools connections the hub binds by its peer check. A session is "open"
when a new deep tools connection from its process is answered with the role `mcp:<session>`, and "ended" when it
isn't. The record is read through `events.read` with the control token.

## The test

`ac2-reopen.test.mjs`, one test, three sessions in one hub, each with its own stand-in process: start (`startup`),
its process's deep tools bind to the session (BLOCKED otherwise), end (recorded as `session.end`, and its process's
deep tools then bind to nothing: BLOCKED otherwise), start again from the same process (`resume`), then up to 15 s for
a new deep tools connection to bind to the session.

1. pi: bound again (control; passes on the base).
2. `brenlowick` (Claude Code's facts and parts): its second `session.start` is recorded, and it stays ended (control;
   passes on the base).
3. `orvendale` (pi's facts and parts): bound again.

## Expected base result (not run by this job; another job runs it on the base)

- Fails at the third assertion, `the fake adapter orvendale, with pi's facts and parts, had its session … stay
  ended`: the base opens the session again only for `meta.agent === 'pi'`, so `orvendale`'s session stays ended and
  its process's deep tools bind to nothing. The pi and `brenlowick` assertions before it pass.

Wrong programs it catches once the hub reads the fact: the name test left in place (at `orvendale`); every ended
session opened again by any start (at `brenlowick`); none opened again (at pi).

## Must-keep judgement

None: the branch moves to a fact the adapters already declare. The two pi name tests in `verify()`
(`meta.agent !== 'pi'` for the transcript home, `meta.agent === 'pi' && session.agent === 'pi'` for the takeover
from a new process) are other families' (transcript reading, process checks) and are not judged here.

## Gaps

- Only the same-process start is driven. The takeover from a new process (`verify()`'s pi path) is another branch.
- Of what an ended session refuses, only deep tools binding is read; the waiter, the Agents page, the canvas and the
  rest read the same `ended` flag and are not driven separately.
- Codex, Cursor, Grok and paseo are not driven; the table above gives each one's reading under the shape. Claude Code's and
  Codex's `resume` takeover in `verify()` is outside this branch and not driven here.
- If the transcript family moves `verify()`'s home check, the fakes' files move in a redraft (see The world).
