# Dispute under #3504: `lasting-node.test.ts` (#1359.bb7ffee5)

#3504's first criterion: after `deep setup`, a session holds no Node process started for DeepBuild's servers, so setup
writes `<deep-hook> mcp` as the first MCP server entry, for Claude Code (`~/.claude.json`, `mcpServers.deepbuild`) and
for Codex (`[mcp_servers.deep]` in `config.toml`). This file asserts the opposite for both entries: under a Homebrew
Node, the `opt` path in the login service "and both MCP entries"; elsewhere "the Node's own path" in each. On the right
program the MCP entries name deep-hook, so every test fails at its MCP half before the login service half is judged
alone. Run on #3504's change (PR 4137), and on the same tree with main's `packages/hub/src/setup.ts`:

```
#3504's change:            3 failed (3)
  ~/.claude.json's DeepBuild MCP entry must start <prefix>/homebrew/opt/node/bin/node: expected undefined to be '<prefix>/homebrew/o…'
  expected undefined to be '~/.nvm/versions/node/v2…'
  expected undefined to be '<prefix>/homebrew/C…'
main's setup.ts, same tree: 3 passed (3)
```

The owner amended #1359's second criterion on 2026-12-01: the `opt` path (elsewhere the Node's own) is written into the
login service, and both MCP entries run `deep-hook mcp` and name no Node path. The blind redraft that runs in this
file's place is `tests/acceptance/1359-redraft-3504/`; the original stays as it is until the owner rules on the swap.

The redraft, run by the implementer on 2026-12-01, each once:

- On #3504's change (PR 4137, merged with main `8e21ad87c`): 3 passed (3).
- On the same tree with main's `setup.ts` and `codex-settings.ts`: 3 failed (3), 18 assertions, every one an MCP entry's,
  each naming it (`~/.claude.json's mcpServers.deepbuild must run deep-hook; it runs {"command":"<prefix>/homebrew/opt/node/bin/node",…`,
  and the same for `Codex's ~/.codex/config.toml [mcp_servers.deep]`); the login service half passed.

The redraft carries the amended criterion's ID, `#1359.137e92eb` (its text hashed by `criterionId` in
`scripts/proof-change.mjs`), in place of `#1359.bb7ffee5`: updated by the coordinator, owner-approved amendment
2026-12-01. `scripts/lanes-lists.mjs` swaps this file for the redraft and runs it by hand.
