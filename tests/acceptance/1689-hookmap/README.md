# Acceptance tests for #1689: the hub never branches on an agent's name (hook-mapping family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces)) and base commit `b6f389210`, by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from
each timer's `// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, the nine `packages/hub/src/hookmap.ts` entries of
`tests/agent-name-branches.json`, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-hookmap.test.mjs` (3) | all three fail at their assertion on the fake (run, see below) |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches is later work |

Run, from the repo's root, under Node 24.22 or newer, after `npm ci`, `npm run build --workspaces` and
`cargo build -p deep-hook -p deep-js-list` (the hub refuses to start without deep-hook under `target/`, and without
the supervisor's `dist/helper`, which `npm run build` makes; the tests send hook lines to the hub's socket themselves):

```
node --test --test-concurrency=1 'tests/acceptance/1689-hookmap/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub, which binds the OTLP port.

## What was read

`AGENTS.md`; the issue; the two design sections; `tests/agent-name-branches.json`; `packages/hub/src/hookmap.ts`
(`mapRequest`, `payloadCaller`, `CODEX_COMMAND`), `adapter-facts.ts`, `socket-adapters.ts` (`widened`, `nameIn`,
`adapterIn`, `takesContext`), `core.ts` (`appendReading`, where `meta.paseo.lacks` and watch-only are read),
`answer-delivery.ts` (`meta.parent`); `packages/adapters/src/{facts,shipped,types}.ts` (`ADAPTERS`, `FOREIGN`, each
shipped adapter's caps); `adapters/{claude-code,codex,pi,paseo,cursor}.facts.json` (`mapping`, `events`,
`questionTools`, `providers`); `tests/acceptance/1689-hook-context/` for the house shape and the fake mechanism, and
`tests/acceptance/2975/helpers.mjs` for `events.read` over the socket.

## What the base does, branch by branch, and the shapes chosen (the implementer builds exactly this)

The fakes reuse the base's mechanism unchanged: `DEEP_HUB_TEST_FACTS` names a folder holding copies of the shipped
`claude-code`, `codex`, `pi` and `paseo` facts and, per fake, `<fake>.facts.json` (a shipped agent's facts, copied
from `adapters/` when the test runs, with `agent` renamed) and `<fake>.parts.mjs` re-exporting
`fixtures/<fake>.parts.mjs`, which copies that shipped adapter's parts (`shipped().get(...)` without `facts` and
`mapHook`). Because the facts and parts are copied at run time, a fake carries whatever fact or part the
implementation adds to the agent it copies.

| Fake | Facts | Parts |
|---|---|---|
| `tarnvessel` | Codex's | Codex's |
| `morquill` | Claude Code's | Claude Code's |
| `ulbrenna` | paseo's | paseo's |

