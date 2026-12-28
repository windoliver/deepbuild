# Acceptance tests for #1689: the hub never branches on an agent's name (stop-hold family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `78ec768d5`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments (the comment ratchet's ceiling for
a new file is 0) beyond the wait ratchet's `// deadline:` markers, so what they would say is here.

This suite covers one family of the issue's several, the stop hold, and only AC2, so the pull request says
`Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC2 | `#1689.a9974a50` | `ac2-stop-hold.test.mjs` (2: a fake with pi's facts and caps, a fake with paseo's) | both expected to fail at the fake's hold assertion (not run here; see "At the base") |

The ID is the first 8 hex of the SHA-256 of the criterion's text after `- [ ] `, trimmed, whitespace collapsed (as
`scripts/proof-change.mjs`'s `criterionId`). Each test's name starts with it and its AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-stop-hold/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port.
`ac2-stop-hold.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body; the two design sections; `packages/hub/src/server.ts` (`hook`, `holdFor`, `paseoHook`,
`gated`, `prompted`, `stopHold`), `hub-shared.ts` (`HOLDS_NO_PROMPT`) and its use in `core.ts` (`promptDraft`),
`hookmap.ts` (`MOMENTS`, `mapRequest`), `socket-adapters.ts` and `adapter-facts.ts` (`widened`: how
`DEEP_HUB_TEST_FACTS` registers a fake with its `<agent>.parts.mjs`), `claude-settings.ts` (`relations`),
`codex-settings.ts` (`stopTimeoutS`), `rule-drafts.ts` (`mayBreakForm`), `stop-judging.ts` (`stopRule`);
`packages/adapters/src/{types,shipped,facts,index,unchecked}.ts`; `adapters/{claude-code,codex,pi,paseo}.facts.json`;
`packages/pi/src/index.ts` and `packages/paseo/server/plugin.ts` (the payloads each sends); the earlier family's suite
`tests/acceptance/1689/` (its world and fake-adapter mechanism); `tests/acceptance/3430/canceled.test.ts`;
`scripts/{wait-ratchet,comment-ratchet,lanes}.mjs`.

## What the base does

At the base the hub decides a hook's hold by its agent's name:

- `hookmap.ts` turns an agent's own event names into the hub's moments (`SessionStart`, `UserPromptSubmit`,
  `PreToolUse`, `PostToolUse`, `Stop`, `SessionEnd`, `PermissionRequest`) by a table keyed on the agent's name
  (`MOMENTS`: pi's `session_start`, `input`, `tool_call`, `tool_result`, `agent_before_settle`, `session_shutdown`;
  paseo's `agent.turn.after`, `agent.permission.before`). Any other agent's events keep their own names.
- `server.ts` `holdFor`: pi's `SessionStart` and `UserPromptSubmit` are not held (pi takes no context from a hook);
  every other agent's are held for context. At `Stop`: paseo's is held whenever it isn't watch-only; pi's only after
  work (a tool call the hub saw run, or the core's word that the stop rule would read it as a claim), never for an open
  ask; Codex's after work or an open ask, bounded by Codex's installed Stop timeout; any other name (Claude Code, and
  every fake) by Claude Code's stop-hold relation, after work or an open ask, or a last message that may break a form
  rule.
- `core.ts`: `HOLDS_NO_PROMPT` (`pi`, `paseo`) makes the loop rule watch-only for those agents' sessions.

## AC2: a fake adapter through the real hub

### The shapes chosen (the implementer builds exactly this)

1. **The moment is a fact.** Each entry of a facts file's `mapping` whose event name is not the hub's moment carries
   the moment it is, as a field `moment` (one of `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`,
   `Stop`, `SessionEnd`, `PermissionRequest`): in `adapters/pi.facts.json`, `session_start` → `SessionStart`,
   `session_shutdown` → `SessionEnd`, `input` → `UserPromptSubmit`, `tool_call` → `PreToolUse`, `tool_result` →
   `PostToolUse`, `agent_before_settle` → `Stop`; in `adapters/paseo.facts.json`, `agent.turn.after` → `Stop`,
   `agent.permission.before` → `PermissionRequest`. The hook map reads the moment from the entry of the adapter the
   hook maps through; `MOMENTS` goes. The facts schema versions those files name gain the optional field.
2. **Two new caps**, in a new `adapter.caps@3` (the @2 flags plus these two, every flag present); a caps object of @1
   or @2 reads both as false, so an adapter that declares neither is held as Claude Code is:
   - `promptUnheld`: no hook holds the session's start or its prompt. The hub takes no hold at `SessionStart` or
     `UserPromptSubmit` (its words reach the agent another way), and the loop rule is watch-only for its sessions (what
     `HOLDS_NO_PROMPT` says at the base). True for pi and paseo, false for Claude Code and Codex.
   - `stopNotifies`: the agent's turn-end hook is a notification it doesn't wait on. The hub holds every stop of such
     a session that isn't watch-only, worked or not, for its line and a send-back. True for paseo only.
3. **The existing cap `holdStop`** decides whether an open ask holds a stop: true (Claude Code, Codex) holds a stop
   after work or with an open ask; false with `stopNotifies` false (pi) holds it only after work.
4. `holdFor` and `HOLDS_NO_PROMPT` read these caps of the adapter the hook maps through (`adapterOf(meta.agent)`), never
   `meta.agent`. Nothing else: no other file, variable, flag or format.

Which installed Stop entry bounds a held stop (Claude Code's settings and its stop-hold relation, or Codex's
`hooks.json` and `stopTimeoutS`) is the settings-install family's, not this one's; see "Not covered".

### The fakes

Each hub gets a `DEEP_HUB_TEST_FACTS` folder holding copies of the shipped `claude-code`, `codex`, `pi` and `paseo`
facts (the parser's warm-up reads every shipped adapter, and the controls are real agents), plus two fakes, each a
shipped agent's facts file copied whole with only `agent` renamed, and a `<fake>.parts.mjs` whose caps and unsupported
lists are the shipped adapter's own, read when the hub loads the file (`shipped().get('<agent>')` from
`packages/adapters/dist/unchecked.js`, the package's public `./unchecked` entry), with a `doctor()` that lists nothing:

- `velmarook`: pi's facts and caps.
- `ostrevaine`: paseo's facts and caps.

The caps are copied rather than written out so the fake declares exactly what the shipped adapter declares on the base
and on the change: written out with the new flags, the base's registry would refuse them (`adapter.caps@2` lists no
other property) and the hub would stop before any assertion; written out without them, the fake would not declare
what pi or paseo declares on the change. The facts are copied at run time for the same reason (the `moment` fields).

### The world

A home under `/tmp/d1689s-*` (a Unix socket path must fit in 104 bytes), `.deepbuild/config.json` holding the ask
settings setup drafts (as the earlier family's world), and a git repository `work` every session works in. No setup
runs, so no Stop entry is installed for any agent. The hub's environment drops this process's `DEEP_`, `NODE_TEST`,
`CLAUDE`, `XDG_`, `GIT_` and billing variables (so `DEEP_HUB_TEST_SORTER` and `DEEP_HUB_TEST_STOP_HOLD_MS` are unset).
Hook lines go to the socket as deep-hook sends them (the hub's first line, the request, the acknowledgement, the
reply), with payloads shaped as each agent's sender shapes them: Claude Code's hook JSON; pi's package
(`hook_event_name`, `session_id`, `cwd`, then the event's fields); paseo's plugin (plus `provider: 'copilot'`, a
provider paseo's facts cover with `hooks: plugin`, `paseo_agent` and `bind`). A hook is read held when its
acknowledgement has no `error` and `hold_until_ms` is a number later than when the line was sent, unheld when
`hold_until_ms` is `null`. A stop expected held is read at its acknowledgement; every other hook waits for its reply.

### The tests

1. **pi's hold.** Controls first: Claude Code's `SessionStart` and `UserPromptSubmit` are held (this hub holds a
   start and a prompt for context). pi, then the fake `velmarook`, each in a session of its own: `session_start`
   unheld; `agent_before_settle` with no prompt and no tool call unheld; `input` unheld; `tool_call` and `tool_result`
   for a `read` of `package.json`; `agent_before_settle` held. The fake's every hook must be acknowledged with no error
   and get pi's holds.
2. **paseo's hold.** Controls: Claude Code's `Stop` after only a `SessionStart` (no prompt, no work, a last message
   no form rule reads) is unheld; paseo's `agent.turn.before` then `agent.turn.after` (`outcome: completed`) with no
   work is held. The fake `ostrevaine`'s same turn must be acknowledged with no error and held.

The stops with no work come before any prompt in their session so the core's stop rule has nothing to read as a claim
(a person's prompt could make the stop rule judge an answer turn, and the core's word of that reaches the hub's loop
at a time the socket doesn't show).

### At the base

Not run by this job (no build slot on this Mac): no `BASE-FAILURE.txt`. Expected, from the base's code:

1. The fake is registered (the earlier family's mechanism is in the base) and its hooks acknowledged. With no
   `MOMENTS` entry its events keep pi's names, so `holdFor` sees no `SessionStart`, `UserPromptSubmit` or `Stop`: its
   start, prompt and idle stop are unheld (as pi's), and its stop after work is unheld too, so the test fails at
   `had its stop after a tool call ran let go unheld, unlike pi's`.
