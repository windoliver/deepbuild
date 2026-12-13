# Acceptance tests for #1689: the hub never branches on an agent's name (Codex config family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and nothing in the hub
branches on an agent's name) and base commit `2d2c300ce`, by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several: the three branches that read Codex's own config files by the
session's agent name. It covers AC2 for them and gives AC3 this family's must-keep judgement, so the pull request says
`Part of #1689`.

| Branch at the base | What it does | Test |
|---|---|---|
| `packages/hub/src/server.ts` `holdFor`: `if (meta.agent === 'codex')` | a Codex stop that did work (or with an open ask) is held until 5 s before the timeout of the Stop entry setup installed in Codex's `hooks.json` (`stopTimeoutS`), not by Claude Code's stop-hold relation | `ac2-stop-bound.test.mjs` |
| `packages/hub/src/mcp-operations.ts` `askWait`: `sessions.get(session)?.agent === 'codex'` | `deep_ask` and `deep_wait` wait `codexRelations`' `deep_ask` `waitMs`: 5 s before the `tool_timeout_sec` Codex's `config.toml` gives DeepBuild's MCP server, not Claude Code's 40 s | `ac2-ask-wait.test.mjs` |
| `packages/hub/src/core.ts` `startReply`: `if (meta.agent === 'codex') void this.readCodexTrust(meta.cwd)` | a Codex session's start has Codex's hook list (`codex app-server`, `hooks/list` for the session's folder, under the home setup wrote in) read and kept as the entries' trust | `ac2-trust-read.test.mjs` |

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC2 | `#1689.a9974a50` | the three above, one each | each fails at the fake's assertion; see `BASE-FAILURE.txt` |
| AC3 | `#1689.4556b56f` | none: no branch of the three is judged must-keep (below) | - |

The ID is the first 8 hex of the SHA-256 of the criterion's text after `- [ ] `, trimmed, whitespace collapsed (as
`scripts/proof-change.mjs`'s `criterionId`). Each test's name starts with it and its AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-codexconfig/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port and its
socket under its own home. Every test file is listed as slow.

## What was read

`AGENTS.md`; the issue's body; the two design sections; `tests/agent-name-branches.json`; at the base,
`packages/hub/src/server.ts` (`holdFor`, `stopHold`, `STOP_HOLD`), `mcp-operations.ts` (`askWait`, `waitFor`),
`core.ts` (`startReply`, `readCodexTrust`), `session-flags.ts` (`reach`, its own `readCodexTrust` call),
`codex-settings.ts` (`recordEntries`, `recordedIn`, `stopTimeoutS`, `codexRelations`, `toolTimeoutS`, `saveTrust`,
`hookList`, `readTrust`), `claude-settings.ts` (`relations`, `STOP_HOLD_MS`, `ASK_WAIT_MS`, `HOLD_MARGIN_MS`),
`hub-shared.ts` (`hubConfig`); `packages/adapters/src/{types,shipped}.ts`; the `entries`, `hookTimeouts` and top-level
keys of `adapters/{codex,claude-code,pi,paseo}.facts.json`; the sibling suites `tests/acceptance/1689-core/`,
`1689-stop-hold/`, `1689-paseo-rest-2/`, `1689-codexstop/` and `1689-delivery-redraft/` (the stand-in process and the
Codex-shaped session this suite copies).

## The shape the tests ask for

Each of the three behaviors is reached from the adapter the session's hooks map through (`adapterOf(meta.agent)` for
the hook, the session's recorded agent for `deep_ask`), never from the agent's name. The tests do not pick between a
cap, a fact or a part: the fake declares Codex's facts and Codex's parts whole, so whichever of the three the change
reads, the fake declares it as Codex does. What the fake does not share with Codex is its name, and the base reads only
the name. What each behavior reads stays Codex's own: Codex's `hooks.json` and `config.toml` in the home setup recorded
in `<root>/codex-hooks.json`, and Codex's `codex` program on the hub's PATH.

## Must keep (for AC3's allowlist)

None of the three. Each decides what an adapter's facts or parts can say:

- The stop's bound is the timeout of the agent's own installed Stop entry. Codex's facts already carry
  `hookTimeouts.perHook.Stop` (the default the base falls back to), and which file holds the installed entry is the
  settings-install part of Codex's adapter. An adapter that names neither falls to the stop-hold relation.
- The `deep_ask` wait is 5 s before the tool timeout the agent gives DeepBuild's MCP server. Codex's facts already name
  that server's file (`entries.mcp.file`, `~/.codex/config.toml`); the `tool_timeout_sec` key in it is Codex's own and
  belongs with that fact or in Codex's parts.
- The trust read: the design says a flag counts only once "our hook is trusted wherever the agent asks for trust".
  Whether an agent asks for trust of its hooks, and how its list is read (`codex app-server`, `hooks/list`), is a
  property of the agent, so it belongs in its facts or parts, not in a name test in the core.

## The fake

| Fake | Facts | Parts |
|---|---|---|
| `varnholt` | Codex's, `agent` renamed | Codex's (`shipped().get('codex')` without `facts` and `mapHook`, from `packages/adapters/dist/unchecked.js`) |

The facts folder (`DEEP_HUB_TEST_FACTS`) also holds copies of the shipped `claude-code`, `codex`, `pi` and `paseo`
facts, and a one-line module re-exporting `fixtures/varnholt.parts.mjs` by its file URL. The fake declares nothing
new, so it registers on the base and after the change alike.

## The world

A home under `/tmp/d1689c-*` (a Unix socket path must fit in 104 bytes) holding `.deepbuild/config.json` (the ask
settings setup drafts) and Codex installed as setup leaves it, written by hand so no setup or real Codex runs:

- `<root>/codex-hooks.json`, setup's record: the Stop entry `exec '<checkout>/target/debug/deep-hook' codex Stop` (the built deep-hook, so setup's entry is runnable and the session is not watch-only) with a
  `timeout` of 40 s, `home` `<home>/.codex`, and the MCP server;
