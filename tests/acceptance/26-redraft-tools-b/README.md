# #26.e335d28b, blind redraft b: the allowlist and no shell input

The criterion, quoted whole from issue #26 ("MCP server: ask, wait, open items, status and search"):

> Every tool is allowlisted, and none takes free-form shell input

Its ID is `e335d28b`, the first 8 hex of the SHA-256 of that text (trimmed, whitespace collapsed, the leading `- [ ] ` dropped). Every test name here starts with `#26.e335d28b (redraft b)`.

## Inputs

Written blind, from these only:

- the body of issue #26;
- `docs/technical-design.md` at the base: One hub per user, a tiny hook client, and extensions in-process (its deep mcp row), Privacy, Extension API (its MCP tools row), Building blocks, Socket roles and contract versions, and Threats, and what stops each one;
- the base commit `850a2d2bf1267211780180b489cc7612e5368b2b`, read only to learn how `deep mcp` and the hub are started and spoken to;
- suite 26's `README.md`, `helpers.ts` and `fixtures/`, whose agent stand-in, `agentWorld`, `listTools`, `callTool`, `Conn`, `designTools` and `propertyNames` these tests import.

No implementation diff, branch, pull request, implementer's note, other redraft or suite 26 test file was read.

## Run

```sh
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook
npx vitest run tests/acceptance/26-redraft-tools-b
npx tsc -p tests/acceptance/26-redraft-tools-b
```

On the shared Mac, under `scripts/lease` and `node scripts/throttle.mjs test --wait <min> --`. Each test starts a real hub (`deep hub run`) with its own HOME under `/tmp/dh26-*`, and an agent stand-in whose child is its `deep mcp`, through suite 26's `agentWorld`; `cleanup` stops them by PID.

## What the tests read, and why

"Allowlisted" is read from the design: the MCP tools row of Extension API names the `deep_*` tools, and Socket roles gives each `deep mcp` a credential scoped to its session and those tools. So the allowlist is the set of tool names that row names (suite 26's `designTools()`), and a tool off it is neither listed nor served.

1. **`deep mcp lists only tools the design names, each once, and deep mcp and the hub refuse any other name without running its shell line`.** The agent's `deep mcp` answers `tools/list`; every name must be one the design's row names, none twice, and the issue's own tools (`deep_ask`, `deep_wait`, `deep_open_item`, `deep_status`, `deep_search`) must be there, so an empty list fails. Then `deep_shell`, `deep_exec`, `deep_answer` and `shell` are called, each with a `command` holding a shell line that touches a marker file: through `tools/call` on `deep mcp`, and through `mcp.call` on a connection to the hub that said the `mcp` hello as the agent's `deep mcp` does (suite 16's socket). Each must be refused (a JSON-RPC error or a tool result with `isError` on `deep mcp`, an `error` line from the hub), while `deep_status` on the same hub connection is served, so the refusals aren't a dead connection. No marker may appear.
2. **`no tool takes a field named for a shell line, and a shell line in any text field of any tool runs nothing`.** From the same `tools/list`, no input property at any depth may be named `command`, `cmd`, `commandline`, `command_line`, `shell`, `shell_command`, `bash`, `sh`, `exec` or `argv` (the published schema is what an agent reads as the tool's input). Then every listed tool is called once for each of its free-text fields (every string leaf of its input schema that isn't an enum or a constant, nested ones included), with that field holding `touch <marker>; $(touch <marker>)` and every other field at its least value (null where nullable, the first enum value, `plain`, 1, false, one item in a required list). That line runs a `touch` whether a tool runs the field as a command line or splices it into one unquoted or in double quotes. All calls run at once through the agent's `deep mcp`, bound to its session as an agent's calls are. Every call must get a reply (a refusal is a reply), and once they are in, no marker may exist. The failure lists every offending field by tool and path.

Not read: what each tool does with its arguments, or whether a refusal has the shared error shape (criterion 7's), or a tool's descriptions. `deep_root_plan`'s `script` is a path on a host that the person, not the tool, runs after an authority ask (the design's MCP tools row), so the field names don't include `script`. `deep-actions`, the second server entry (#363), is outside #26 and not called.

## The planted twin

`twins.json` names one wrong program for `#26.e335d28b`: **`run-takes-shell-line`** (`twins/run-takes-shell-line/lines.json`). `deep_run`, an allowlisted tool, takes a nullable `command` in its schema (`packages/hub/src/tools.ts`), and the hub runs it with `/bin/sh -c` in the session's working folder in place of a named check (`packages/hub/src/mcp-operations.ts`, `runCheck`). The list stays on the allowlist, so test 1 passes on it; test 2 must fail, naming `deep_run takes command` and the marker `deep_run.command`.

## Records

- `BASE-RUN.txt`: both tests PASS on the base, after about 55 min waiting for a test grant. An earlier attempt was BLOCKED in setup, before deep-hook was built.
- `TWINS-RUN.txt`: the twin laid over the base in a separate tree and built there, run once by the coordinating job: test 1 passes, test 2 fails naming `deep_run takes command` and `deep_run.command: the shell line in this field ran`.

## Files

- `tools.test.ts`: the two tests.
- `helpers.ts`: the shell field names, the marker folder and shell line, and the sweep's free-text fields and least arguments.
- `twins.json`, `twins/run-takes-shell-line/lines.json`: the twin.
- `lane.json`: runs alone; `tools.test.ts` is slow.
- `tsconfig.json`: type-checks the folder as suite 26's does.
