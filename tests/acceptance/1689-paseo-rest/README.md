# Acceptance tests for #1689: the hub never branches on an agent's name (paseo and the remaining single branches)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `a3a5ba92c`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-codex-child-prompt.test.mjs` (1), `ac2-paseo-permission.test.mjs` (1) | both fail at their assertion on the fake |
| AC3 | `#1689.4556b56f` | none | the must-keep branches and reasons are listed below for the allowlist |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send lines to the hub's socket themselves):

```
node --test --test-concurrency=1 'tests/acceptance/1689-paseo-rest/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port. Both test
files are listed as slow.

## What was read

`AGENTS.md`; the issue's body; the two design sections; `tests/agent-name-branches.json`; at `a3a5ba92c`:
`packages/hub/src/answer-delivery.ts` (`permission`, `paseoOwner`, `tokenTaken`, `checked`), `hub-shared.ts`
(`childPrompt`, `unseenTools`), `siblings.ts` (`merged`), `stop-judging.ts` (`codexStop`, `counterOf`),
`paseo-reading.ts`, the callers of each in `core.ts`, `server.ts` (`paseoHook`, `prompted`, `permissionHold`,
`holdFor`, `reply`), `hookmap.ts` (`meta.fields`, `meta.paseo`), `holds.ts` (`asked`);
`packages/adapters/src/{types,shipped}.ts` (the caps of each shipped adapter); `adapters/{claude-code,codex,paseo}.facts.json`
(`mapping`, `events`, `providers`); `tests/acceptance/1689-hook-context/` and `1689-delivery-redraft/` for the house
shape and the fake-adapter mechanism.

## What the base does

- `answer-delivery.ts` `permission()`: a permission request is asked of you, its hook waiting on the answer, when
  `meta.agent === 'paseo'` (or the session is inside paseo); any other agent's request no saved decision covers gets
  no decision and no ask, since its own dialog asks in the terminal.
- `answer-delivery.ts` `paseoOwner()`: a plugin line for a session whose agent is not `'paseo'` names that agent the
  owner. `tokenTaken()` and `checked()`: a bind token is read only from a line whose agent is `'paseo'`.
- `hub-shared.ts` `childPrompt()`: a prompt is a subagent's, recorded `from: subagent` and kept out of the root's turn,
  when `meta.agent === 'codex'` and the hook carries an `agent_id`.
- `stop-judging.ts` `counterOf()`: two queries leave out `user.ask` rows with `agent = 'codex'` and `from = 'subagent'`.
  `codexStop()`: `coveredBy('codex', version)`; `codexStop` is called only from `core.ts` under `meta.agent === 'codex'`.
- `siblings.ts` `merged()`: a merged sibling's notice wakes an idle session through its waiter only when its agent is
  `'claude-code'` or `'claude'`.
- `paseo-reading.ts`: `coverage('paseo')` and `coveredBy('paseo', version)` read which paseo versions the facts cover,
  for doctor and setup's reading of the installed `paseo` program.

## The shapes chosen (the implementer builds exactly this)

No new cap, fact, part, file or variable. Each branch reads what its adapter already declares:

1. `permission()`'s `meta.agent === 'paseo'` becomes `adapterOf(meta.agent)?.caps.nativeTools === false`: an agent
   whose own tool calls the adapter doesn't see has no dialog of its own that draws the prompt, the same cap
   `server.ts` `reply()` already reads to treat its PermissionRequest as the call. Of the shipped adapters only
   paseo's has `nativeTools: false`. The `inPaseo` terms stay.
2. `paseoOwner()`'s `session.agent !== 'paseo'` becomes `session.agent !== meta.agent`: the owner is the agent of a
   session another adapter bound first. Every line `paseoHook` passes there is paseo's, so paseo is unchanged.
3. `tokenTaken()` and `checked()` drop `meta.agent === 'paseo' &&`: `meta.paseo` is set by `hookmap.ts` only for an
   adapter whose facts hold `providers` (paseo's alone), so `meta.paseo?.bind` already says it.
4. `childPrompt(meta)` becomes `Boolean(meta.fields?.agent_id)` and the agent's facts' `mapping` maps an event to the
   kind `subagent.start` (Codex's `SubagentStart`; Claude Code's facts map none, so a Claude Code prompt carrying an
   `agent_id` stays the root's, as at the base).
5. `counterOf()`'s two `agent = 'codex'` terms become `agent IN (…)` over the registered agents whose facts' `mapping`
   maps `subagent.start`, the reading of shape 4, built from the registry; for the shipped adapters that is `('codex')`.
6. `codexStop()`'s `coveredBy('codex', read.version)` becomes `coveredBy(meta.agent, read.version)`.
7. `siblings.ts`'s `m.agent === 'claude-code' || m.agent === 'claude'` becomes the session's adapter's
   `caps.wakeIdle && !caps.startTurn`: an idle session woken through a waiter hook, not one the hub starts a turn in.
   Of the shipped adapters only Claude Code's has it (pi and paseo have `startTurn`, Codex lacks `wakeIdle`).

Must keep, by name, each with its reason (for the allowlist, AC3):

- `paseo-reading.ts` `coverage('paseo')` and `coveredBy('paseo', …)`: the file reads the installed `paseo` program
  itself (`paseo --version`, `paseo plugin ls --json`) to say whether DeepBuild's paseo plugin loads; it is paseo's
  install reading and names the program it runs, not a branch an agent's events reach.

The fakes reuse the base's mechanism unchanged (`DEEP_HUB_TEST_FACTS`, `<agent>.facts.json` with a renamed `agent`,
`<agent>.parts.mjs` whose default export is a shipped adapter's parts from `packages/adapters/dist/unchecked.js`
without `facts` and `mapHook`), through a one-line module per fake in the facts folder re-exporting the fixture by its
file URL.

| Fake | Facts | Parts |
|---|---|---|
| `brenmaroth` | Codex's | Codex's |
| `quillomar` | paseo's | paseo's |

## The world

A home under `/tmp/d1689p-*` (a Unix socket path must fit in 104 bytes), a git repository `work` every session works
in, and a facts folder holding copies of the shipped `claude-code`, `codex`, `pi` and `paseo` facts and the two fakes.
The hub's environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `CURSOR_`, `PASEO_` and
billing variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`.

