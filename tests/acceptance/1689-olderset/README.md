# Acceptance tests for #1689: a session started before a sync reads the older set by its adapter (`olderSet`)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `f1f6e5f63`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, the two comparisons in `olderSet` (#148) in
`packages/hub/src/core.ts`, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-daemon.test.mjs` (1), `ac2-alias.test.mjs` (1, a control with two line twins) | the daemon test fails at its assertion; the alias test passes |
| AC3 | `#1689.4556b56f` | none; neither branch is must-keep | open |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/` and uses it for its OS peer check of the stand-in):

```
node --test --test-concurrency=1 'tests/acceptance/1689-olderset/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port, starts agent
stand-in processes, and lands a sync through the hub's own surface. Both files are listed as slow.

## What was read

`AGENTS.md`; the issue's body; `tests/agent-name-branches.json`'s two `olderSet` entries; at the base, `core.ts`
(`olderSet`, `newSet`, `appendReading`, the `older` wiring of `Agents`), `agents.ts` (`AGENT_IDS`, `agentFacts`,
`proposeNow`'s `chosen`, which refuses an agent no shipped facts file names, `plan`, `delivered`, `apply`, `landed`),
`adapter-facts.ts` (`adapterOf`, `adapterName`, `ownProcess`), `socket-adapters.ts` (`widened`, `nameIn`, `adapterIn`,
`agentWords`), `hub-shared.ts` (`manyThreads`), `session-state.ts` (`threadOf` and the bindings that read
`manyThreads`), `reading-codes.ts` (`OLDER_SET`, `older_set`); `packages/adapters/src/facts.ts` (`ADAPTERS`,
`FOREIGN`, `readFacts`, `shippedIn`); the shipped facts files (`agent`, `entries.name`, `process`, `daemon`) and the
schema's `daemon` (`packages/contracts/schemas/adapter.facts@2.json`); `tests/acceptance/1689-singles/` for the house
shape, the stand-in and the hook lines; `tests/acceptance/148/helpers.ts` and `148-redraft-ac16/` for landing a sync
(`agents.propose`, `deep inbox answer … apply`); `tests/acceptance/1832/README.md` for the line form of twins.

## What the base does

`olderSet(sync)` runs when a sync lands (`Agents.landed` calls `older`). `sync.agents` holds only names of shipped facts
files (`claude-code`, `codex`, `pi`, `opencode`, `cursor`): `agents.propose` refuses any other (`No facts name the agent
…`). For every live session whose `session.start` is no later than the sync's completion:

1. **`s.agent === 'claude'`**: the session counts as reached when the sync names its agent, or, for agent `claude`,
   names `claude-code`. Hook lines may carry `claude` or `claude-code`; `ADAPTERS` maps both to the adapter `claude`.
   It also maps `cursor` and `grok` to `claude`, but those are `FOREIGN`: Claude Code's facts read their payloads, yet
   their events are their own agent's, and a sync to Claude Code doesn't reach them.
2. **`s.agent === 'codex'`**: the `session.reading` (code `older_set`) reads
   `Runs the older set: Codex's daemon (pid <pid>[, started <start>]) started before sync:<id> landed, so this session
   loads the new MCP servers and skills only once it starts from a daemon started since.` For every other agent it
   reads `Runs the older set: it started before sync:<id> landed, and loads the new MCP servers and skills only once it
   starts again.` Among the shipped facts only Codex's declare `daemon` ("Codex's sessions share one app-server
   daemon"), and the hub already reads that fact as `manyThreads` (`hub-shared.ts`).

## The shapes chosen (the implementer builds exactly this)

No new cap or fact.

1. **The alias** (`s.agent === 'claude'`): **a session is reached when the sync's agents, each mapped to its adapter
   through `ADAPTERS` (`FOREIGN` names and names `ADAPTERS` lacks kept as themselves), hold the session's agent mapped the
   same way**: `const adapter = (a) => (FOREIGN.has(a) ? a : ADAPTERS[a] ?? a); new Set(sync.agents.map(adapter)).has(adapter(s.agent))`.
   `claude` and `claude-code` both reach `claude`; `cursor` and `grok` stay themselves, so a sync to `claude-code`
   doesn't reach them and one to `cursor` doesn't reach Claude Code; `codex`, `pi`, `paseo`, `opencode` are unchanged.
2. **The daemon text** (`s.agent === 'codex'`): **the daemon text when the session's adapter's facts declare `daemon`
   (`!FOREIGN.has(s.agent) && manyThreads(s.agent)`), naming the daemon by the facts' `entries.name` (as `agentWords`
   reads it, the agent's name when the facts have none)**: `Runs the older set: <entries.name>'s daemon (pid <pid>[,
   started <start>]) started before sync:<id> landed, so this session loads the new MCP servers and skills only once it
   starts from a daemon started since.` Codex's text is unchanged byte for byte ("Codex" is its `entries.name`); Claude
   Code, pi and paseo declare no `daemon` and keep the plain text; Cursor and Grok are `FOREIGN` and keep it.

## Branches judged must-keep (AC3)

None. Both read what the hub already holds: `ADAPTERS`/`FOREIGN` for which names one adapter answers for, and the
facts' `daemon` for sessions that share one process.

## The world

A home under `/tmp/d1689o-*` (a socket path must fit in 104 bytes) with `.deepbuild/config.json` holding the asks
settings and an OS-confirmation stub (`DEEP_HUB_TEST_CONFIRM`) so `deep inbox answer … apply` approves a sync
unattended. The hub's environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`,
`OPENAI_`, `CODEX_`, `CURSOR_`, `PASEO_` and `PI_` variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose folder
holds the four shipped facts files.