2. The fake's `agent.turn.after` keeps its name, so it is no `Stop` and unheld: the test fails at `had its turn end
   with no work let go unheld, unlike paseo's`.

Wrong programs each catches on the change: the moment still keyed by name (both fail at the fake's stop); `holdFor`
reading the moment from facts but keeping its name branches (both fake stops fall to Claude Code's path: test 1's
start and prompt are held, test 2's idle stop unheld); `promptUnheld` ignored (test 1 fails at the fake's
`session_start`); `stopNotifies` ignored or read as `holdStop` false alone (test 2 fails at the fake's stop, or test 1
at the fake's idle stop).

No twin: both tests are expected to fail on the merge base at their assertion.

## Not covered (by hand, or another family)

- An open ask holding a stop (`holdStop`): opening an ask for a session needs a `deep_ask` call bound to that session's
  agent process, and when the core's word of the open ask reaches the hub's loop is not shown at the socket, so a test
  of it would race. By hand: a Claude Code or Codex session with an open ask has its no-work stop held; a pi session
  doesn't; a fake with each's caps likewise.
- The loop rule's watch-only reading for `promptUnheld` agents (`HOLDS_NO_PROMPT`): it needs another session to start
  more than 20 of this session's turns in 10 minutes.
- Codex's and Claude Code's holds as fakes: with no setup run they hold alike (after work, not without), and the base
  already sends any name it doesn't list down Claude Code's path, so a fake copying either passes on the base and
  would prove nothing here. They differ at the base by which installed Stop entry bounds the hold, and what a
  too-short one does (Claude Code's stop-hold relation makes its stops watch-only; Codex's hold ends 5 s before its
  entry's timeout): the settings-install family. They also differ by the form hold (`mayBreakForm`, Claude Code's path
  only, added in #345 beside a Codex path that predates it), which no cap names; left as it is.
- paseo's watch-only provider check and its owner relay (`paseoHook`), both by name: the delivery-routes family.
- "Each moved family keeps its tests green" is by hand: the hub suites over stop holds (`packages/hub/test/` files
  that send `Stop`, `agent_before_settle` or `agent.turn.after`) and a recorded `node scripts/affected.mjs` run on the
  change beside the merge base's, showing no new failure.
