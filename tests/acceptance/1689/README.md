# Acceptance tests for #1689: the hub never branches on an agent's name (permission-prompt family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): "delivery and gates choose a route from those flags as
each session has shown them, never from an agent's name", `deep.registerAdapter` and `adapter.caps`) and base commit
`4743e9592`, by a job that never saw an implementation. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Node's test runner and built-ins only;
the `.mjs` files hold no comments (the comment ratchet's ceiling for a new file is 0), so what they would say is here.

This suite covers one family of the issue's several, the permission prompt, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | `ac1-planted.test.mjs` (2: a plant in `core.ts`, a plant in a new hub file) | both pass (the lint from #1891 already does this); proven by the planted twin `failure-omits-line` |
| AC2 | `#1689.a9974a50` | `ac2-permission.test.mjs` (2: a fake that answers permission, a fake that doesn't) | both fail at their assertion (the hub refuses a fake adapter's hook: `No adapter maps zorvanthic`) |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches with reasons is later work |

IDs are the first 8 hex of the SHA-256 of each criterion's text after `- [ ] `, trimmed, whitespace collapsed (as
`scripts/proof-change.mjs`'s `criterionId`). Each test's name starts with its ID and its AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689/*.test.mjs'
```

`lane.json` runs the folder alone: AC2 starts two real hubs (`deep hub run`), each binding the OTLP port, and drives
`deep inbox save` through the OS-confirmation stub. `ac2-permission.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body; the two design sections; `tests/agent-name-branches.test.mjs` and its list;
`packages/hub/src/{core,server,hub-shared,answer-delivery,hookmap,socket-adapters,adapter-facts,rule-load,inbox}.ts`
where the permission sites are; `packages/adapters/src/{facts,shipped,types,unchecked}.ts`; `packages/hub/test/hub.ts`
and `waiting-quiet.test.ts` (hook lines sent to the socket); `tests/acceptance/23/permissions/helpers.ts` (the saved
decision's path); `scripts/{twins-lint,proof-runs,lanes-lists,comment-ratchet}.mjs`; suites `1891/`, `1892/`, `1688/`
for the house shape.

## AC1: the lint, run as a person runs it

Each test runs `node --test tests/agent-name-branches.test.mjs` as a process over a scratch copy under the system temp
folder holding only `packages/hub/src` and every `tests/agent-name-branches*` file (the ratchet finds the hub through
its own file's location, so it reads the copy). It reads only the exit code and the output. In one test:

1. **The hub as it is**: the lint must exit 0. That is "lists every branch on an agent's name": every branch the hub
   has is in its allowlist.
2. **A planted branch**: the line `const zorvanthicRoute = (meta: { agent: string }) => meta.agent === 'codex';` is
   appended to `packages/hub/src/core.ts` (a file whose `meta.agent === 'codex'` branches the allowlist already holds,
   so the plant is one past its count) or written as line 1 of a new `packages/hub/src/zorvanthic-route.ts`. The lint
   must exit non-zero, and one line of its output must name `<file>:<line>` (the planted line's number, alone or last
   of a comma list) and the planted `meta.agent === 'codex'`.

## AC2: a fake adapter through the real hub

### The shapes chosen (the implementer builds exactly this)

The base has no way to register an adapter under a name of its own: `DEEP_HUB_TEST_FACTS` (in `socket-adapters.ts`
`widened()`) registers a facts file only under a shipped adapter's name, with that adapter's parts, and
`hookmap.ts` refuses any agent `ADAPTERS` doesn't list. The narrowest test-only widening of that same variable:

- **The folder** `DEEP_HUB_TEST_FACTS` names (only tests set it) may hold, beside `<x>.facts.json`, a file
  `<agent>.parts.mjs`, where `<agent>` is the `agent` field of a facts file in the folder that names no shipped
  adapter and no `ADAPTERS` key (here `zorvanthic` and `quorvelline`).
- **The parts file** is an ES module whose default export is an `AdapterParts` object as
  `packages/adapters/src/types.ts` declares it: `caps` (every `adapter.caps@1` flag), `unsupported`, `doctor()`, and
  optional parts such as `permissionReply(answer, request)`. No other file, variable, flag or format.
- **What the hub does**: registers `factsAdapter(facts, parts)` under `<agent>` in every registry that reads the folder
  (the event loop's `socket-adapters.ts`, the core's and parser's `adapter-facts.ts`), as it registers a shipped
  adapter's test facts. A hook request line whose `agent` is `<agent>` maps through that adapter (its name maps to
  itself, as `claude` does in `ADAPTERS`) and is recorded under `<agent>`. Its caps and parts answer for it wherever
  the moved family reads them: whether its PermissionRequest is held for an ask (`answerPermission`, at the base the
  agent-name list in `server.ts` `prompted()` and core's `PROMPTED`), and which adapter's `permissionReply` writes the
  reply (its own, at the base `registry().get(meta.agent === 'codex' ? 'codex' : 'claude')`).
- With no parts file, a facts file naming no shipped adapter still registers nothing, as at the base.

Each hub here gets a folder holding copies of the shipped `claude-code`, `codex`, `pi` and `paseo` facts (the
parser's warm-up reads every shipped adapter, and the controls below are real agents), plus two fakes:

- `zorvanthic`: Claude Code's facts with `agent` renamed, `fixtures/zorvanthic.parts.mjs`: Claude Code's caps
  (`answerPermission: true`) and a `permissionReply` that writes Claude Code's reply shape plus
  `answeredBy: 'zorvanthic'` and `decision`, so a reply written by a shipped adapter's part, picked by name, is told
  from its own.
- `quorvelline`: the same facts renamed, `fixtures/quorvelline.parts.mjs`: the same caps but `answerPermission: false`,
  and the same kind of `permissionReply`, so a hub that answers because a reply part exists, not because the cap says
  so, is caught.

### The world

A home under `/tmp/d1689-*` (a Unix socket path must fit in 104 bytes), with the ask settings setup drafts in
`.deepbuild/config.json` (no authority ask is raised without a deadline and default), `DEEP_HUB_TEST_CONFIRM` (the OS
confirming you), and a git repository `work` every session works in. The hub's environment drops this process's
`DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_` and billing variables. Hook lines go to the socket as deep-hook sends
them (`packages/hub/test/hub.ts`'s shape: hello, line, acknowledgement, reply).

**The saved decision**, made as a person makes it: a Claude Code session prompts for `npm run lint` with nothing saved
(answered with the empty reply), runs it (PostToolUse), `deep inbox` offers it back, and `deep inbox save <offer>`
saves it for the repo. Any step that doesn't happen is `BLOCKED`, not a failure of the criterion.

Each session then sends SessionStart, UserPromptSubmit, PreToolUse and PermissionRequest for the same `npm run lint`.

### The tests

1. **answerPermission true**: Claude Code's prompt (control) is held (`hold_until_ms` a number) and answered
   `{"hookSpecificOutput":{"hookEventName":"PermissionRequest","decision":{"behavior":"allow"}}}`, as at the base. The
   fake `zorvanthic`'s prompt must be acknowledged with no error, held (`hold_until_ms` a number) and answered, exit 0,
   with stdout exactly what its own part writes: that object plus `"answeredBy":"zorvanthic","decision":"allow"`.
2. **answerPermission false**: Claude Code's prompt (control) is answered allow; pi's (control, pi's caps) is not held
   (`hold_until_ms: null`) and gets the empty reply `{"v":1,"exit":0,"stdout":"","stderr":""}`, as at the base. The
   fake `quorvelline`'s must be acknowledged with no error, not held (`hold_until_ms: null`) and get that same empty
   reply, though the saved decision covers its call.

Not covered here: a deny's words (the base gives Codex's deny words by name, `meta.agent === 'codex' && decision ===
'deny'`, which no cap names yet), paseo's hold length (`permissionHold`) and in-paseo prompts, and the replayed
prompt that raises an ask (`PROMPTED` in `core.ts` on the spool's replay). "Each moved family keeps its tests green"
is by hand: the hub suites over the permission prompt (`packages/hub/test/` files that send PermissionRequest,
`tests/acceptance/23/permissions/`) and a recorded `node scripts/affected.mjs` run on the change beside the merge
base's, showing no new failure.

## Twins

`twins.json` names one for `#1689.00dadc56`, kept as its wrong lines in `twins/failure-omits-line/lines.json`, two
edits of `tests/agent-name-branches.test.mjs`: the lint's failure names a branch's file without its line
(`${file} ${says}` for `${file}:${lines} ${says}`), and its own planted-branch test expects that. The lint stays
green on the hub and still fails on a plant, so each AC1 test fails at its file-and-line assertion. Checked by hand at
the base (a scratch copy with the edits applied): both AC1 tests fail with `no line of the lint's failure names
packages/hub/src/core.ts:<n> ...`. If the change edits either line, the twin's lines need a blind redraft.

AC2's tests fail on the merge base at their assertion, so they need no twin. Wrong programs they are meant to catch,
for the mutation lane or a later twin written against the change's own lines: the reply part picked by name
(`registry().get(meta.agent === 'codex' ? 'codex' : 'claude')` left in place: test 1 fails on `answeredBy`), the
hold decided by a name list (`prompted()` keeping its list: the fake is not held), and the hold decided by
`permissionReply`'s presence instead of `answerPermission` (test 2 fails on `hold_until_ms`).

## At the base

`BASE-FAILURE.txt` holds two runs at the base (home folders as `~`, the checkout as `<checkout>`):

- **As the checkout is**: no `target/`, so no deep-hook; this job runs no cargo build. AC1's two tests pass; AC2's two
  stop `BLOCKED: the hub did not start: ... no deep-hook is built under <checkout>/target`.
- **With a deep-hook shim**, to see AC2 reach its assertions: a Node loader hook (`NODE_OPTIONS=--import`, a scratch
  file, not part of the suite) rewrote the one line of `packages/hub/dist/paths.js` that finds the repo, so the hub
  found a deep-hook built in another checkout; nothing else changed and deep-hook was never run. AC1 passes; both AC2
  tests fail for the expected reason: the controls hold (Claude Code held and answered allow, pi unheld with the empty
  reply), and the fake's hook is refused, `No adapter maps zorvanthic` (`quorvelline`), since the base registers no
  adapter under a name of its own.
