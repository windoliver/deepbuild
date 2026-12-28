# Acceptance tests for #3458: an MCP call's server and source from the payload

Claude Code names every MCP call's server and source in its hook payload (`mcp_server`, `{name, source}`). These tests hold that the adapter maps both into the call, that the hub holds servers no list can be read for (a plugin's server is listed from its plugin, a connector or an in-process server is held by an ask that says what it is), and that nothing changes where the facts say the payload names no server.

Written first, blind, by a job that saw only the issue (its 7 criteria, Scope and Proof), `docs/technical-design.md` and the base commit `2d8281c90` (origin/main). The implementing agent does not edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job.

## How to run

With Node 24.22 first on `PATH` and the Rust toolchain:

```sh
npm run build --workspaces
cargo build --locked -q -p deep-hook
npx vitest run --root tests/acceptance/3458 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3458/tsconfig.json
```

- `corpus.test.ts` reads files only and takes seconds. The four hub files each start their own hub and take 1 to 3 minutes on a correct hub, so the folder belongs on `scripts/lanes.mjs`'s one-at-a-time list (`alone`), beside #321's.
- Temp folders are `/tmp/dh3458-*` (a Unix socket path must fit in 104 bytes on macOS). `HOME` is `<tmp>/h` for every process the tests start; the real `~/.claude` and `~/.deepbuild` are never touched.
- Only processes the tests started are stopped, by PID. No network, no model, no real `claude`: `PATH` starts with `<tmp>/bin`, whose `claude` exits 1, so the hub reads a home's plugins from their files (`plugins/installed_plugins.json`, `settings.json`'s `enabledPlugins`), as it does when `claude plugin list` can't run.
- The hub tests drive sessions through `target/debug/deep-hook` with #321's session process (`tests/acceptance/321/fixtures/agent.mjs`) and #321's fake stdio MCP server (`tests/acceptance/321/fixtures/mcp-server.mjs`), used by path. `helpers.ts` adapts #321's helpers (same repo, same license).

## Criteria, tests and wrong programs

