# Acceptance tests for #1689: the hub never branches on an agent's name (paseo and the remaining single branches)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `a3a5ba92c`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding).

This suite covers one family of the issue's several, so the pull request says `Part of #1689`. It now holds no test:
the two first drafted both came back from their base run unable to prove anything (see "The base run" below) and were
dropped, not guessed at a second time. What it keeps is the shapes the implementer builds, the must-keep branch for
the allowlist, and every decision listed as a gap with the suites that cover it.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | none (both drafts dropped after the base run) | open for this family: by hand, through the suites named under the gaps |
| AC3 | `#1689.4556b56f` | none | the must-keep branch and its reason are listed below for the allowlist |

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

## The base run

The first draft held two tests, each over a real hub (`deep hub run`) with fakes registered through
`DEEP_HUB_TEST_FACTS` (`brenmaroth`: Codex's facts and parts; `quillomar`: paseo's facts and parts). Its one base run
(main `a3a5ba92c`, deep-hook, deep-js-list and deep-evidence built) differed from what this README expected for both,
so both were dropped:

1. `ac2-codex-child-prompt` (shape 4) **passed on the base**. The fake's child prompt (Codex's lines, carrying
   `agent_id`) was recorded `from: subagent`, as Codex's was. On the base the record's `from: subagent` doesn't come
   from `childPrompt`'s name test alone: the fake reached it through its facts' mapping too (both Claude Code's and
   Codex's facts map `common.subagent` to `agent_id`). The name test decides only what follows on the turn side:
   `core.ts`'s turn reading, `turnSends`, the prompt's context reply, `peer-sender.ts` and `prompt-items.ts`. None of
   those can be read blind from the record without running them, and four of them sit in other families' files. A test
   over the `from` field proves nothing, so the decision is a gap below.
2. `ac2-paseo-permission` (shape 1) **failed at the real paseo control**: paseo's `agent.permission.before` for a
   session on provider `copilot` raised no `ask.*` event within 20 s, and its `agent.turn.before` was acknowledged with
   no hold. So this suite's lines never reached `permission()` for paseo itself. At `a3a5ba92c`, `server.ts` sends a
   line to `paseoHook` by `meta.agent === 'paseo'` (another family's branch), and `hookmap.ts` sets `meta.call` only
   for a hook whose event reads as `PermissionRequest`. Which of these, or the session's version and verification, kept
   the control from asking can't be settled blind in one more draft. The decision is a gap below.

## Not covered (gaps)

- Shape 1 (`permission()`'s `shown`): needs a paseo permission line that reaches `permission()`, as the base run
  showed this suite's didn't. Covered at the base by the #55 suites (`packages/hub/test/`, `tests/acceptance/55*`).
- Shapes 2 and 3 (`paseoOwner`, `tokenTaken`, `checked`): need a plugin line that reaches `paseoHook`, whose routing
  is `server.ts`'s by name (another family), and two verified sessions' bind tokens. Covered by the #55 and #2070
  suites.
- Shape 4 (`childPrompt`): its record field is written from the facts on the base already (base run, test 1). What
  the name decides is turn-side (above). Covered by the Codex subagent suites (#39).
- Shape 5 (`counterOf`'s SQL): read by the stop rule. Covered by the Codex stop suites (#39, #83).
- Shape 6 (`codexStop`): reached only through `core.ts`'s `meta.agent === 'codex'` call (the core family).
- Shape 7 (`siblings.ts`): needs a sibling's pull request merged on main, seen by the poll, and an idle session's
  waiter. Covered by the siblings suites under `packages/hub/test/`.
- "Each moved family keeps its tests green" is by hand: those suites, on the change and on the merge base.