1. **`name === 'codex'` at ~354, `CODEX_COMMAND`** (#1022): a UserPromptSubmit whose prompt starts with one of Codex's
   own slash commands is no prompt: a reading `the slash command /x`, moment `SlashCommand`, no `user.ask`. The list
   is per agent data and no existing fact or cap holds it. **Shape: a new fact, `slashCommands`, in
   `codex.facts.json`: `{ "readBy": "...", "commands": ["/compact", "/review", ...] }`, the list `CODEX_COMMAND` holds
   today, word for word; the facts schema gains it as an optional field; the hub reads `slashCommands.commands` of the
   adapter the hook maps through (`registry().get(name).facts`) and matches a prompt that is one of them, alone or
   followed by whitespace.** No other shipped facts file holds it, so Claude Code, pi and paseo keep recording such a
   prompt as a `user.ask`. Test 1.
2. **`name === 'codex'` at ~526, questions on `tool.before`** (#39): a PreToolUse of a `questionTools` tool also
   records a `permission.request` `{kind: 'question', tool}`. Claude Code lists `AskUserQuestion` in the same fact but
   its question comes by PermissionRequest, so `questionTools.tools` alone can't decide; no cap says it either.
   **Shape: a new field in the existing fact, `questionTools.hook`: the agent's own hook a question tool fires.
   `codex.facts.json` says `"PreToolUse"`, `claude-code.facts.json` `"PermissionRequest"`; pi and paseo (no tools) omit
   it. The hub records the question request at `tool.before` when the facts' `questionTools.hook` is the hook's
   own event name (`request.event`) and the tool is listed.** Test 2.
3. **`name === 'paseo'` at ~270**: `meta.paseo` (provider, bind, request fields), and a provider the facts don't
   list makes the session watch-only with the reading that names what it lacks (#55); a listed plugin provider's mode
   read (#3429). **Shape: the existing fact `providers`; the hub runs this block for the adapter whose facts hold a
   `providers` object (`isObj(facts.providers)`), which only paseo's do.** No new fact. The reading's words may name
   the agent instead of `paseo`; the test reads only the provider and `watch-only`. Test 3.
4. **`name === 'pi'` at ~269, `payload.parent`**: every hook carrying `parent` sets `meta.parent`, which answer
   delivery reads to place the parent's answers. **Shape: the existing mapping fact: the hub sets `meta.parent` from
   the payload field a mapping entry of the adapter's facts maps to `data.parent` (pi's `session_start` maps
   `parent` to `parent`; no other shipped facts map one).** No new fact. Not driven here (see Gaps).
5. **`name === 'codex'` at ~465, SubagentStop**: a Codex SubagentStop is a child's stop, `child` = `agent_id` or
   `unknown`. Both Codex's and Claude Code's facts require `agent_id` in SubagentStop's payload and map it through
   `mapping.common.subagent`, so for every payload the facts accept the generic path already gives the same event
   (`child` = `agent_id`, outcome `finished`, cause `unknown`, `v` 5, no turn number). **Shape: delete the branch; no
   cap or fact.** Nothing a fake can tell apart on the base (see Gaps).
6. **`name === 'claude'` at ~246, `payloadCaller`**, **`said !== 'claude-code'`** and **`said === 'cursor'`** (#993):
   the payload's own fields name a foreign caller (Cursor's `cursor_version`, Grok's `~/.grok` transcript) for hooks
   that map through Claude Code's adapter. **Shape: the existing `FOREIGN` and `ADAPTERS`: the payload's caller is read
   for an adapter that some `FOREIGN` agent maps through (`[...FOREIGN].some((a) => ADAPTERS[a] === name)`); a caller
   that is that adapter's own agent (`said` equal to the adapter's facts' `agent`, `claude-code`) keeps the request's
   name; the reading names the field that said it, returned by `payloadCaller` beside the name (`{ agent, field }`).**
   No new fact. Not driven (see Gaps).
7. **`request.agent === 'claude'` at ~247**: the request's alias `claude` is read as `claude-code` in the caller
   reading. **Shape: the facts' `agent` of the adapter the hook maps through, when the request names the adapter
   itself (`request.agent === name`), else the request's name.** No new fact. Not driven (see Gaps).

## The world

A home under `/tmp/d1689m-*` (a socket path must fit in 104 bytes) with an empty `work` folder. The hub's environment
drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_`, `CURSOR_`,
`PASEO_` and `PI_` variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`. Hook lines go to the hub's socket as deep-hook
sends them (hello, line, acknowledgement, reply); Codex-faced sessions carry Codex's required `model`,
`permission_mode` and `turn_id`. The record is read back through `events.read` with the control token, polled until
the expected events appear or 10 s pass.

## The tests

1. **Slash commands**: Codex (control), `tarnvessel` and `morquill` each send SessionStart, a prompt
   `/compact keep the plan <token>` and a plain prompt. Codex's plain prompt is one `user.ask` and its `/compact` none;
   `tarnvessel` must be the same; `morquill`'s `/compact` is one `user.ask`, as Claude Code's is.
2. **Question tools**: Codex (control) and `tarnvessel` send a PreToolUse of `request_user_input`; `morquill` sends a
   PreToolUse of `AskUserQuestion`. Codex gets one `permission.request` `{kind: 'question', tool:
   'request_user_input'}` on its session; `tarnvessel` must get the same; `morquill` must get none.
3. **paseo providers**: paseo (control) and `ulbrenna` send `agent.turn.before` with the unlisted provider
   `zephyrine`, and `ulbrenna` once more with the listed `claude`. paseo is told once, in a `session.reading`, that
   its session on `zephyrine` is watch-only; `ulbrenna` must be told the same; its session on `claude` gets no
   watch-only reading.

## Run on the base (`b6f389210`)

Run in this worktree, Node 24.22.0, after `npm ci`, `npm run build --workspaces` and the cargo build (built without
`--locked`, the worktree parent's `.cargo/config.toml` refusing it, then `Cargo.lock` restored; the supervisor
helper built the same way). Each test fails at its fake's assertion; every control before it passed:

- Test 1: `tarnvessel`'s `/compact keep the plan c0de2a` is a `user.ask` (`[] expected`); Codex's was none.
- Test 2: `tarnvessel`'s `request_user_input` call has no question request (`['request_user_input'] expected`);
  Codex's has one.
- Test 3: `ulbrenna`'s session on `zephyrine` has no watch-only reading (`0 !== 1`); paseo's has one.

Wrong programs they catch once the hub reads the facts: the name test left in place (each at its fake); the slash
list applied to every agent (test 1 at `morquill`); questions caught at `tool.before` for every agent listing
`questionTools` (test 2 at `morquill`); every provider treated as unlisted (test 3 at the listed provider).

## Gaps

- **SubagentStop (~465)**: the base's branch and the generic path give the same event for every payload the facts
  accept, so no fake test can fail on the base; its removal is proven by the existing Codex subagent stop tests
  (`packages/hub/test/` suites over Codex `SubagentStop`, #39) staying green.
- **`payloadCaller` and its readings (~246, ~247, `said !== 'claude-code'`, `said === 'cursor'`)**: a fake can't be a
  `FOREIGN` agent nor be mapped through by one (both are fixed tables in `packages/adapters/src/facts.ts`), so a fake
  gets the base's behavior under the shape above and no test of it can fail on the base. Proven by the #993 caller
  tests (`packages/hub/test/` caller readings, Cursor and Grok payloads) staying green.
- **pi's `parent` (~269)**: `meta.parent` is read only when answer delivery places a parent's answers, which needs a
  pi-shaped child session with an open ask; not reached in this bounded run. A fake with pi's facts would fail on the
  base, but the observable needs an ask answered through the person surface. Proven by pi's subagent answer tests
  staying green; a redraft may add it.
- "Each moved family keeps its tests green" is by hand: the hub suites and `tests/acceptance/` folders for #1022,
  #39, #55, #3429 and #993.
