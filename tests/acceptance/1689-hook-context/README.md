# Acceptance tests for #1689: the hub never branches on an agent's name (context-in-hook-replies family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and delivery chooses
a route from those flags, never from an agent's name) and base commit `78ec768d5`, by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments (the
comment ratchet's ceiling for a new file is 0) apart from each timer's `// deadline:` marker, so what they would say
is here.

This suite covers one family of the issue's several, context in hook replies, so the pull request says
`Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-hook-context.test.mjs` (2) | both fail at their assertion (a fake adapter that declares the context part gets no context: the hub reads the agent's name) |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches with reasons is later work |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-hook-context/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port.
`ac2-hook-context.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body; the two design sections; `tests/agent-name-branches.test.mjs` and its list;
`packages/hub/src/hook-replies.ts` (`agentReply`, `coreReplyLine`, `withWaits`), `server.ts` (`hook()`, where a
wait's context is posted `later`; `reply()`, where warn entries become PreToolUse `additionalContext`;
`extensionReply`, `gated`, `holdFor`, `rules`), `hookmap.ts` (how a hook line becomes `meta`: `MOMENTS`,
`payloadCaller`, the version read), `socket-adapters.ts` and `adapter-facts.ts` (`widened()`: `DEEP_HUB_TEST_FACTS`
and `<agent>.parts.mjs`), `process-versions.ts`, `waits.ts`, `guards.ts` (`writeHookTables`, `rewriteRules`),
`memory.ts` (`reaches`); `packages/adapters/src/{types,facts,shipped,unchecked}.ts`; `adapters/*.facts.json`
(`contextOutput`, which only Claude Code's facts hold) and `crates/deep-hook/default-rules.json`; the adapter facts
schemas' `agent` pattern; `tests/acceptance/1689/` (README, helpers, `ac2-permission.test.mjs`, fixtures) for the
house shape and the fake-adapter mechanism, and `tests/acceptance/1097/` for how a warn entry's words reach the agent.

## What the base does

Three places decide whether words go to the agent in its hook reply, each by name
(`agent !== 'claude-code' && agent !== 'claude'`):

- `server.ts` `reply()`: a warn-mode guard entry deep-hook matched gives Claude Code
  `{"hookSpecificOutput":{"hookEventName":"PreToolUse","additionalContext":"DeepBuild warns: <reason> <next step> (guard <name>)"}}`;
  every other agent gets the empty reply.
- `server.ts` `hook()`: a wait's context (an overrun's words) rides Claude Code's reply; any other agent's is posted
  `later`, for its next prompt.
- `hook-replies.ts` `agentReply`: the extensions' context is joined into Claude Code's reply; any other agent gets the
  guard entries' reply as it is.

So at the base a fake adapter registered through `DEEP_HUB_TEST_FACTS` with Claude Code's facts and parts (its
`contextReply` part among them) gets no context, unlike Claude Code; Cursor and Grok, whose hooks Claude Code's adapter
maps, get none either. The adapter contract already has the part that says an agent's hooks carry context to its
model: `contextReply(event, text)` (`types.ts`, #1296), which only Claude Code's parts have and `coreReplyLine` already
reads for the core's context.

## The shapes chosen (the implementer builds exactly this)

**The part that decides is the existing `contextReply`.** No new cap, fact, part, file or variable.

- An agent's hooks take words as context exactly when the agent is not `FOREIGN` (Cursor, Grok: the set
  `prompted()` already reads) and the adapter its hooks map through (`adapterOf(agent)`) has a `contextReply` part.
  That test replaces the name test at all three places above: the warn entry's `additionalContext` on PreToolUse, the
  wait context kept in the reply rather than posted `later`, and the extensions' context in `agentReply`.
- What the words look like is unchanged: the same `hookSpecificOutput` with `hookEventName` the hook's event and the
  words in `additionalContext`, as each place writes it at the base. An agent that takes no context is answered as
  at the base: the warn words left out (the empty reply), the wait context posted `later`, the extensions' context
  left out.
- Why the part's presence and not its answer at the event (`contextReply(event, text)` returning an output, from the
  facts' `contextOutput.events`): Claude Code's facts list no `FileChanged` there, yet its wait lines ride the
  FileChanged reply (#120's in-call route), so deciding per event would move Claude Code's own behavior. Why not the
  facts' `contextOutput` alone: the hub would then decide from a fact while the reply is the part's business; the fake
  `oskerane` below has no `contextOutput` and must still get the words.
- Why `FOREIGN` stays: Cursor and Grok map through Claude Code's adapter but are their own agents; the base gives them
  no context and this family keeps that. `FOREIGN` is a set the hub already reads, not a new name branch.

The fakes reuse the base's mechanism unchanged (`DEEP_HUB_TEST_FACTS`, `<agent>.facts.json` with a renamed `agent`,
`<agent>.parts.mjs` whose default export is an `AdapterParts`). At load time each parts module copies a shipped
adapter's parts from `packages/adapters/dist/unchecked.js` (`shipped().get(...)` without `facts` and `mapHook`), so
caps are a shipped adapter's exactly (`adapter.caps@2` refuses unknown flags) and no flag is written out. The folder
holds a one-line module per fake re-exporting `fixtures/<agent>.parts.mjs` by its file URL, so the fixture's relative
import reaches the checkout. `contextReply` is an existing optional part: the base registers it on a fake through
`factsAdapter` and reads it in `coreReplyLine`, so nothing here is new to the base.

| Fake | Facts | Parts |
|---|---|---|
| `velmorant` | Claude Code's | Claude Code's, `contextReply` among them |
| `skardlune` | Claude Code's | Claude Code's without `contextReply` |
| `brintavel` | Codex's | Codex's (it has no `contextReply`) |
| `oskerane` | Codex's (no `contextOutput`) | Codex's plus a `contextReply` writing `hookSpecificOutput.additionalContext` at the hook's event |

## The world

A home under `/tmp/d1689c-*` (a Unix socket path must fit in 104 bytes) whose `.deepbuild/rules.json` is deep-hook's
shipped `default-rules.json` plus one entry, `lint-warns`: `run:npm run lint`, mode `warn`, scope `all_repos`, not
`fail_closed`, with a reason and next step carrying a fixed token. It is written before the hub starts, as a setup
that seeded the defaults and added an entry leaves it (the hub reads entries by name and mode; it never reads
`match`). A git repository `work` that every session works in. The hub's environment drops this process's `DEEP_`,
`NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `CURSOR_` and billing variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`,
whose folder holds copies of the shipped `claude-code`, `codex`, `pi` and `paseo` facts (the parser's warm-up reads
every shipped adapter; the controls are real agents) and the four fakes.

Each session sends SessionStart, UserPromptSubmit, then PreToolUse for `npm run lint` with `matched: ["lint-warns"]`,
as deep-hook sends a call a warn entry met (`packages/hub/test/hub.ts`'s shape: hello, line, acknowledgement, reply).
Claude Code-faced sessions send Claude Code's payload fields; Codex-faced ones add Codex's required `model`,
`permission_mode` and `turn_id`; Cursor's carries `cursor_version`. The tests read only acknowledgements and replies.
The call needs no gate (no effect class, not a question tool, no PR) and no hold, so its reply comes with its
acknowledgement.

## The tests

1. **Claude Code's facts and parts**: Claude Code (control) is told
   `DeepBuild warns: <reason> <next step> (guard lint-warns)` as a line of the reply's `additionalContext`, under
   `hookEventName` PreToolUse, as at the base; Cursor (control) is acknowledged with no error and its reply holds none
   of the words, as at the base. The fake `velmorant` must be acknowledged with no error and told the same line under
   PreToolUse, exit 0. The fake `skardlune` must be acknowledged with no error, let through (exit 0), and its reply
   must hold none of the words.
2. **Codex's facts and parts**: Codex (control) is acknowledged with no error, let through, and its reply holds none
   of the words, as at the base. The fake `brintavel` must be the same. The fake `oskerane` must be acknowledged with
   no error and told the line under PreToolUse, exit 0.

## The expected base failure

Both fakes register at the base and their hooks are acknowledged; only the name decides. Test 1 fails at
`assert.ok(warned(fake))`: `velmorant`'s reply is the empty `{"v":1,"exit":0,"stdout":"","stderr":""}`. Test 2 fails
at `assert.ok(warned(fake))`: `oskerane`'s reply is the same empty reply. The controls and the negative fakes pass at
the base. Not run here (no slot; this job runs no build and no test): only `node --check` was run on each file.

Wrong programs each test catches once the hub reads the part: the name test left in place (both tests, at the
positive fake); context decided by caps Claude Code shares (test 1 at `skardlune`, which has Claude Code's caps); by
the facts' `contextOutput` (test 1 at `skardlune`, which has it, and test 2 at `oskerane`, which lacks it); context
given to every agent (test 1 at Cursor and `skardlune`, test 2 at Codex and `brintavel`); `FOREIGN` dropped (test 1
at Cursor). These tests fail on the merge base at their assertion, so they need no twin.

## Not covered

- The wait context posted `later` and the extensions' context in `agentReply` are decided by the same part but not
  driven here: an overrun needs a call that outruns its learned time, and extension context needs an installed
  extension that handles `tool.before`, neither reachable in a bounded run through the socket alone. The shape above
  binds them; a hub suite over them stays green by hand.
- Where the words go for an agent that takes none (at its next prompt for a wait's context) is not read here.
- Grok (the other `FOREIGN` agent), pi and paseo are not driven; pi's events are named by `MOMENTS`, by name.
- "Each moved family keeps its tests green" is by hand: the hub suites over warn entries, waits and extension context
  (`packages/hub/test/`, `tests/acceptance/304/`, `1097/`, `120/`, `350/`) and a recorded `node scripts/affected.mjs`
  run on the change beside the merge base's, showing no new failure.