**Why no fake under an invented name.** `olderSet` acts only on sessions a landed sync reached, and a sync can name only
the shipped facts files' agents: `agents.propose` refuses any other, and `readFacts` reads only `adapters/`, never
`DEEP_HUB_TEST_FACTS`. A session of an invented agent is reached by no sync, on the base or under the shapes, so its
reading can't be observed. The fake adapter here is therefore a shipped adapter registered with test facts, the other
case `widened` supports (a facts file whose `agent` is a shipped adapter's name replaces that adapter's facts and keeps
its parts). In `ac2-daemon.test.mjs` the folder's `claude-code.facts.json` is Claude Code's with Codex's `daemon` object
added verbatim, and its `codex.facts.json` is Codex's with `daemon` removed. Both still register on the base: `daemon`
is already in the facts schema and optional. The sync code reads the shipped facts through `readFacts`, so the sync
plans and writes as for the shipped agents.

Each session works in its own git repo, started by a `SessionStart` hook line sent to the hub's socket as deep-hook
sends it, with the pid of an agent stand-in (`fixtures/agent.mjs`, copied from `1689-singles/`). Claude-shaped
transcripts (`claude-code`, `claude`, `cursor`) sit under `~/.claude/projects/<cwd slug>/`, where the base's `verify()`
looks for every name but `codex` and `pi`; Codex's rollout under `~/.codex/sessions/<y>/<m>/<d>/`. The sync is an MCP
server (`node -e 'process.exit(0)'`, stdio) proposed through `agents.propose` on the control socket and approved with
`deep inbox answer ask:<id> apply`; it has landed when `agents.synced` names it. The record is read through
`events.read` with the control token: a session's readings are its `session.reading` events with code `older_set`.

## The tests

1. **`ac2-daemon.test.mjs`**: under the swapped facts, a Claude Code session and a Codex session start, then a sync to
   `claude-code` and `codex` lands. Claude Code's reading must be the daemon text naming `Claude Code's daemon (pid N`,
   matched whole by a pattern; Codex's must be exactly the plain text.
2. **`ac2-alias.test.mjs`** (control): with the shipped facts, a `cursor` session starts, then a `claude` session, then
   a sync to `claude-code` alone lands. The `claude` session's reading must be exactly the plain text, and the `cursor`
   session must have no `older_set` reading. Cursor starts first, so if it were reached its reading would be recorded
   before the `claude` session's, which the test waits for.

## Expected base result (not run by this job)

**Redraft after the first base run.** A coordinator's base run of the first draft (`8571fe13a`, Spark, Node 24, base
`f1f6e5f63`) was `BLOCKED` in both tests at `syncLanded`: `agents.propose` planned the sync and
`deep inbox answer … apply` exited 0, yet no `agents.synced` was recorded within 60 s. The cause, read on the base: the
synced server was `node -e ''`, and `agents.synced@1.json` holds each of the server's `args` to `minLength: 1`. The sync
completed and `landed` asked the core to append `agents.synced` with that item, the record refused the event for its
empty argument, and `Agents` only wrote the refusal to the hub's stderr (`sync:… wasn't recorded`). The redraft syncs
`node -e 'process.exit(0)'`, whose arguments are all non-empty, and `syncLanded`'s `BLOCKED` now also prints the sync's
entry from `agents.read`. Nothing else changed: the tests, the shapes and the twins are as first drafted. The base result
below is unchanged.

- `ac2-daemon.test.mjs` fails at its first `assert.match`: on the base the Claude Code session's reading is the plain
  text, since only `s.agent === 'codex'` gets the daemon text. Were it past that, Codex's assertion would fail too (its
  reading names Codex's daemon though its facts here declare none).
- `ac2-alias.test.mjs` passes on the base (the literal maps `claude` to `claude-code`; `cursor` is not named). Its
  twins, in line form under `#1689.a9974a50` in `twins.json`, each edit the one line `void this.o.older(s).catch(() =>
  undefined);` in `packages/hub/src/agents.ts` (`landed`), which exists on the base and which neither shape touches:
  - `older-skips-claude-code` hands `olderSet` the sync without `claude-code`: the `claude` session gets no reading in
    30 s and the test fails at the alias assertion.
  - `older-reaches-cursor` hands it the sync with `cursor` added: the `cursor` session gets a reading and the test fails
    at the Cursor assertion.

Wrong programs these catch once the shapes are built: the name test left in place (test 1 at Claude Code); the daemon
text for `codex` by name as well as by fact (test 1 at Codex); sessions mapped through `ADAPTERS` without minding
`FOREIGN`, so a sync to `claude-code` reaches Cursor (test 2 at Cursor, which `older-reaches-cursor` stands in for on
the base); the alias dropped (test 2 at `claude`).

## Gaps

- No fake under an invented name, for the reason under The world. The fake adapter is a shipped adapter with swapped
  facts, and the daemon test drives Claude Code's adapter with Codex's `daemon`, not Codex's parts under a new name.
- Grok, pi and paseo sessions are not driven; under the shapes they keep the base's behavior (Grok is `FOREIGN` like
  Cursor; pi and paseo declare no `daemon` and map to themselves).
- `opencode` has a facts file a sync can name but no adapter `ADAPTERS` lists; the alias shape keeps it as itself, as
  the base does. Not driven.
- The PID and start inside the daemon text are matched by pattern (`\d+`, an optional `, started …`), not read back
  against the stand-in, since the session's `pid` and `start` are whatever the hub's peer reading recorded.
- `newSet` (a later start's `newer_set` reading) is not driven; it reads `ownProcess` already and is not in this family.
