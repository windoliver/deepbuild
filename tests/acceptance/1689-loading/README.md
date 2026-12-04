# Acceptance tests for #1689: the hub never branches on an agent's name (rule and tool loading family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `e09d8bc9b`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments (the comment ratchet's ceiling
for a new file is 0) apart from each timer's `// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, rule and tool loading, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-loading.test.mjs` (2) | both fail at their assertion (a fake adapter that declares the fact gets nothing: the hub reads the agent's name) |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches with reasons is later work |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found). No other binary is needed:

```
node --test --test-concurrency=1 'tests/acceptance/1689-loading/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port.
`ac2-loading.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body; the two design sections' outline; `tests/agent-name-branches.json` (this family's six
entries); `packages/hub/src/tool-load.ts` (`toolLoad`), `core.ts` (`enrich`, where a `session.start` gets `loads` and
`toolLoad`), `session-facts.ts` (`loadsOf`: the loads are read from Claude Code's config files whatever the agent),
`rule-load.ts` (`loaders`, `loadedAtStart`, `agentOf`, `marksOf`), `rules.ts` (`noticesFor`, `reaches`, `noticed`,
`scopedAt`, `warmRules`, `repoScope`, `readRuleFiles`, `frontOf`), `parser.ts`/`parser-pool.ts` (where `scopedAt`
runs), `server.ts` (`hook()`, `rulesAt`, which holds a second copy of the same name set), `hook-replies.ts`
(`withWaits`), `hookmap.ts` (`momentOf`, how a line becomes `meta`, `meta.call`, the version read),
`adapter-facts.ts` and `socket-adapters.ts` (`adapterOf`, `adapterName`, `widened()`: `DEEP_HUB_TEST_FACTS` and
`<agent>.parts.mjs`), `log-reads.ts` (`events.read`'s event text); `packages/adapters/src/{facts,shipped}.ts`
(`ADAPTERS`, `FOREIGN`, `factsAdapter`, `shippedIn`); `adapters/*.facts.json` (`ruleLoad`, `toolLoading`, `entries`,
`mcpHandshake`; which agent has which) and the facts schemas `adapter.facts@2/9/16` (`ruleLoad` is required from @9;
pi's @2 facts have none; `toolLoading.entries[].way` is `whole`, `search` or `unread`); `packages/hub/test/tool-load.test.ts`
and `rules-hot-path.test.ts`; `tests/acceptance/1689-hook-context/` for the house shape and the fake-adapter mechanism,
and `tests/acceptance/2077/launcher.mjs` for reading `events.read` as the CLI does.

## What the base does

- `tool-load.ts` `toolLoad`: a session start whose loads hold the `deepbuild` MCP server gets
  `toolLoad: { way, startTokens, wholeTokens }` only when its agent is `claude-code` or `claude`, and then the way is
  read from `adapterOf('claude-code')`'s `toolLoading` whatever adapter the agent maps through.
- `rules.ts` `noticed` (and its copy in `server.ts` `rulesAt`): only sessions of `claude-code`, `claude` and `codex`
  hear a rule scoped to paths at their first call inside its scope (#344), as a line
  `DeepBuild: a rule you wrote for <scope> (<file>): <rule>` in the PreToolUse reply's `additionalContext`.
- `rules.ts` `noticesFor`: the agent whose own rule files are left out is `codex` for Codex and `claude-code` for
  every other agent.
- `rule-load.ts` `agentOf`: a recorded `claude` is read as `claude-code`, the stem of the facts file its rule-load
  entry is read under; any other name as itself.

So at the base a fake adapter registered through `DEEP_HUB_TEST_FACTS` with Codex's facts and parts (its `ruleLoad`
among them) hears no scoped rule, unlike Codex, and one with Claude Code's facts and parts (its `toolLoading` among
them) has no tool load counted, unlike Claude Code.

## The shapes chosen (the implementer builds exactly this)

**The facts that decide are the existing `ruleLoad` and `toolLoading`.** No new cap, fact, part, file or variable.

- **Scoped rule notices** (`rules.ts` `noticed`, and the same set in `server.ts` `rulesAt`, which is one decision
  read twice and moves with it, or the notice never reaches a fake through the hub): a session hears scoped rules
  exactly when it has a session, its agent is not `FOREIGN` (Cursor, Grok), and the adapter its hooks map through
  (`adapterOf(agent)`) has facts with a `ruleLoad` entry. Claude Code, its alias `claude` and Codex have one; pi and
  paseo don't; Cursor and Grok are `FOREIGN`: every shipped agent keeps its base behavior. Why `ruleLoad`: a notice
  leaves out the rules an agent loads itself, which only a rule-load entry says; an agent without one is one the hub
  can't say that for, as at the base. The notice's words and where they go are unchanged.
- **The agent whose own files are left out** (`noticesFor`'s `own`) and **`agentOf`** become one reading: the name
  the agent's rule-load entry is read under, which is the stem of the facts file whose `agent` is
  `adapterName(agent)`, for an agent not `FOREIGN`; any other name is itself. `loaders()` keeps naming each loader by
  its file's stem (`claude-code`, `codex`, a fake's own name), and carries its facts' `agent` to match on. That gives
  `claude-code` for `claude-code` and `claude`, `codex` for `codex`, and a fake's own name for a fake, as at the base.
  Which repo file is an agent's own (`CLAUDE.md` to `claude-code`, `AGENTS.md` to `codex`, by file name in
  `repoScope`) is not a branch on an agent's name and is not this family's.
- **Tool load** (`tool-load.ts`): a session start whose loads hold the `deepbuild` MCP server is counted exactly when
  its agent is not `FOREIGN` and the adapter its hooks map through has facts whose `toolLoading` reads a way for some
  version (an entry with `way` `search` or `whole`); the way is then read from that adapter's own `toolLoading` for
  the session's version (the facts' newest when none was read), `unread` when no entry covers it, as at the base.
  `adapterOf('claude-code')` goes. Why "reads a way" and not "declares `toolLoading`": Codex's `toolLoading` reads
  `unread` for every version it covers, and its `readBy` says a way not read charges neither, so Codex stays
  uncounted as at the base, while Claude Code on a version its entries don't cover is still counted `unread`.

