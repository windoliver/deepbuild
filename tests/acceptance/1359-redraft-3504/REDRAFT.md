# Blind redraft of #1359's Node-path test under #3504

#1359's second criterion was amended on 2026-12-01 for #3504. It used to say that under a Homebrew Node whose `opt/<formula>` link runs the same Node, setup writes the `opt` path into the login service and both MCP entries, and the Node's own path elsewhere. Now the `opt` rule is the login service's alone: "Both MCP entries run `deep-hook mcp` and name no Node path". #3504's first criterion forbids a Node process started for DeepBuild's servers, and its scope has `deep setup` write deep-hook as the deep_* tools' server for Claude Code and for Codex. Each test of `tests/acceptance/1359/lasting-node.test.ts` requires the Claude Code entry and the Codex entry to start a Node (`/\/node$/`) at the `opt` path or the Node's own path, so on a program meeting #3504 all three fail on a right program. This folder redrafts the file from the amended criterion, #3504's body, and the base `8e21ad87c`.

The surfaces are the ones the original reads and the base writes: the login service definition through `serviceProgram()`, Claude Code's `~/.claude.json` `mcpServers.deepbuild` (`packages/hub/src/setup.ts`, the `deepbuild` key of `servers`), and Codex's `[mcp_servers.deep]` table in `~/.codex/config.toml` (`packages/hub/src/codex-settings.ts`, `MCP_SERVER = 'deep'`). An entry "runs `deep-hook mcp`" when its `command` is a program named `deep-hook` that exists and its `args` are exactly `["mcp"]`. It "names no Node path" when neither its command nor any argument is a path ending in `node` (or `node@<version>`), the Node setup ran under, its `opt` path, or the same file as any of them. Each failure names its entry: `~/.claude.json's mcpServers.deepbuild` or `Codex's ~/.codex/config.toml [mcp_servers.deep]`. The assertions are soft, so a run names every entry and the login service that fails, not only the first.

The original is not edited or deleted; a person approves the swap. Run with:

```
node node_modules/vitest/vitest.mjs run tests/acceptance/1359-redraft-3504/lasting-node.test.ts
```

It imports `tests/acceptance/1359/helpers.ts` unchanged, the names the original imports. `brew()` and `setUpUnder()` aren't exported there, so they are copied from the original file as they are. The original's `written()` is replaced by `claudeEntry()` and `codexEntry()`, which read the entry by its key rather than search for one that starts a Node.

#1359 is closed, so `node scripts/design-section.mjs --issue 1359` prints `BLOCKED #1359's linked sections: #1359 is not among the 1107 open issues read`; Dogfooding was read from `docs/technical-design.md`, and #3504's three linked sections from `--issue 3504`.

## What the redraft replaces

| Original (path › test) | Criterion | Why the old scene no longer holds | Replaced by |
|---|---|---|---|
| `1359/lasting-node.test.ts` › #1359.bb7ffee5 under a Homebrew Node whose opt link runs the same Node, the opt path in the login service and both MCP entries | #1359.137e92eb | It requires both MCP entries to start `<prefix>/opt/node/bin/node`. The amended criterion has them run `deep-hook mcp` and name no Node path, so a right program fails it | `lasting-node.test.ts` › #1359.137e92eb under a Homebrew Node whose opt link runs the same Node, the opt path in the login service, and both MCP entries run deep-hook mcp naming no Node path. The scene, the Homebrew layout and the login service's expected value (`opt`) are the original's; each entry must run deep-hook with `["mcp"]` and name neither this Node, the Cellar Node nor the `opt` path |
| `1359/lasting-node.test.ts` › #1359.bb7ffee5 under a Node outside Homebrew, the Node's own path | #1359.137e92eb | It requires both MCP entries to start this Node | `lasting-node.test.ts` › #1359.137e92eb under a Node outside Homebrew, the Node's own path in the login service, and both MCP entries run deep-hook mcp naming no Node path. The login service's expected value (this Node) is the original's |
| `1359/lasting-node.test.ts` › #1359.bb7ffee5 under a Homebrew Node whose opt link runs another version, the Node's own path | #1359.137e92eb | It requires both MCP entries to start the Cellar Node | `lasting-node.test.ts` › #1359.137e92eb under a Homebrew Node whose opt link runs another version, the Node's own path in the login service, and both MCP entries run deep-hook mcp naming no Node path. The login service's expected value (the Cellar Node) is the original's |

## Kept as they are

- Every test of the original file is carried, in its order, with its scene: the swap is by file, so once the redraft lands its original runs by hand only. Nothing of the login-service half changed: its scenes, programs and expected values are the original's.
- Staying where they are: the other ten files of `tests/acceptance/1359/`, `helpers.ts`, `fixtures/` and `README.md`. None asserts what the MCP entries run.

The ID is `#1359.137e92eb`, the amended criterion's text hashed by `scripts/proof-change.mjs`'s `criterionId`; this job wrote `#1359.bb7ffee5`, the original's. ID updated to the amended criterion's hash by the coordinator, owner-approved amendment 2026-12-01. Only the ID strings changed: no scene, assertion or expected value.

No twins here: `tests/acceptance/1359/` has no `twins.json`.

## Runs

None ran: this job ran no test, on the base or anywhere. It type-checked the folder only (`node node_modules/typescript/bin/tsc -p tests/acceptance/1359-redraft-3504/tsconfig.json`, exit 0, after `npm ci --ignore-scripts`), which proves nothing about the test.

| Run | Program | Expected | Result |
|---|---|---|---|
| `node node_modules/vitest/vitest.mjs run tests/acceptance/1359-redraft-3504/lasting-node.test.ts` | the base `8e21ad87c`, built (`npm run build --workspaces`, `cargo build --locked -p deep-hook`) | its three tests fail on the MCP half alone, each naming both `~/.claude.json's mcpServers.deepbuild` and `Codex's ~/.codex/config.toml [mcp_servers.deep]`: each runs Node (`lastingNode()` with `--expose-gc`, the CLI and `mcp`), not deep-hook; the login service holds in all three | `INCONCLUSIVE`: not run by this job |
| the same | a program meeting #3504 (setup writes deep-hook `mcp` as both entries) | its three tests pass | `INCONCLUSIVE`: not run by this job |
| `node node_modules/vitest/vitest.mjs run tests/acceptance/1359/lasting-node.test.ts` | a program meeting #3504 | fail on the MCP entries, which is why it is redrafted | `INCONCLUSIVE`: not run by this job |