- `<home>/.codex/hooks.json` holding that same entry, byte for byte as recorded;
- `<home>/.codex/config.toml` with `[mcp_servers.deep]`, `tool_timeout_sec = 15`.

A stand-in `codex` program (`fixtures/codex.mjs`, behind a two-line shell script first on the hub's PATH) answers
`--version` with the newest version Codex's facts list, and `app-server` as Codex's app server answers `initialize` and
`hooks/list` (one trusted DeepBuild Stop entry); it appends each run's arguments, `CODEX_HOME` and each request to a
log the tests read. It stands where the real Codex would, a boundary the repo doesn't own. The hub's environment drops
this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_`, `CURSOR_`, `PASEO_`,
`PI_` and `MCP_` variables.

Each session works in its own git repository. Codex's rollout sits under `<home>/.codex/sessions/<y>/<m>/<d>/`, the
fake's under `<home>/.claude/projects/<cwd slug>/` (as `1689-delivery-redraft` and `1689-codexstop` placed it: the base
checks a non-Codex agent's transcript against that folder), each opening with a `session_meta` whose `cli_version` is
the newest of Codex's facts' `versions`. Hook lines go to the socket as deep-hook sends them.

## The tests

1. **`ac2-stop-bound`**: Codex (control), then `varnholt`, each start, take a prompt, run `ls` (`PreToolUse`,
   `PostToolUse`) and stop. Each stop's acknowledgement must hold it until exactly 35 s (the 40 s entry less the 5 s
   margin) past the moment the hub took it: `hold_until_ms` at least 35 s past when the line was sent and at most 35 s
   past when the acknowledgement arrived, so no clock tolerance is read.
2. **`ac2-ask-wait`**: Codex (control), then `varnholt`, each start with a stand-in process as the agent (the process
   its hooks name, which opens the deep tools connection), take a prompt, fire the `PreToolUse` of `deep_ask` and call
   `deep_ask` with a choice nobody answers. Each must return `status: waiting` within 25 s (a deadline: Codex's 15 s
   `tool_timeout_sec` leaves 10 s; Claude Code's wait is 40 s). A call refused `unbound` (its hello came before the
   core established the session) is called again on a new connection for up to 30 s, as the sibling suite does.
3. **`ac2-trust-read`**: Claude Code (control), Codex (control) and `varnholt` each start. Within 15 s Codex's hook
   list must have been asked for Codex's folder and for the fake's, each under `CODEX_HOME` `<home>/.codex`, and never
   for Claude Code's folder. (The hub also reads the list once for its own home, since Codex is installed; that run
   names neither session's folder.)

## At the base

See `BASE-FAILURE.txt`. Each test fails at its fake's assertion, after its controls pass:

1. the fake's stop falls to Claude Code's path (no Claude Code entry installed: the stop-hold relation's default 600 s,
   capped at 60 s), held 60 s, not 35 s;
2. the fake's `deep_ask` waits Claude Code's 40 s, still open at the 25 s deadline;
3. no hook list is read for the fake's folder.

No twin: every test fails on the merge base at its assertion. Wrong programs each catches on the change: the name test
left in place (each fake assertion); the bound read from Claude Code's relation or the default `STOP_HOLD_MS` (test 1);
the wait taken from Claude Code's relation (test 2); the trust read for every agent (test 3 at Claude Code's control).

## Not covered

- The Codex stop hold's other arm, a stop with an open ask and no work: when the core's word of an open ask reaches the
  hub's loop is not shown at the socket (as `1689-stop-hold` found).
- `deep_wait`'s use of the same `askWait`: `deep_ask` reaches the same line first.
- The `deep_ask` relation's broken arm (`tool_timeout_sec` under 10, `waitMs` 0): the same line, another value.
- "Each moved family keeps its tests green" is by hand: the hub suites over Codex's stop hold, `deep_ask` and trust
  (`packages/hub/test/` files naming `stopTimeoutS`, `codexRelations` or `saveTrust`) on the change beside the merge
  base's.
