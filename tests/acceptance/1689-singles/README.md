# Acceptance tests for #1689: the hub never branches on an agent's name (single-file branches)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `c21d881f1`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, the eight single-file branches below, so the pull request says
`Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-singles.test.mjs` (2) | each fails at its fake's assertion (the hub reads the agent's name) |
| AC3 | `#1689.4556b56f` | none; the must-keep branches and their reasons are below | open |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/` and uses it for its OS peer check of the stand-in):

```
node --test --test-concurrency=1 'tests/acceptance/1689-singles/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port, and agent
stand-in processes the hub binds deep tools to. `ac2-singles.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body and comments; `tests/agent-name-branches.json`; at the base, `answers.ts`
(`waitsOnTask`), `answer-delivery.ts` (`answered`), `hub-shared.ts` (`childPrompt`, `noWake`, `placesItself`),
`core.ts` (where `childPrompt` sets `from: 'subagent'`; `toolGate`'s card), `server.ts` (`cardOf`, the answers reply),
`questions.ts` (`card`), `kinds.ts` (the review job), `mcp-operations.ts` (`askWait`), `codex-settings.ts`
(`codexRelations`), `claude-settings.ts` (`relations`), `session-memory.ts` (`startSet`), `rules.ts` (`native`,
`reaches`), `siblings.ts` (the merge notice); `packages/adapters/src/{types,facts,shipped}.ts`; the four shipped facts
files (`mapping`, `events`, `questionTools`, `ruleLoad`, `turnWithoutPrompt`); `tests/acceptance/1689-hook-context/`,
`1689-hookmap/` and `1689-delivery-redraft/` for the house shape, the fake-adapter mechanism, the stand-in and where the
base's `verify()` wants a fake's transcript.

## What the base does, and the shapes chosen (the implementer builds exactly this)

The shipped caps that decide here: Codex alone has `wakeIdle: false` and `rewrite: false` among the hook agents
(Claude Code `wakeIdle` and `rewrite` true; pi and paseo `wakeIdle` true, `rewrite` false). Codex's facts alone map
`SubagentStart`.

1. **`answers.ts` `last.agent === 'codex'`** (`waitsOnTask`): an answer to an ask of a session whose last start/end
   event is a `session.end` is recorded as `delivery.outcome {via: 'on_task', outcome: 'waiting'}` for a Codex session
   only. **Shape: the existing cap `wakeIdle`: `noWake(last.agent)` (`adapterOf(agent)?.caps.wakeIdle === false`,
   already in `hub-shared.ts`).** No new cap or fact. Claude Code, pi and paseo (wakeIdle true) keep no `on_task`
   outcome. Test 1.
2. **`hub-shared.ts` `meta.agent === 'codex'`** (`childPrompt`): a UserPromptSubmit carrying `agent_id` is a
   subagent's prompt (`user.ask` `from: 'subagent'`, not the root's turn). Claude Code's payload schema also allows
   `agent_id` on UserPromptSubmit, so the payload alone can't decide. **Shape: the existing fact `mapping`: a prompt is
   a child's when the adapter's facts map a `SubagentStart` hook (`isObj(facts.mapping.SubagentStart)`: the agent's
   subagents run their own hooks under the root's session) and the payload carries the field `mapping.common.subagent`
   names (`agent_id`).** No new fact. Codex's facts map it; Claude Code's, pi's and paseo's don't. Not driven (see Gaps).
3. **`questions.ts` `meta.agent !== 'codex'`** (`card`): a question card whose questions are all answered goes back as
   answers in the PreToolUse reply's `updatedInput` (`permissionDecision: 'allow'`), for every agent but Codex.
   **Shape: the existing cap `rewrite` (a PreToolUse reply may rewrite the call's input): answers only when
   `adapterOf(meta.agent)?.caps.rewrite === true`.** No new cap. Claude Code keeps it; pi and paseo, which reach no card
   at the base (their facts list no question tool the base's `cardOf` reads), are not moved. Test 2.
4. **`siblings.ts` `m.agent === 'claude-code' || m.agent === 'claude'`** (an idle session hears a merged PR's notice
   now, through its waiter). **Shape: existing caps and sets: `!FOREIGN.has(m.agent) && !noWake(m.agent) &&
   !placesItself(m.agent)`** (woken through deep-hook's waiter, not by its own package): Claude Code only among the
   shipped agents (pi and paseo place answers themselves, Codex can't be woken, Cursor and Grok are `FOREIGN`). No new
   cap. Not driven (see Gaps).

## Branches judged must-keep (AC3), with their reasons

- **`kinds.ts` `of.agent === 'codex'`** (which agent a review job runs on): the job's `agent` is what the supervisor
  launches, and the job runner launches only the two agents it has a launch for (`claude-code`, `codex`). The branch
  maps a session's agent to a launchable job agent, not to a behavior of the session's adapter; a fake can't be
  launched. It stays until the job runner launches from an adapter's facts (`launch`), which is the job runner's change,
  not this family's.
- **`mcp-operations.ts` `?.agent === 'codex'`** (`askWait`): how long deep_ask waits is read from the agent's own
  installed settings (Codex's `config.toml` and hooks through `codexRelations`, Claude Code's `settings.json` through
  `relations`), files the hub's per-agent settings modules write and read. It moves with the settings-install family,
  as an adapter part that reads the agent's tool timeout; no cap or fact says a timeout, and a fake has no installed
  settings to read.
- **`session-memory.ts` `agent === 'codex'`** (whose rule files are the agent's own): `own` picks one of the two values
  of `rules.ts`'s `native`, which names files by name (`CLAUDE.md` → `claude-code`, `AGENTS.md` → `codex`), itself a
  name branch of the rule-loading family. Its fact is `ruleLoad` (each agent's `sets` of files it loads), but the two
  can't move apart: a fake given Codex's `ruleLoad` still meets rules whose `native` is `codex` by name. It moves with
  `rules.ts`'s `native` (both read from the session's adapter's `ruleLoad`), in that family.

## The world

A home under `/tmp/d1689s-*` (a socket path must fit in 104 bytes) with `.deepbuild/config.json` holding the asks
settings and an OS-confirmation stub (`DEEP_HUB_TEST_CONFIRM`) so `deep inbox answer` runs unattended. The hub's
environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_`,
`CURSOR_`, `PASEO_` and `PI_` variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose folder holds copies of the four
shipped facts files and one fake:

| Fake | Facts | Parts |
|---|---|---|
| `quellbrisk` | Codex's, `agent` renamed | Codex's (`shipped().get('codex')` without `facts` and `mapHook`): `wakeIdle` false, `rewrite` false |

Each session works in its own git repo. Claude Code's transcript sits under `~/.claude/projects/<cwd slug>/`; Codex's
rollout under `~/.codex/sessions/<y>/<m>/<d>/rollout-…-<id>.jsonl` with its `session_meta`, each prompt writing its
turn's entries. The fake's rollout has the same entries but sits under `~/.claude/projects/<cwd slug>/`, since the
base's `verify()` puts every name but `codex` and `pi` there (`1689-delivery-redraft/` found this); if the transcript
family moves the fake's home to `~/.codex/sessions`, the file moves with it in a redraft. Hook lines go to the hub's
socket as deep-hook sends them, with the pid of an agent stand-in (`fixtures/agent.mjs`, from `1689-delivery-redraft/`)
that opens deep-tool connections the hub binds to the session by its peer check. The record is read through
`events.read` with the control token.

## The tests

1. **An ended session's answer**: Codex, Claude Code and `quellbrisk` each start, prompt, call deep_ask through the
   stand-in (a choice, recommended blue), send SessionEnd (recorded as `session.end`), and you answer green with
   `deep inbox answer`. Codex's answer is recorded as `delivery.outcome {via: 'on_task', outcome: 'waiting'}`; Claude
   Code's is not; `quellbrisk`'s must be.
2. **A question card**: Claude Code sends PreToolUse `AskUserQuestion` with `questions: []` (a card every question of
   which is answered) and its reply carries `updatedInput.answers` `{}`; Codex sends `request_user_input` with
   `questions: []` and its reply carries no answers; `quellbrisk` sends both tools and neither reply may carry answers.

## Expected base result (a coordinator's base run at `c21d881f1`, Node 24.22, built hub and deep-hook, confirmed both)

- Test 1 fails at `assert.ok(fakeWaits, …)`: the fake's session.end has agent `quellbrisk`, not `codex`, so no
  `on_task` outcome is recorded. The Codex and Claude Code assertions before it pass.
- Test 2 fails at the fake's `AskUserQuestion` assertion: at the base `cardOf` reads Claude Code's facts for any name but
  `codex` (so `AskUserQuestion` is a card for `quellbrisk`) and `card` answers it as Claude Code's (`{}` in
  `updatedInput`). The fake's `request_user_input` passes at the base (no card), and both controls pass.

Wrong programs each catches once the hub reads the cap or fact: the name test left in place (each at its fake); an
`on_task` wait for every ended session (test 1 at Claude Code); answers for every agent (test 2 at Codex).

## Gaps

- **`siblings.ts`** (shape 4) is not driven: it needs a merged pull request the hub sees through the forge in two
  sessions' shared repo, with one session idle on a waiter; no bounded socket-only run reaches it. Proven by the
  sibling-notice suites in `packages/hub/test/` staying green.
- **`childPrompt`** (shape 2) is not driven. A first draft's test read the `user.ask`'s `from`, and its base run showed
  that reading doesn't depend on this branch: a fake with Codex's facts already records a prompt carrying `agent_id`
  as `from: 'subagent'`, so `from` is decided by the mapping before `childPrompt` is reached. That test was dropped. The
  branch's other effects (the root's turn not opened by the child prompt, `count`, `turnFrom`, the empty hook reply
  at `core.ts` ~2389, `peer-sender.ts`) can't be read through the record or the reply without a second fake to tell
  apart from the mapping. Proven by the Codex subagent-prompt suites staying green: `packages/hub/test/codex-hub.test.ts`,
  `continues.test.ts`, `numbers.test.ts` and `tests/acceptance/2764/`, `2764-redraft/`, `1584/`, `1836/`.
- pi and paseo are not driven in any test; their caps keep their base behavior under each shape above.
- The three must-keep branches have no test; their reasons are above, for AC3's list.