Codex's rollout goes where the base looks for it, under `~/.codex/sessions/<y>/<m>/<d>/`, with a `session_meta`
naming the newest covered Codex version; `brenmaroth`'s goes under `~/.claude/projects/<cwd slug>/`, where the base
looks for a session of any agent but Codex (as `1689-delivery-redraft` places its Codex-faced fake), so the fake's
session is read as Codex's is. paseo-faced lines carry the plugin's required fields (`provider` `copilot`, which the
paseo facts list as gated by the plugin, `paseo_agent`, `bind`) and the newest covered paseo version as
`agent_version`. Events are read back through the control socket's `events.read` (a `hello: cli` with the home's
`control.token`).

## The tests

1. `ac2-codex-child-prompt.test.mjs`: Codex (control) sends SessionStart, a prompt, then a prompt carrying `agent_id`;
   that prompt's `user.ask` is recorded `from: subagent`, as at the base. Claude Code (control) sends a prompt carrying
   an `agent_id`; it is not recorded `from: subagent`, as at the base. The fake `brenmaroth` sends Codex's lines; its
   child prompt must be recorded `from: subagent`.
2. `ac2-paseo-permission.test.mjs`: paseo (control) sends `agent.turn.before` then `agent.permission.before` for
   `rm -rf build`; an ask (an `ask.*` event naming the session) is raised within 20 s, as at the base. The fake
   `quillomar` sends the same lines; an ask must be raised for it too.

## The expected base result

Not run here (this job runs no build and no test; only `node --check` was run on each file).

1. Fails at `assert.equal(fake.child.data?.from, 'subagent', …)`: `childPrompt` reads `meta.agent === 'codex'`, so
   `brenmaroth`'s child prompt is mapped by its facts' origin rules (`person`). The controls pass.
2. Fails at `assert.ok(fake.asks.length > 0, …)`: `permission()` reads `meta.agent === 'paseo'`, so `quillomar`'s
   request finds no saved decision, is left pending and raises no ask. The control passes, unless the base reads
   paseo's session as watch-only from these lines (no version read from `agent_version`), in which case the control
   assertion fails first and the run is to be reported back as a fault of this suite's world, not of the base.

Wrong programs each test catches once the hub reads the facts: the name test left in place (both, at the fake);
`childPrompt` on every `agent_id` (test 1 at Claude Code); permission asked for every agent (not caught here: Codex's
path is `server.ts`'s, another family's).

## Not covered (gaps)

- Shapes 2 and 3 (`paseoOwner`, `tokenTaken`, `checked`): driving them needs a plugin line reaching `paseoHook`, whose
  dispatch is `server.ts`'s (another family), and two verified sessions' bind tokens. Covered at the base by the #55
  and #2070 suites under `packages/hub/test/` and `tests/acceptance/55*`, `2070*`.
- Shape 5 (`counterOf`'s SQL): read by the stop rule over the record shape 4 writes; covered by the Codex stop suites
  (#39, #83). Test 1 binds the rows it reads.
- Shape 6 (`codexStop`): reached only through `core.ts`'s `meta.agent === 'codex'` call (the core family).
- Shape 7 (`siblings.ts`): needs a sibling's pull request merged on main, seen by the poll, and an idle session's
  waiter; covered by the siblings suites under `packages/hub/test/`.
- "Each moved family keeps its tests green" is by hand: those suites and the merge base's beside the change.