The fakes reuse the base's mechanism unchanged (`DEEP_HUB_TEST_FACTS`, `<agent>.facts.json` with a renamed `agent`,
`<agent>.parts.mjs` whose default export is an `AdapterParts`). At load time each parts module copies a shipped
adapter's parts from `packages/adapters/dist/unchecked.js` (`shipped().get(...)` without `facts` and `mapHook`), so
caps are a shipped adapter's exactly. The folder holds a one-line module per fake re-exporting
`fixtures/<agent>.parts.mjs` by its file URL, so the fixture's relative import reaches the checkout. Every fake's
facts are a shipped file's, valid under that file's schema: `dravenholt`'s `toolLoading` entries are replaced by one
entry shaped as Codex's (`way` `unread`, `instructionsCutChars` and `mark` null) over Claude Code's versions.

| Fake | Facts | Parts |
|---|---|---|
| `talvirense` | Codex's (`ruleLoad` among them) | Codex's |
| `murenthal` | pi's (no `ruleLoad`) | pi's |
| `velquorin` | Claude Code's (`toolLoading` reading `search`) | Claude Code's |
| `dravenholt` | Claude Code's, with a `toolLoading` that reads no way | Claude Code's |

## The world

A home under `/tmp/d1689l-*` (a Unix socket path must fit in 104 bytes) holding `~/.claude.json` whose `mcpServers`
names `deepbuild` (a stdio entry running `node -e ''`), and a git repository `work` that every session works in,
holding `.github/instructions/app.instructions.md` with front matter `applyTo: "packages/app/**"` and one bullet rule
carrying a fixed token, and `packages/app/src/x.ts`. A `.github/instructions` file is no agent's own file (`native`
unset), so the rule reaches Claude Code and Codex alike at the base whatever `own` reads. The hub's environment
drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_` and `CURSOR_`
variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose folder holds copies of the shipped `claude-code`, `codex`,
`pi` and `paseo` facts and the four fakes.

Hook lines go to the hub's socket as deep-hook sends them (hello, line, acknowledgement, reply), with no guard entry
matched. Claude Code-faced sessions send Claude Code's payload fields, Codex-faced ones add Codex's `model`,
`permission_mode` and `turn_id`, Cursor's carries `cursor_version`, pi-faced ones use pi's own event names
(`session_start`, `tool_call`, which pi's facts map to SessionStart and PreToolUse). The session start's record is
read through `events.read` (kinds `session.start`) with the CLI role and the hub's control token.

## The tests

1. **Scoped rule notices.** Each session starts, then Reads `packages/app/src/x.ts`. Claude Code and Codex (controls)
   are told the rule's line in the reply's `additionalContext`, as at the base. The fake `talvirense` must be
   acknowledged with no error and told the same line. Cursor (control) is acknowledged with no error and its reply
   holds no word of the rule; pi (control) and the fake `murenthal` (acknowledged with no error) hear none either.
2. **Tool load at a session's start.** Five sessions start; each one's `session.start` is read from the record.
   Claude Code's (control) has `toolLoad.way` `search`; Codex's and Cursor's (controls) have no `toolLoad`, as at the
   base. The fake `velquorin`'s must have a `toolLoad` equal to Claude Code's; the fake `dravenholt`'s must have none.

## The expected base failure

Every fake registers at the base and its hooks are acknowledged; only the name decides. Test 1 fails at
`assert.ok(noticed(fake))`: `talvirense`'s reply is the empty `{"v":1,"exit":0,"stdout":"","stderr":""}`. Test 2
fails at `assert.deepEqual(loadOf('fake'), claude)`: `velquorin`'s `session.start` has no `toolLoad`. The controls
and the negative fakes pass at the base. Not run here (no slot; this job runs no build and no test): only
`node --check` on each file, `node scripts/comment-ratchet.mjs` (PASS) and `node scripts/wait-ratchet.mjs` (no finding
in this folder; its two findings name `tests/acceptance/65` and `1338`, main's).

Wrong programs each test catches once the hub reads the facts: the name test left in place (both tests, at the
positive fake); notices for every agent not `FOREIGN` (test 1 at pi and `murenthal`); `FOREIGN` dropped (test 1 and
test 2 at Cursor, whose hooks map through Claude Code's adapter); notices decided by a part only Claude Code has
(test 1 at Codex and `talvirense`); a tool load counted for any `toolLoading` (test 2 at Codex and `dravenholt`);
the way still read from Claude Code's facts rather than the agent's own adapter (not caught: `velquorin`'s facts are
Claude Code's; the shape binds it). These tests fail on the merge base at their assertion, so they need no twin.

## Not covered

- `agentOf` and `noticesFor`'s `own`: a fake's name is its facts file's stem, so the base already reads a fake right,
  and no fake can differ from the base here; a fake that needs a new fact to say which files are its own can't
  register on the base (the facts schemas refuse unknown fields). The shape above binds them; `packages/hub/test`'s
  rule-load and rules suites, and `tests/acceptance/344/` and `1514/`, stay green by hand.
- Which rules a fake hears from `CLAUDE.md` or `AGENTS.md` (by `repoScope`'s file names) is not read here.
- Grok (the other `FOREIGN` agent) and paseo are not driven; a session on a version its facts don't cover (`unread`
  counted for Claude Code) is not driven.
- "Each moved family keeps its tests green" is by hand: `packages/hub/test/tool-load.test.ts`,
  `rules-hot-path.test.ts`, the rule-load suites, and `tests/acceptance/344/`, `1514/`, `2897/` where present, with a
  recorded run on the change beside the merge base's, showing no new failure.
