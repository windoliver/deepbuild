# Acceptance tests for #1689: Codex's stop reading, read by an adapter's facts (the codexStop family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and nothing in the hub
branches on an agent's name) and base commit `e720ee8b5`, by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, one comparison: the `tests/agent-name-branches.json` entry
`packages/hub/src/core.ts meta.agent === 'codex'` drops by one (the stop path's; the other, `readCodexTrust`, is
another family's). So the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-codex-stop.test.mjs` (2) | test 1 fails at the fake's assertion; test 2 (a control) passes, and its planted twin fails it |
| AC3 | `#1689.4556b56f` | none: this branch is not judged must-keep | - |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-codexstop/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port and its
socket under its own home. `ac2-codex-stop.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body; `tests/agent-name-branches.json`; at the base, `packages/hub/src/core.ts` at the stop
path (the drafts loop's `agent.stop` arm: `stopRecords`, Claude Code's `loopsOfTurn`, `loopAt`, the `codexStop` line,
`delivery.promised`), `hookmap.ts` (which payload fields reach `meta.fields`: `turn_id`, `agent_id`, `prompt_id`),
`stop-judging.ts` `codexStop`, `codex-loops.ts` (`codexReadings`, `readRollout`, `step`, `homeOf`, `storedGoal`,
`heartbeats`, `accountIn`, `standingReadings`, `heartbeatsGone`, `stands`), `adapter-facts.ts` (`adapterOf`,
`coverage`, `coveredBy`); `adapters/loops.facts.json`; the `stop`, `billing`, `usage` and `mapping` facts of
`adapters/claude-code.facts.json` and `codex.facts.json`, and the top-level keys of `pi.facts.json`, `paseo.facts.json`
and `cursor.facts.json`; `tests/acceptance/1689-core/` and `1689-singles/` for the house shape and the fake-adapter
mechanism; `tests/acceptance/1832/README.md` (The line form) and `tests/acceptance/3857/twins/` for a line twin.

## What the base does

At a stop that is not a subagent's (`!meta.fields.agent_id`) nor a watch-only session's, for `meta.agent === 'codex'`
only, the hub runs `StopJudging.codexStop`. It reads the session's rollout (`meta.transcript`) up to the stop's turn
(`meta.fields.turn_id`, matched against the rollout's `task_started` `payload.turn_id`), and from what
`adapters/loops.facts.json`'s `agents.codex` names:

- each `token_count`'s `rate_limits` of limit `codex`: a window reading per window (`Codex 5-hour window: N% left, read
  at <ts>`, `Codex weekly window: …`) and a billing reading (`Codex billing: your <plan> plan, from the session's
  logs`), and, with an `auth.json` account in Codex's home, a report of the windows to the runner;
- the goal tools' outputs and the goal store, and the heartbeat automations in Codex's home that target the thread: a
  `Codex goal: …` or `Codex heartbeat: …` reading, and the stop's `data.loop` (`looping` with its due time, or
  `none_left`), which also sets the session's `looping`.

Each new reading is appended once as a `session.reading` (a standing one is not repeated; a heartbeat no longer said is
recorded `…, gone`). A rollout whose `cli_version` the loop facts don't list gets the one `… is past the loop facts`
reading instead.

Every other shipped agent gets none of this at the base: Claude Code (its loops come from its own tool calls through
`loopsOfTurn`, another family's branch), pi and paseo (no `stop` fact), and Cursor and Grok (`FOREIGN`, mapped through
Claude Code's facts). A fake adapter registered through `DEEP_HUB_TEST_FACTS` with Codex's facts and parts gets none
either: only the name decides.

## The shapes chosen (the implementer builds exactly this)

No new cap, fact, part, file or variable. **The stop's Codex reading runs when the facts of the adapter the session's
hooks map through (`adapterOf(meta.agent)`) say the stop's turn is read from the transcript's `payload.turn_id`
(`facts.stop.turn.transcript === 'payload.turn_id'`), the stop's payload lacks the field `facts.stop.turn.elsewhere`
names (`agent_id`, a subagent's stop, as the base's `!meta.fields?.agent_id`), and the session is not watch-only.**
Everything `codexStop` does then is unchanged: the same rollout read, the same readings and their text, the same
`data.loop`, the same `loops.facts.json` entry (`agents.codex`, the rollout records' own format, which a session whose
facts read its turn as the rollout's `payload.turn_id` keeps), the same runner report.

Why that fact: `stop.turn` already says how an agent's stop finds its turn in its transcript, and `codexStop` reads
exactly that: the rollout's records up to the turn whose `task_started` carries the payload's `turn_id`
(`readRollout`'s own words: "as the facts' stop.turn reads a turn"). Each shipped agent keeps its base behavior:

| Agent | `stop.turn.transcript` | Codex reading at its stop |
|---|---|---|
| Codex | `payload.turn_id` | yes, as at the base |
| Claude Code | `promptId` | no, as at the base |
| pi, paseo | no `stop` fact | no, as at the base |
| Cursor, Grok | `FOREIGN`, mapped through Claude Code's facts (`promptId`) | no, as at the base |

This pairs with the sibling family's reading of `stop.turn.transcript === 'promptId'` for Claude Code's
`loopsOfTurn`: each stop's loops are read the way its facts read its turn.

## Must-keep judgement

Not must-keep. The branch decides what an adapter's facts already say, so it leaves the allowlist.

## The world

A home under `/tmp/d1689x-*` (a Unix socket path must fit in 104 bytes) holding `.deepbuild/`. The hub's environment
drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_`, `CURSOR_`,
`PASEO_` and `PI_` variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose folder holds copies of the shipped
`claude-code`, `codex`, `pi` and `paseo` facts and one fake:

| Fake | Facts | Parts |
|---|---|---|
| `ostravine` | Codex's, `agent` renamed | Codex's (`shipped().get('codex')` without `facts` and `mapHook`, from `packages/adapters/dist/unchecked.js`) |

The facts folder holds a one-line module re-exporting `fixtures/ostravine.parts.mjs` by its file URL. The fake
declares nothing new, so it registers on the base and after the change alike.

Each session works in its own git repository under the home and sends SessionStart, UserPromptSubmit, then Stop, as
deep-hook would send them to the hub's socket. Where each transcript lives, as `1689-core` and `1689-delivery-redraft`
placed them: Codex's rollout at `~/.codex/sessions/<YYYY>/<MM>/<DD>/rollout-<time>-<id>.jsonl`, where the base looks for
Codex's; `ostravine`'s rollout, the same entries, at `~/.claude/projects/<cwd slug>/rollout-<time>-<id>.jsonl`, since
the base checks a non-Codex agent's transcript against that folder; Claude Code's at
`~/.claude/projects/<cwd slug>/<id>.jsonl`. With no `/sessions/` in the fake's path, `codexStop` takes Codex's home as
`~/.codex` under the test's `HOME`, which holds no `auth.json`, goal store or automations, so neither the runner report
nor a goal or heartbeat reading is reached for any session here.

Each rollout holds a `session_meta` whose `cli_version` is the newest of Codex's facts' `versions` (listed in the loop
facts too), then the turn: `task_started` with the payload's `turn_id`, `turn_context`, the user message, the reply,
one `token_count` whose `rate_limits` is limit `codex`, primary 25% used over 300 minutes, secondary 10% used over 10080
minutes, `plan_type` `plus`, and `task_complete`. Claude Code's transcript holds its user entry (its `promptId`), an
assistant entry, and the same `token_count` line as a Codex rollout would write it. The record is read back through
the control socket's `events.read`: `agent.stop` and the session's `session.reading` events whose text starts
`Codex <name>: `, each with its `, read at <ts>` suffix taken off.

## The tests

1. **A Codex-faced stop's readings**: Codex (control) and then `ostravine` each start, prompt, write the turn, and stop.
   Codex's readings are exactly `Codex 5-hour window: 75% left`, `Codex billing: your plus plan, from the session's
   logs` and `Codex weekly window: 90% left`; `ostravine`'s must be the same three.
2. **A Claude-faced stop gets none**: Claude Code starts, prompts, its transcript takes the assistant entry and the
   Codex `token_count` line, and it stops with its `prompt_id`. Its `agent.stop` is recorded and no `Codex …` reading is
   recorded for it within 5 s.

## The expected base result

Not run here (this job runs no build and no test): only `node --check` was run on each `.mjs` file.

| Test | Base result |
|---|---|
| 1 | fails at `assert.deepEqual(fake.readings, EXPECTED, …)`: `ostravine`'s readings are `[]` (no `Codex …` reading within 15 s), since its stop's agent is not `codex`. Codex's assertions before it pass |
| 2 | passes (a control: the base runs no `codexStop` for `claude-code`) |

Test 2's planted twin, `twins/every-stop-reads-codex-records/lines.json` under `#1689.a9974a50` in `twins.json`,
in the line form: it rewrites the base's `delivery.promised` line in `core.ts` (the line after the shape's, which the
shape doesn't touch) to run `this.judging.codexStop(meta, data, live)` first at every agent's stop. With it, Claude
Code's stop reads its transcript's `token_count` line and records the three readings, and test 2 fails at
`assert.deepEqual(run.readings, [], …)`.

Test 1's planted twin, `twins/codex-stop-by-name/lines.json`, was added once the shape landed on main: the merge base
then passes test 1, and the proof runs' before step needs a planted wrong program that test 1 fails on. The twin puts
the agent's name back on the shape's `codexStop` line in `core.ts` (`meta.agent === 'codex' && …`, beside the
`stopTurnRead` read), as the old base had it, so Codex keeps its readings and `ostravine` loses them; test 1 fails at
`assert.deepEqual(fake.readings, EXPECTED, …)`.

Wrong programs the tests catch once the hub reads the fact: the name test left in place (test 1 at the fake); the
reading given to every agent, or to every non-`FOREIGN` agent, or keyed by a fact Claude Code's facts also hold
(test 2); a reading keyed by `turn_id` in the payload alone, which Claude Code's Stop lacks, is not caught by test 2
(no shipped Claude-faced payload carries `turn_id`), and is the same as the shape for every shipped agent.

## Gaps

- The goal, heartbeat and `data.loop` half of `codexStop` is not driven: it needs Codex's home (goal store, automation
  files) under the fake's rollout home, which at the base's placement (`~/.claude/projects/`) is `~/.codex` for both
  sessions; the windows and billing readings are the same branch's observable and reach it without them. Covered by
  #39's suites (`packages/hub/test/codex-files.test.ts`, `tests/acceptance/39/` and its redrafts).
- pi, paseo, Cursor and Grok are not driven; their facts keep them out under the shape, as the table above shows.
- The Stop reply is not read: `codexStop` writes no reply of its own (the hold a looping `data.loop` leads to is the
  stop-hold family's).