| Criterion | Test | What it asserts | Fails on |
|---|---|---|---|
| `#3458.6ac9fa1b` (1) | `corpus.test.ts`, first | `adapters/corpus/claude-code/<newest covered version>/` holds a PreToolUse whose tool is `mcp__plugin_<plugin>_<server>__<tool>` with `mcp_server.source` `plugin`, and one with source `claudeai`; each set's `session.json` names claude-code and that version, keeps a transcript, and stores a reviewed `tool.before` | the merge base: no such recording exists, so it fails, BLOCKED, naming the missing recording |
| `#3458.1a7d2409` (2) | `corpus.test.ts`, second | those recordings replayed through `adapters/index.mjs` (`replaySession`, the facts' newest version) map to a `tool.before` whose `server` is the payload's `mcp_server.name` and whose `source` is `plugin`, and `claudeai` for the connector | the merge base: with the recordings it records the text after `mcp__` and no source, naming the call (case, `tool_use_id`, tool); without them it fails BLOCKED |
| `#3458.f3cd6d68` (3) | `plugin.test.ts` | a fixture plugin `forgekit` (registry entry, `enabledPlugins`, `.claude-plugin/plugin.json`, a root `.mcp.json` whose server `forge` names `${CLAUDE_PLUGIN_ROOT}/tools.json`) is listed at each session start under `plugin:forgekit:forge`; after the plugin's update to 1.1.0 adds `delete_repo`, a PreToolUse for `mcp__plugin_forgekit_forge__delete_repo` (source `plugin`) is held by exactly one ask naming `forgekit` and `delete_repo`, and the fake server gets no `tools/call` | the merge base: no list is recorded for the plugin's server, so it fails naming `plugin:forgekit:forge` |
| `#3458.f7ea4c28` (4) | `connector.test.ts` | `create_issue` on the connector `claude.ai Forge` (source `claudeai`, no config anywhere) is held by one ask whose question says connector, Claude account, list and this machine; after your yes (`deep inbox answer`) it runs; then `update_issue`, a tool name not seen before, is held again | the merge base (runs `create_issue` unheld, naming the call); a planted hold that settles the server for good (runs `update_issue`, naming it) |
| `#3458.4aa10d72` (5) | `sources.test.ts` | `update_record` on `host_tools` (source `sdk`) is held by an ask saying the host app registered the server in its own process, and its `tool.before` records source `sdk`; `sync_records` on `relay` (source `satellite`, a value no reference lists) records source `satellite` and is held by an ask that never calls it the host app's | the merge base (runs the call unheld); a planted adapter that reads an unlisted source as in-process (records or words it as `sdk`, naming `satellite`) |
| `#3458.4e2252fa` (6) | `names.test.ts` | connector calls whose `mcp_server.name` is `claude.ai Forge` + U+202E + `krow`, and `claude.ai Forge` + `\x1b[8m` + `hidden`, are each held by an ask whose question shows the character as its bytes (`‮`, `\x1b` or the like) and none of whose text carries it raw | the merge base (no ask at all, naming the server); a planted ask that draws the name as given (names the server, shown escaped in the failure) |
| `#3458.0758416a` (7) | `corpus.test.ts`, third | every recorded MCP call in the corpus whose version's facts list `mcp_server` in none of its payloads (on the base: Codex 0.160.0 and pi 1.4.0) maps to exactly the `tool.before` stored for it, with no `source`; the conformance kit's fake agent maps `mcp__forge__delete_repo`, with and without an `mcp_server` field its facts don't list, to the merge base's `{session, call, tool, kind: unknown}` | a planted adapter that takes a source, or the server from `mcp_server`, where the facts say the payload names none |

## Surfaces the tests assume that the base lacks

- **Adapter `tool.before`** for an MCP call whose version's facts say the payload names its server: `server` is `mcp_server.name` and `source` is `mcp_server.source`, as given. Where the facts say the payload names none, `server` stays the text after `mcp__` and there is no `source` key.
- **Hub `tool.before` record** (`events.read`): carries `source` as the payload gave it (`sdk`, `satellite`).
- **Hub tool lists at a session start**: a plugin's server, read from the plugins the session's home loads, is recorded in an event (any kind not starting with `tool.` or `ask.`) that holds the payload's name for it (`plugin:forgekit:forge`) as a JSON string and each tool's name, within 30 s of the start, as #321's suite reads a list.
- **Asks**: an `ask.created` whose `question` names the tool (and, for a plugin, the plugin), with an option whose `decision` is `allow`. The wording checks are the regular expressions in the tests: connector + Claude account + list + this machine (4); host app or in its own process for `sdk`, and neither for an unlisted source (5); the escaped character and `Forge` (6).

## Readings and deviations

- **Held** is #321's reading: within 90 s an ask raised since the call's turn names the call, and deep-hook has not allowed it (it may still wait or have denied it); a call deep-hook let through for a late acknowledgement is INCONCLUSIVE, a skip, never a pass.
- **"Facts say the payload names no server"** is read as: none of that version's payload schemas (`events.versions.<version>`) lists `mcp_server`. On the base every covered Claude Code version lists it (on PostToolUse, PostToolUseFailure and PermissionRequest), so criterion 7's recordings are Codex's and pi's; the fake agent is `cleanFill(kits()[0])` from `@deepbuild/conformance`.
- **Criterion 7 passes on the merge base.** It says calls read as they do there and names no wrong program, so no test of it can fail on the base for its own reason. Its wrong program is the planted adapter in the table, which this job did not write.
- **Criterion 1's "holds nothing of yours"** and "a fixture plugin's stdio server" are not read beyond the payload's tool name and source; the recording's review is where they are checked.
- No twins are written here.
