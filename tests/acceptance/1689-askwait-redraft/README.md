# Blind redraft of #1689.a9974a50 for the deep_ask wait: an unanswered ask waits as long as the agent's tool timeout allows, by facts and parts alone

Written blind from issue #1689's body, the design sections it links ("One event log, with tables built from it" and
"Five ways in": adapters declare what they can do, and routes come from those flags, never from an agent's name),
AGENTS.md, and the repo at base commit `45f1c109b`, by a job that never saw an implementation. It read the sibling
suites `tests/acceptance/1689-core`, `1689-stop-hold`, `1689-transcripts-redraft`, `1689-transcripts-redraft-2` and
`1689-delivery-redraft2` at that commit for their harness, and copied `1689-delivery-redraft2/fixtures/agent.mjs` (the
stand-in agent process) as it is. Never edit these files; a dispute goes to this job's next blind redraft (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments beyond the wait ratchet's
`// deadline:` markers, so what they would say is here.

This suite covers one family of the issue's several, how long `deep_ask` (and `deep_wait`, and `deep_check`'s run
wait, which share it) waits before saying an unanswered ask is still waiting, and only AC2, so the pull request says
`Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC2 | `#1689.a9974a50` | `ac2-ask-wait.test.mjs` (1: a fake with Codex's facts and parts, with a Codex and a Claude Code control) | fails at the fake's first assertion (`BASE-FAILURE.txt`) |

The ID is computed in `helpers.mjs` at run time as `scripts/proof-change.mjs` computes it (SHA-256 of the criterion's
text, trimmed, white space collapsed, first 8 hex digits). The test's title and each assertion message start with it.

## What the base does

`packages/hub/src/mcp-operations.ts` `askWait`: a session whose agent is named `codex` waits `codexRelations`'
`deep_ask` `waitMs`, 5 s before the `tool_timeout_sec` Codex gives DeepBuild's MCP server under
`[mcp_servers.deep]` in Codex's `config.toml` (in the home Codex's setup record names), once Codex's setup is
recorded in the hub's root (`codex-hooks.json`). Every other agent waits Claude Code's 40 s (`ASK_WAIT_MS`), or none
when Claude Code's `deep_ask` relation is broken.

## The test

One real `deep hub run`, and three sessions through it, each asking an unanswered `deep_ask` (a choice with no
recommendation, so it waits for you) at the same time:

1. **Codex** (control): its unanswered `deep_ask` must reply `status: waiting` before its `tool_timeout_sec`, 20 s
   here, so 15 s in. A control that doesn't throws `BLOCKED`, never an assertion.
2. **Claude Code** (control): its unanswered `deep_ask` must not reply before those 20 s (it waits its own 40 s), and
   then say `waiting`: Codex's `config.toml` changes only an adapter that reads Codex's, and the test can tell the two
   waits apart.
3. **`quillmere`**, the fake: its unanswered `deep_ask` must reply before the 20 s `tool_timeout_sec`, as Codex's
   did, and say `waiting`.

"Before the tool_timeout_sec" is a race between the call's reply and a 20 s bound started as the `tools/call` line is
sent (a `// deadline:` bound: past it Codex itself cuts the call off). No clock difference is asserted. Codex's wait is
15 s, so a reply has 5 s of slack for the machine's load; Claude Code's is 40 s, 20 s past the bound.

## The fake, set up as Codex appears to the hub

- **Facts.** `DEEP_HUB_TEST_FACTS` names a folder holding every `adapters/*.facts.json` as this checkout has them, plus
  `quillmere.facts.json`, Codex's facts copied at run time with only `agent` renamed.
- **Parts.** `quillmere.parts.mjs` exports Codex's parts as the shipped adapter has them, read when the hub loads the
  file (`shipped().get('codex')` from `packages/adapters/dist/unchecked.js`, the package's public `./unchecked` entry,
  without its `facts` and `mapHook`): its caps, unsupported list, doctor, usage reading, route at start and permission
  reply. Copied rather than written out, so it declares whatever Codex declares on the base and on the change.
