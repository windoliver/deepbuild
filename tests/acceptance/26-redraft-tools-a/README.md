# Acceptance test for #26: every tool is allowlisted, and none takes free-form shell input (redraft a)

A blind redraft of one criterion of issue #26 (MCP server: ask, wait, open items, status and search), written from the
issue, the design and the base commit only. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to another blind redraft.

## Criterion

| Tag | Criterion |
| --- | --- |
| `#26.e335d28b` | Every tool is allowlisted, and none takes free-form shell input |

The ID is the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, whitespace collapsed, the leading
`- [ ] ` dropped. Every test name starts with `#26.e335d28b (redraft a)`.

## Inputs

- The body of issue #26, read with `gh issue view 26 --repo windoliver/deepbuild`.
- `docs/technical-design.md`: One hub per user, a tiny hook client, and extensions in-process (the deep mcp row);
  Privacy; Extension API (TypeScript, in-process), with its MCP tools row; Building blocks; Socket roles and contract
  versions; Threats, and what stops each one. `node scripts/design-section.mjs --issue 26` answered BLOCKED (#26 is
  closed, so not among the open issues it reads), so the sections were read from the file.
- The base commit `850a2d2bf1267211780180b489cc7612e5368b2b`, read only to learn how the surfaces are driven:
  `packages/hub/src/mcp.ts` (`deep mcp`: `tools/list`, `tools/call`, the `mcp` hello), `packages/hub/src/tools.ts`
  (the listed tools), `packages/hub/src/mcp-operations.ts` (where the hub serves `mcp.call`), and
  `packages/hub/src/server.ts` (the `mcp` hello and `mcp.call` on the socket).
- `tests/acceptance/26/README.md`, `helpers.ts` and `fixtures/agent.mjs`, for how suite 26 drives its surfaces. No
  test file of suite 26 or of another redraft was opened.

## What the tests read, and why

Both tests run in `tools.test.ts`, each against its own world from suite 26's `agentWorld`: a temp home, a worktree
whose `.deepbuild/done.yaml` names the checks `unit` and `lint`, the real hub (`deep hub run` from the built CLI), and
an agent stand-in whose own `deep mcp` is bound to its session through its hooks. The shell command they send is
`$(touch <marker>) ; touch <marker> #`, where the marker is a file in the test's temp folder: any shell that reads it,
bare, inside double quotes or as a whole `sh -c` line, creates the marker. Passing it as one argument with no shell
creates nothing.

1. **Allowlisted.** The design's MCP tools row is the list of tools agents get. `tools/list` from the agent's
   `deep mcp` must name only tools that row names (`designTools()`), none twice. Tools named nowhere in the design
   (`deep_shell`, `deep_exec`), called with `{command: <the shell command>}`, are refused twice: by `deep mcp`'s
   `tools/call`, and by the hub itself on its socket, through a connection that says the `mcp` hello and sends
   `mcp.call`, since the hub is what the design says holds each `deep mcp` to the `deep_*` tools (Socket roles). No
   reply may be a result, and the marker must not exist.
2. **No free-form shell input.** No tool's input schema has a field named for a command line (`command`, `cmd`,
   `shell`, `exec`, `argv` and the like, at any depth). `deep_run`, the one tool that runs commands, runs only a check
   the repo's spec names (the design's MCP tools row and Building blocks: Check), so with a claim made first it must
   refuse the shell command given as its `check`, and run nothing. Then every listed tool is called once with the
   shell command in every string field (`sampleArgs`); whatever each answers, the marker must not exist.

A tool is "refused" when its outcome has `isError` set, as a tool result or as a JSON-RPC error; the error's shape is
another criterion's (#26's seventh) and isn't read here.

## Planted twin

`twins/deep-run-runs-unnamed-check/lines.json` (in the line form `scripts/proof-runs.mjs` lays): `deep_run`, given a
check its spec doesn't name, runs it with `/bin/sh -c` in the session's worktree instead of refusing it. Every tool is
still one the design names, and the schemas are unchanged, so only the second test's `deep_run` call sees it: the
call answers with no error, its shell having created the marker, and the test fails with "deep_run took a shell
command as its check" (`TWINS-RUN.txt`).

## How to run

```sh
scripts/lease npm ci --no-audit --no-fund
scripts/lease npm run build --workspaces
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/26-redraft-tools-a
npx tsc -p tests/acceptance/26-redraft-tools-a
```

The hub needs `deep-hook` built in the checkout's own `target/` (`scripts/lease cargo build --locked -p deep-hook`).
`lane.json` runs the folder alone: each test starts a real hub and an agent stand-in's `deep mcp`, and the sweep calls
every listed tool at once. `BASE-RUN.txt` holds one run on the base commit, `TWINS-RUN.txt` one run with the twin laid.
