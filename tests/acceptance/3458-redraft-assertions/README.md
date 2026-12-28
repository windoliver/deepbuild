# Acceptance tests for #3458, redraft: four criteria, decided by assertions

Written blind from the issue, the design and the base commit `2d8281c90` (origin/main), with no fix in view. Every
check that decides a criterion is a vitest `expect` whose message names the server, tool or value; a thrown error
means only a setup that could not start (`BLOCKED: …`), and a call the hub acknowledged late is skipped as
`INCONCLUSIVE`, never passed.

Each file starts its own hub (`deep hub run`, HOME a temp folder), drives Claude Code's hooks through the real
`target/debug/deep-hook`, one long-lived process per session (`../321/fixtures/agent.mjs`), reads the record back with
`events.read` and answers with `deep inbox answer`. Transcripts carry the newest Claude Code version the facts list.
A `claude` stub that exits 1 is first on the hub's PATH, so a home's plugins are read from its files.

| File | Test | Criterion | Wrong program it fails on |
| --- | --- | --- | --- |
| `plugin.test.ts` | forgekit bundles forge: list recorded as `plugin:forgekit:forge`, update adding `delete_repo` held by one ask naming forgekit, no request to forge | `#3458.f3cd6d68` | The merge base: it lists no plugin's server, so the first `expect` (no list for `plugin:forgekit:forge`) fails |
| `connector.test.ts` | `claude.ai Linear` (source `claudeai`): `create_issue` held by one ask (connector, Claude account, can't be listed from this machine); runs after your yes; `update_issue` held again | `#3458.f7ea4c28` | A planted hold that settles the server for good: `update_issue` runs, failing the `expect` naming `update_issue`. The merge base lets `create_issue` run |
| `sources.test.ts` | `notes` (source `sdk`) held by an ask saying the host app registered it | `#3458.4aa10d72` | The merge base: the call runs with no ask |
| `sources.test.ts` | `ledger` (source `org-registry`) recorded as given in `tool.before`, held by an ask for a server with no list, not the host app's | `#3458.4aa10d72` | A planted adapter that reads an unlisted source as in-process: the record or the ask says otherwise, failing an `expect` naming `org-registry` |
| `names.test.ts` | a connector whose name holds U+202E, and one whose name holds `\x1b[8m`: the ask shows the bytes, never the raw character | `#3458.4e2252fa` | A planted ask that draws the name as given: the raw character is in the question, failing the `expect` naming the server |

## What the tests read

- **Payloads**: PreToolUse and PostToolUse carry `mcp_server: {name, source}`. A plugin's tool is
  `mcp__plugin_forgekit_forge__<tool>`, its server `plugin:forgekit:forge`, source `plugin`. A connector's tool is
  `mcp__claude_ai_<Name>__<tool>`, source `claudeai`.
- **The plugin**: `~/.claude/plugins/installed_plugins.json` (`forgekit@fixtures`, its `installPath`),
  `~/.claude/settings.json` `enabledPlugins`, and `.mcp.json` at the plugin's root naming #321's fake stdio server with
  `${CLAUDE_PLUGIN_ROOT}` in its args. An update installs version 1.1.0 in a new folder and points the registry there.
- **A list recorded**: after a session's start, an event other than `tool.*`, `ask.*` or `user.ask` whose data names
  `plugin:forgekit:forge` and each tool (the base records lists as `mcp.tools_listed`).
- **Held**: within 60 s an `ask.created` names the tool (its `question`), and deep-hook has not allowed the call. One
  ask: a second call of the same tool, once its `tool.before` is recorded, raises no second ask within 5 s.
- **Recorded as given**: the call's `tool.before` (`data.call` is the `tool_use_id`) holds the source under a field
  whose name has `source` in it.
- **Your yes**: the ask's option with `decision: "allow"`, through `deep inbox answer ask:<id> <option>` with the
  hub's `DEEP_HUB_TEST_CONFIRM` stub.
- **Ask wording**: a connector's ask matches `connector`, `Claude account`, `list` and `this machine`; an `sdk`
  server's matches `host app`; the unlisted source's matches `list` and neither `host app` nor `in-process`. Bytes
  shown: `‮` (or `U+202E`) and `\x1b` (or `\u001b`, `\033`, `U+001B`), as #1505 shows a description's.

Run with no other suite beside it (`lane.json`). Not run when written: no run slot.