- **Name.** It holds neither "codex" nor "claude".
- **Installed as Codex's setup installs Codex.** The test writes what `deep setup`'s Codex step writes (no full setup
  runs: it would start a login service): `<root>/bin/deep-hook`, a link to `target/debug/deep-hook` (setup's fixed
  path); `~/.codex/hooks.json` with DeepBuild's entries for Codex's twelve hooks (`exec '<root>/bin/deep-hook' codex
  <event>`, Stop's timeout 2700 s); `~/.codex/config.toml` with `[mcp_servers.deep]`, its `command` and `args` as
  setup writes them plus `tool_timeout_sec = 20`, as you would set it; and the hub root's `codex-hooks.json`, setup's
  record of those entries, the home it wrote in and the server. `~` is the test's own home under `/tmp/dh1689w-*`
  (a Unix socket path must fit in 104 bytes).
- **Processes.** Each session is one stand-in process (`fixtures/agent.mjs`), the parent of every hook's deep-hook
  and of the session's one MCP server, as the agent's own process is; it decides nothing. Codex and `quillmere` run
  `<root>/bin/deep-hook codex <event>` and `<root>/bin/deep-hook quillmere <event>`, and their MCP server as Codex's
  config names it, `<root>/bin/deep-hook mcp`. Claude Code runs `target/debug/deep-hook claude-code <event>` and
  `target/debug/deep-hook mcp`.
- **Transcripts.** Codex and `quillmere` keep a rollout where Codex's facts put it:
  `~/.codex/sessions/YYYY/MM/DD/rollout-<time>-<id>.jsonl`, opening with a `session_meta` naming the newest version
  the facts cover; each prompt adds `task_started`, the user message and `user_message`. Claude Code keeps its
  transcript under `~/.claude/projects/<cwd, each non-alphanumeric as ->/<id>.jsonl`, a `user` entry per prompt.
- **Payloads and calls.** Each session sends `SessionStart`, a prompt, then `initialize` to its MCP server (client
  `codex-mcp-client`, `quillmere-mcp-client` or `claude-code`), a `PreToolUse` for `mcp__deep__deep_ask` (Claude
  Code: `mcp__deepbuild__deep_ask`) with the call's arguments, and the `tools/call`.

The hub's and every child's environment leaves out variables starting `DEEP_`, `CLAUDE`, `CODEX`, `OPENAI_`,
`ANTHROPIC_`, `MCP_`, `GIT_`, `XDG_` and `NODE_TEST`, so `MCP_TOOL_TIMEOUT` is unset and Claude Code's wait is its
40 s. No Claude Code setup is recorded. Every process the test starts is stopped by its PID, and the folder removed,
when the file ends.

## On the base

`BASE-FAILURE.txt`: the controls hold, and the test fails at the fake's first assertion: `quillmere`'s session is
named neither `codex` nor anything `askWait` reads Codex's timeout for, so it waits Claude Code's 40 s, past the
20 s bound.

Wrong programs it catches on a change: `askWait` keeping the name branch (the base); reading Codex's relation for
every agent (the Claude Code control is `BLOCKED`, so the change shows as not proven); taking the fake's wait from
Claude Code's relation because its parts lack a part only Codex's shipped adapter gains (fails as the base).

No twin: the test fails on the base at its assertion.

## Run

```sh
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook -p deep-evidence
node --test --test-concurrency=1 'tests/acceptance/1689-askwait-redraft/*.test.mjs'
```

Node 24 on macOS or Linux. A missing `packages/cli/dist/main.js`, `packages/adapters/dist/unchecked.js` or
`target/debug/deep-hook` throws `BLOCKED`. The test takes about 45 s: the Claude Code control waits out its 40 s.
`lane.json` runs the folder alone and lists it slow.

## Not covered

- `deep_wait` and `deep_check`'s run wait share `askWait`; only `deep_ask` is driven.
- A `tool_timeout_sec` under 10 s (deep_ask returns at once) and Codex's 60 s default are not driven.
- "Each moved family keeps its tests green" is by hand: the hub suites over `deep_ask` and `deep_wait`.
