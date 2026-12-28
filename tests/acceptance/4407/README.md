# Acceptance tests for #4407: deep mcp recovers from a blank or malformed hub line

Written first and blind, on December 2, 2026, at the base `5e58b7cfe` (origin/main), by a job that saw only issue
#4407, the design and the base commit. No other branch, worktree, pull request or stash was read. Per AGENTS.md, the
implementing agent doesn't edit these files. A dispute goes to a blind redraft by this job (design: Dogfooding).

## What was read

- The issue: its Scope, three acceptance criteria and Proof line. `AGENTS.md`. From `docs/technical-design.md`: Socket
  roles and contract versions (`node scripts/design-section.mjs --issue 4407`), Dogfooding, Wrong programs and Repo
  guards.
- At the base: `packages/hub/src/mcp.ts` (`Lines::push`, `Hub::connect` with its `handled` chain, `handle`, `fail`,
  `Hub::call`, `runMcp`), `packages/cli/src/main.ts` (the `mcp` entry), `packages/hub/src/paths.ts` (`hubAddress`,
  `installedRoot`), #3503's suite (its stand-in hub, the model for this one), #4034's (a twin named before its fix
  exists), and `scripts/proof-change.mjs` (`criterionId`), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`) and
  `scripts/wait-ratchet.mjs`.

## The surface under test

The real `deep mcp`: `node packages/cli/dist/main.js mcp`, one process per test, with its stdin, stdout and stderr
piped, and HOME in a `/tmp/dm4407-*` folder of the test's own. A stub hub of the test's own listens at
`<home>/.deepbuild/hub.sock`, the address `deep mcp` reads with no config. The stub greets each connection
(`{"v":1,"hello":"hub"}`), answers the hello with `{"v":1,"role":"mcp"}`, records each `mcp.call` with its connection,
and writes what the test hands it, byte for byte. It never closes a connection on its own before the test's last step.
The client side is newline-delimited JSON-RPC: `initialize`, then `tools/call` of `deep_wait` with `{ "n": <id> }`.

The assertions use only the lines `deep mcp` writes on stdout, its exit status and stderr, and the calls the stub saw.

## Criteria and tests

Each ID is `#4407.` and the first 8 hex digits of the SHA-256 of the criterion's text, trimmed, with white space
collapsed (`criterionId` in `scripts/proof-change.mjs`). Each test's name starts with its ID.

| ID | File | What it asserts | On the base |
|---|---|---|---|
| `#4407.f552e55d` (blank line) | `blank-line.test.ts` (1) | The stub answers one call with `\n` and then the reply, in one write. The client gets that reply as a success within 10 s, and the process then exits 0 with an empty stderr | FAIL: no answer in 10 s; stderr holds `SyntaxError: Unexpected end of JSON input` at `handle` |
| | `blank-line.test.ts` (2) | Two calls in flight; the stub writes the first reply, `\r\n`, then the second reply. Both reach the client within 10 s; exit 0, empty stderr | FAIL: the first reply arrives, the second never does; the same SyntaxError |
| `#4407.c5582e0a` (malformed line) | `malformed-line.test.ts` | Two calls in flight; the stub writes `{truncated\n` and keeps the connection open. Both calls are answered `isError: true` within 500 ms of that write. The next call reaches the stub on a new connection and its reply is delivered as a success; exit 0, empty stderr | FAIL: no answer in 500 ms; stderr holds `SyntaxError: Expected property name or '}' in JSON` |
| `#4407.8784e06b` (planted) | `planted.test.ts` | One process: a reply after `\n` is delivered, then a call in flight at `{truncated\n` fails within 500 ms, then the next call is answered over a new connection; exit 0, empty stderr | FAIL at the reply after the blank line |

## Readings where the issue leaves a choice

- **"Without timing out"**: the reply is given 10 s, far under the 55 s `ANSWER_MS` and loose for a loaded machine.
- **"Within 500 ms"**: from the moment the stub's write of the malformed line is flushed to both answers being read on
  the client's side. It is a bound on a wait for the answers, not a clock difference, and it is the criterion's own
  number. The suite runs alone for it (`lane.json`); it is not in the timed list, since the bound separates a prompt
  failure from a 55 s wait and a healthy run answers in a few ms (1 ms measured at load 128 when the stub dropped the
  connection instead).
- **"Resolves with an error"**: the `tools/call` answer has `result.isError === true`, as every unreachable hub is
  answered today. Its wording and code aren't checked.
- **"Zero unhandled rejections"**: `deep mcp` runs under Node's default, where an unhandled rejection is fatal and is
  printed. So the test asks for exit status 0 and an empty stderr, once the client's input has ended and the stub has
  dropped its connections (`deep mcp` exits when its hub socket closes). No listener or flag is added to the process.
- **"Reconnects to a healthy hub"**: the same stub, which goes on accepting; the next call must arrive on its next
  connection, after a fresh greeting and hello, and the stub's reply to it must reach the client as a success.
- **"Before or between valid JSON-RPC replies"**: `\n` before the first reply on a connection, and `\r\n` between two
  replies. A blank line inside the greeting isn't a reply and isn't tested.
- **"Existing `mcp` tests pass unchanged"**: `packages/hub/test/mcp-*.test.ts` are the tests beside the code; the
  implementer runs them, and the edit guard holds them unchanged. Nothing here wraps them.

## The planted wrong program

`twins.json` names `json-parse-unguarded` for all three criteria, and `twins/README.md` says what it breaks and where
each test fails on it. Its `lines.json` holds the fix's own lines, so the implementer writes it. The merge base is that
wrong program, and every test here was run on it.

## On the base

All four tests fail at their assertions (`BASE-FAILURE.txt`). The base doesn't hang silently: `handle()` rejects, Node
prints the SyntaxError as fatal, and the process then neither answers nor exits while its stdin is open. No call on it is
answered again.

A control, not kept, ran the same helpers on the base with no blank or malformed line: two replies in one write were
delivered, two calls in flight failed within 500 ms when the stub dropped the connection (the path `fail()` already
takes), the next call was answered over a second connection, and the process exited 0 with an empty stderr. So each
assertion can pass on a right program.

## Run them

With Node 24, from the repo root, after `npm ci` and `npm run build --workspaces` (the tests need only
`packages/cli/dist` and what it imports; no cargo build):

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/4407 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/4407/tsconfig.json
```

About 2 s on a right program; about 45 s on the base, where three tests wait out their 10 s. Each process and socket
is the test's own, stopped by its own handle; the `/tmp/dm4407-*` folders are removed after each file.
