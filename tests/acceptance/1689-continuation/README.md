# Acceptance tests for #1689: the hub never branches on an agent's name (the app resume prompt's continue)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `a2a36574c`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, one branch, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-continuation.test.mjs` (2: a Claude Code control and a fake with its facts and parts; a Codex control) | the first fails at the fake's assertion; the second passes |
| AC3 | `#1689.4556b56f` | none; this branch is judged movable, not must-keep | open |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-continuation/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port, and agent
stand-in processes whose pids the hub checks as the sessions' processes. `ac2-continuation.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body; `tests/agent-name-branches.json`; at the base, `core.ts` (`promptDraft`, the
`user.ask` branch of the hook path, `appendHookDrafts`: `live.cutOff = count.worked` at a session's start,
`askingSoon`), `stop-judging.ts` (`idleOrResumed`, `nudgeable`, `isAnswer`), `stop-reply.ts` (where the continue
becomes the Stop's block), `server.ts` (`holdFor`, `stopHold`, `STOP_HOLD`), `claude-settings.ts` (`relations`),
`session-state.ts` (`verify`), `ask-tasks.ts` (`lock`, `stillOpen`, `leftOf`), `hookmap.ts` (`FROM`), `hub-shared.ts`
(`noWake`), `adapter-facts.ts` (`adapterOf`, `ownProcess`); `packages/adapters/src/{types,facts,shipped}.ts`
(`ADAPTERS`, `FOREIGN`, each shipped adapter's caps); the four shipped facts files (`mapping.*.origin`, `continuation`);
the corpus's `claude-code/2.1.299/desktop-resume` and `codex/0.160.0/desktop-heartbeat`; `tests/acceptance/82/`
(`restart.test.ts` and its helpers: the resume world this suite copies in small), `tests/acceptance/1689-singles/`,
`1689-core/` and `1689-stop-hold/` for the house shape and the fake-adapter mechanism.

## What the base does

`core.ts` ~1875, in a `user.ask`'s handling: `if (from === 'continuation' && live.agent === 'claude-code') { live.resumed
= true; this.judging.nudgeable.add(meta.session); this.askingSoon(); }`. `resumed` is read once by `idleOrResumed` at the
session's next stop: when the turn its start cut off had done work (`live.cutOff`) and asks with a locked definition are
still unmet (`stillOpen`), that stop's reply blocks with "DeepBuild: the app restarted while this session was working,
with … still unmet. Continue where you left off; this is its one automatic continue." `nudgeable` puts the session among
those whose stop the server holds, so the reply can carry it.

Which shipped agents' facts can yield `continuation`:

- Claude Code: `UserPromptSubmit.origin.rules`, the app's resume prompt ("The app was quit while you were working.").
  Gets the continue.
- Codex: its `<heartbeat>` prompt rule and `turnWithoutPrompt` (a goal). No continue: the branch names `claude-code`.
- pi: its "DeepBuild delivers answers" rule. No continue.
- paseo: none. Cursor and Grok are `FOREIGN` (the hub maps none of their prompts through `mappedHook`), and map through
  Claude Code's adapter (`ADAPTERS`), so its caps answer for them. No continue.

So no origin fact tells Claude Code apart: Codex and pi name `continuation` too. The caps do.

## The shape chosen (the implementer builds exactly this)

**The existing caps `holdStop` and `wakeIdle`, and the existing set `FOREIGN`; no new cap or fact.** The branch becomes

```
from === 'continuation' && !foreign && adapterOf(live.agent ?? meta.agent)?.caps.holdStop === true && !noWake(live.agent ?? meta.agent)
```

(`foreign` is the `FOREIGN.has(meta.agent)` already computed at the top of that loop; `noWake` is `hub-shared.ts`'s).
The resume's one continue goes by the two routes back into an idle session after a stop: the held stop's reply
(`holdStop`) and the waiter that wakes it beside that stop (`wakeIdle`), the two #82's AC4 accepts. An adapter needs
both: Claude Code has both; Codex holds stops but can't be woken idle (`wakeIdle` false), and its continuations are a
heartbeat's or a goal's, not a resume of a cut-off turn; pi and paseo hold no stop for an open ask (`holdStop` false);
Cursor and Grok are `FOREIGN`. Each shipped agent keeps its base behavior. The one widening is the alias `claude`,
which maps through Claude Code's adapter and would get the continue too; it is the same agent's name.

## The world

A home under `/tmp/d1689c-*` (a socket path must fit in 104 bytes) with `.deepbuild/config.json` holding the asks
settings. The hub's environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`,
`OPENAI_`, `CODEX_`, `CURSOR_`, `PASEO_` and `PI_` variables and sets `HOME`, `DEEP_HUB_TEST_STOP_HOLD_MS` (20 s, so a
held stop that gets nothing ends in seconds), `DEEP_HUB_TEST_DRAFTS` (one handed definition per typed ask's exact text:
R1, no check, `ask#L1`, so the kernel locks it without a drafting job) and `DEEP_HUB_TEST_FACTS`, whose folder holds
copies of the four shipped facts files and one fake:

| Fake | Facts | Parts |
|---|---|---|
| `tarnwhistle` | Claude Code's, `agent` renamed | Claude Code's (`shipped().get('claude')` without `facts` and `mapHook`): `holdStop` and `wakeIdle` true |

The fake declares nothing the base's schema lacks, so it registers on the base, and its base failure is behavior, not
registration. Each session works in its own git repo with `header.css`. Claude Code's and the fake's transcripts sit
under `~/.claude/projects/<cwd slug>/<id>.jsonl`, where the base's `verify()` looks for every name but `codex` and pi;
entries carry the newest covered version, `promptId`, and `turnOrigin` as the corpus's desktop-resume session has them
(a typed prompt `human`, so it opens the task; the resume prompt `sdk`, after the app's queue pair and its
`<synthetic>` "No response requested."). Codex's rollout sits under `~/.codex/sessions/<y>/<m>/<d>/` with its
`session_meta` and each prompt's turn entries. Hook lines go to the hub's socket as deep-hook sends them, with the pid of
an agent stand-in (`fixtures/agent.mjs`, from `1689-singles/`), the same process across the session's end and resume,
so the base's `verify()` takes the resumed start as the session's own. The record is read through `events.read` with
the control token.

Each session: SessionStart (startup); you type the ask, which opens a task whose handed definition locks (waited for
as `definition.locked`); the agent edits `header.css` (PreToolUse and PostToolUse, recorded as `tool.after`); the app is
quit (SessionEnd `other`, recorded as `session.end`); the session resumes (SessionStart `resume`); the automatic prompt
comes (Claude Code and the fake: the app's resume prompt; Codex: a heartbeat), which must be recorded as a `user.ask`
`from: continuation`; after a second the agent stops with no tool call ("Resumed.").

## The tests

1. **The app's resume prompt**: Claude Code's Stop reply must carry "one automatic continue"; then the fake's must too.
2. **Codex's heartbeat after a resume**: Codex's Stop reply must not carry "one automatic continue" (it may carry the
   no-work send-back, which is another rule's). This control catches the wrong program that reads `holdStop` alone.

## Expected base result (not run here; another job runs it)

- Test 1 fails at the fake's `assert.ok(continued(fake), …)`: the fake's resume prompt is read as `continuation` by
  Claude Code's rules (its facts are Claude Code's, and an unshipped name reads through `ADAPTERS[name] ?? 'claude'`),
  but `live.agent` is `tarnwhistle`, not `claude-code`, so `resumed` is never set and its stop gets no continue (at
  most the no-work send-back, or nothing after the 20 s hold). Claude Code's assertion before it passes.
- Test 2 passes on the base: the branch names `claude-code` only.

Wrong programs each catches once the hub reads the caps: the name test left in place (test 1 at the fake); `holdStop`
alone, or every `continuation` sent on (test 2 at Codex); a resume continue dropped for every agent (test 1 at Claude
Code).

## The planted twin

Test 2 passes on the base, so `twins.json` names one twin under `#1689.a9974a50` for it to fail on:
`twins/codex-woken-idle/`, in the line form (`tests/acceptance/1832/README.md`, "The line form"). It edits one line
that the base has and the shape doesn't touch: Codex's caps in `packages/adapters/src/shipped.ts` change from
`wakeIdle: false` to `wakeIdle: true`. Laid over the change, the shape then reads Codex as holding a stop and as
wakeable when idle, so Codex is sent on exactly as the wrong program that reads `holdStop` alone would send it. Codex's
heartbeat after its resume sets `resumed`, and its cut-off turn did work with its ask unmet. So its stop's reply blocks
with "one automatic continue", and test 2 fails at `assert.equal(continued(codex), false, …)`. No setup step before that
assertion reads `wakeIdle`: the lock, the `tool.after`, the `session.end`, the resumed start and the prompt's
`continuation` origin don't depend on it. Codex's stop is held either way, by Codex's own hold after work, so each step
is met as it is on the change. The twin's one other effect is that Codex's hold is no longer capped at the
answer-delivery wait (`noWake` in `stop-reply.ts`). That changes only how long a stop with nothing to send waits, and
this stop has something to send.

A second twin, `twins/continue-by-name/`, was added once the fix landed on main. Test 1 then passed on the merge base,
and the only twin failed test 2 alone, so the proof's before step found nothing to prove test 1. This twin puts back the
old base's branch in `packages/hub/src/core.ts`, keyed by the agent's name:
`from === 'continuation' && live.agent === 'claude-code' && !noWake(live.agent)`. It keeps the `noWake` call so
`core.ts` still compiles without an unused import; for Claude Code that call is always true. Claude Code still gets its
continue, but the fake loses it.
Test 1 therefore fails at `assert.ok(continued(fake), …)`, after its Claude Code assertion passes. That is the base
failure the suite was written to catch.

## Gaps

- pi and paseo are not driven: neither holds a stop for an open ask (`holdStop` false), so the shape leaves them as at
  the base; pi's `continuation` prompt is the hub's own delivery, never after a cut-off turn.
- Cursor and Grok are not driven: `FOREIGN` keeps them out, as `foreign` already does for the rest of this loop.
- The waiter route (`deep-hook claude-code waiter` beside the Stop) is not driven: the tests read only the Stop's
  reply, which carries the continue when the stop is held, as it is here.
- A setup step that can't be met (the hub not starting, no locked definition within 60 s, an event not recorded, the
  automatic prompt not read as `continuation`) throws `BLOCKED`, never a pass; none of them reads the agent's name at
  the base, so each is expected to be met there.
