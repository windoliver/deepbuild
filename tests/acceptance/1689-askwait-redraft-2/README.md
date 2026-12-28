# Acceptance tests for #1689: the hub never branches on an agent's name (deep_ask wait family, blind redraft 2)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and the hub reads those
declarations, never an agent's name) and base commit `45f1c109b`, by a job that never saw an implementation, another
draft of this family, or the issue's comments. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files
hold no comments (the comment ratchet's ceiling for a new file is 0) apart from each timer's `// deadline:` marker, so
what they would say is here.

This suite covers one family of the issue's several, how long an unanswered deep_ask waits, and only AC2, so the pull
request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC2 | `#1689.a9974a50` | `ac2-ask-wait.test.mjs` (1, with a Codex and a Claude Code control) | fails at the fake's wait assertion, 40.5 s against Codex's 15.5 s (`BASE-FAILURE.txt`) |

The test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and
`cargo build -p deep-hook -p deep-evidence` (the hub runs deep-hook from `target/`; every hook and every session's deep
mcp is deep-hook from `target/`, as setup installs it):

```
node --test --test-concurrency=1 'tests/acceptance/1689-askwait-redraft-2/*.test.mjs'
```

`lane.json` runs the folder alone (`binary`): the test starts a real hub (`deep hub run`), which binds the OTLP port,
and runs deep-hook from `target/`. `ac2-ask-wait.test.mjs` is listed as slow: setup, then three deep_asks held for up
to 40 s.

## What was read

`AGENTS.md`; the issue's body; the two design sections (outline); `tests/agent-name-branches.json`;
`packages/hub/src/mcp-operations.ts` (`askWait`, `waitFor`, `bind`, `rebound`), `codex-settings.ts` (`codexRelations`,
`toolTimeoutS`, `installedCodex`, `recordedHome`, `recordEntries`), `claude-settings.ts` (`relations`, `ASK_WAIT_MS`),
`setup.ts` (`install`, `installCodex`), `setup-steps.ts` (`planned`), `server.ts` (`holdFor`, for what it doesn't
touch), `hub-control.ts` (how a deep mcp's parent is matched); `crates/deep-hook/src/actions.rs` (`deep-hook mcp`: its
parent, `ANSWER`, `answer_wait`) and `main.rs` / `tables.json` (an agent name passes through as given);
`tests/acceptance/1689-core/`, `1689-stop-hold/`, `1689-transcripts-redraft/` and `1689-transcripts-redraft-2/` (house
shape, `DEEP_HUB_TEST_FACTS` fakes); `tests/acceptance/2855/` (its world: stubs on `PATH`, `deep setup` against a
running hub, an agent stand-in that runs deep-hook and the deep mcp as one process's children; `fixtures/agent.mjs` is
copied from there).

## What the base does

`McpOperations.askWait(session)` decides how long deep_ask (and deep_wait, and deep_check's wait for a run) holds an
unanswered ask before it returns `status: waiting`:

- if the session's agent is named `codex` and Codex's setup is recorded, `codexRelations`' `deep_ask` relation:
  `tool_timeout_sec` under `[mcp_servers.deep]` in the `config.toml` of the home setup wrote in, less 5 s (0 under 10 s);
- any other name, Claude Code's: 40 s (`ASK_WAIT_MS`), or 0 when Claude Code's deep_ask relation doesn't hold.

So a fake registered through `DEEP_HUB_TEST_FACTS` with Codex's facts and parts waits Claude Code's 40 s, past the
tool_timeout_sec Codex would cut its call off at.

## The shape chosen

The wait reads the adapter the session's agent maps through, never its name: an adapter whose facts and parts are
Codex's (its MCP servers kept in `~/.codex/config.toml`, per `entries.mcp`, where `tool_timeout_sec` lives) waits by
`codexRelations`, any other by Claude Code's relation. Which fact or cap carries that is the implementer's; the test
binds only the behavior: same facts and parts, same wait, through the real hub.

## The world

A home under `/tmp/d1689w-*` (a Unix socket path must fit in 104 bytes). `PATH` starts with stubs: `codex` (prints the
newest version Codex's facts cover for `--version`, else exits 0), `claude`, `launchctl` and `systemctl` (exit 0). The
hub's environment drops this process's `DEEP_`, `NODE_TEST`, `NODE_OPTIONS`, `CLAUDE`, `XDG_`, `GIT_`, `GH_`, `GITHUB_`,
`ANTHROPIC_`, `OPENAI_`, `CODEX_`, `CURSOR_`, `PI_` and `MCP_` variables and sets `HOME`, `SHELL=/bin/sh`,
`DEEP_HUB_TEST_CONFIRM` and `DEEP_HUB_TEST_FACTS`, whose folder holds copies of the shipped `claude-code`, `codex`, `pi`
and `paseo` facts and the fake `corvanthe`: Codex's facts file with only `agent` renamed, and a `corvanthe.parts.mjs`
whose default export is Codex's shipped parts without `facts` and `mapHook` (`packages/adapters/dist/unchecked.js`).

The hub starts, then `deep setup` runs against it, as a person sets up with Codex and Claude Code installed; then
`tool_timeout_sec = 20` is put under the `[mcp_servers.deep]` setup wrote in `~/.codex/config.toml`.

Each session has its own agent stand-in (`fixtures/agent.mjs`), a Node process that runs each hook as
`deep-hook <agent> <event>` with the payload on stdin and its deep mcp as `deep-hook mcp`, the server setup registers
for both agents, so the hub binds both by that process. Codex and `corvanthe` sessions are alike in every way but the
name: a rollout under `~/.codex/sessions` with Codex's `session_meta`, Codex's hook payloads (`model`,
`permission_mode`, `turn_id`), the MCP client `codex-mcp-client` at initialize, the tool `mcp__deep__deep_ask`. The
Claude Code session has its transcript under `~/.claude/projects`, Claude Code's payloads, the client `claude-code`
and the tool `mcp__deepbuild__deep_ask`. Each: SessionStart, MCP initialize, UserPromptSubmit, PreToolUse for the
deep_ask call (its stamp), then the deep_ask `choice` call, timed from its write to its reply. Nobody answers.

The three sessions' hooks run one session after another, so the hub acknowledges each PreToolUse in time: on the
base, a PreToolUse deep-hook lets through late is spooled, and its replay stamps nothing, so the call binds to no
session. A deep_ask refused `unbound` is that setup fault, reported `BLOCKED`, never a wait.

## The test

The three asks then run at once. Each must return `status: waiting`. Codex's (control) must return between 13.5 s and 20 s
(its wait is 15 s, 5 s before tool_timeout_sec); Claude Code's (control) after 20 s (it waits 40 s); `corvanthe`'s as
Codex's, between 13.5 s and 20 s.

Wrong programs it catches: the wait still by name (the fake waits 40 s); every agent given Codex's wait (Claude Code's
returns at 15 s); Codex's wait ignoring tool_timeout_sec (Codex's control returns at 55 s or 40 s).

## Not covered

- deep_wait and deep_check's wait read the same `askWait`; only deep_ask is driven here.
- `tool_timeout_sec` under 10 s (deep_ask returns at once) is not driven.
- "Each moved family keeps its tests green" is by hand: the hub suites over deep_ask and Codex's relations
  (`packages/hub/test/`) and a recorded run of them on the change beside the merge base's.
