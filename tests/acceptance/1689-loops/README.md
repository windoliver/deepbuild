# Acceptance tests for #1689: a turn's loops read by an adapter's facts (the stop's transcript loop reading)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `a2a36574c`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, one comparison of `tests/agent-name-branches.json`'s
`packages/hub/src/core.ts meta.agent === 'claude-code'` (count 2 at the base; this family takes it to 1, another family
takes the other), so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-loops.test.mjs` (2) | test 1 fails at its fake's assertion; test 2, the control, passes, and fails on its twin `codex-stop-turn-by-prompt-id` |
| AC3 | `#1689.4556b56f` | none; this branch is not judged must-keep | open |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`):

```
node --test --test-concurrency=1 'tests/acceptance/1689-loops/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port and a socket
under its own home. `ac2-loops.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body; `tests/agent-name-branches.json`; at the base, `core.ts` (the `agent.stop` draft at
~1906-1913, `entryLater` at ~1294, the `user.ask` origin join at ~1858, the `tool.after` loop facts at ~1885),
`turn-loops.ts` (`loopsOfTurn`, `loopAt`, `turnFrom`), `hookmap.ts` (`loopFact`, `loopsOf`, `mapRequest`'s `meta.fields`
and `meta.agent`), `stop-reply.ts` (`stopReply`, where `live.due` reaches the gate), `peer-sender.ts`
(`loopHoldFor`), `socket-adapters.ts` (`widened`, `adapterOf`, `factsOf`, `FOREIGN`); `packages/adapters/src/facts.ts`
(`ADAPTERS`, `FOREIGN`, `readFacts`); `adapters/loops.facts.json`; the four shipped facts files (`mapping.common`,
`mapping.UserPromptSubmit.origin.join`, `stop.turn`, `transcripts`); Cursor's facts; the corpus's
`adapters/corpus/claude-code/2.1.308/loop/transcript.jsonl` for the shape of a loop call and its result;
`tests/acceptance/1689-core/` and `1689-singles/` for the house shape and the fake-adapter mechanism.

## What the base does

At a stop that is not a child's, the hub reads the turn's loops from the transcript only when
`meta.agent === 'claude-code'`, the Stop payload carries `prompt_id` and no `agent_id`: `turnFrom` takes the turn's
entries from the transcript entry whose `promptId` is that id (the session's kept entries, or the transcript's last
4 MiB), and `loopsOfTurn` reads each `tool_use` with its `tool_result` by `loops.facts.json`'s `agents.claude` loop facts
(`ScheduleWakeup`'s `delaySeconds`, `CronCreate`, `CronDelete`). A wake-up becomes `live.wakeups`, which `loopAt` turns
into the `agent.stop` event's `data.loop` `{state: 'looping', due: <entry's timestamp + delay>}` and the gate's
`live.due`. This reading is for a PostToolUse hook spooled late (it reaches the hub after the stop).

Every other name gets no reading here: Codex (its loops are read by `codexStop` from its rollout, another family's
branch), pi and paseo (no `stop` fact; no `promptId` transcript), Cursor and Grok (`FOREIGN`, mapped through Claude's
adapter but with no transcript of that shape), the alias `claude` (see below), and any fake: a fake registered with
Claude Code's facts and parts records its `agent.stop` with no `loop`, though its transcript shows the same wake-up.

## The shapes chosen (the implementer builds exactly this)

**Shape: the existing fact `stop.turn`.** The hub reads a stop's turn from the transcript by loops when the session's
agent is not `FOREIGN` and its adapter's facts (`factsOf(meta.agent)`, through `adapterOf`) have
`stop.turn.transcript === 'promptId'`, the Stop payload carries the field `stop.turn.payload` names (`prompt_id`), and
not the field `stop.turn.elsewhere` names (`agent_id`, a subagent's stop, whose turn is in its own transcript).
`turnFrom` joins on that payload value; `loopsOfTurn` keeps reading with `loops.facts.json`'s `agents.claude` loop facts,
since `promptId` names the Claude Code transcript entry shape those facts read. No new cap or fact.

`stop.turn` already says exactly this ("the turn is the transcript's entries from the user entry whose promptId is the
payload's prompt_id …; a subagent's stop (its payload carries agent_id) … no entry of the session's transcript is its
turn"), so each shipped agent keeps its base behavior:

| Agent | `stop.turn` | Reads a turn's loops at the stop |
|---|---|---|
| Claude Code | `{payload: 'prompt_id', transcript: 'promptId', elsewhere: 'agent_id'}` | yes, as at the base |
| Codex | `{payload: 'turn_id', transcript: 'payload.turn_id', elsewhere: 'agent_id'}` | no, as at the base |
| pi, paseo | none | no, as at the base |
| Cursor, Grok | `FOREIGN` (`factsOf` gives none) | no, as at the base |

One change at the edge: a hook sent under the alias `claude` (`ADAPTERS.claude === 'claude'`, Claude Code's facts) now
gets the reading, as `entryLater` (`meta.agent !== 'claude-code' && meta.agent !== 'claude'`) already treats it as
Claude Code. Not driven here; the implementer names it in the pull request.

Rejected: `mapping.UserPromptSubmit.origin.join` (also Claude Code's alone, but it says how a prompt's origin is read,
not where a stop's turn is); `mapping.common` (Codex's names `agent_id` too, so it can't tell Codex apart); a new fact
in `loops.facts.json` (a fake can't declare one there: `readFacts` reads only the shipped file, and the base refuses an
unknown facts field, and none is needed).

## Must-keep judgement

Not must-keep: the branch decides a behavior a fact already describes for every shipped agent.

## The world

A home under `/tmp/d1689l-*` (a socket path must fit in 104 bytes). The hub's environment drops this process's
`DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_`, `CURSOR_`, `PASEO_` and `PI_`
variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose folder holds copies of the four shipped facts files and two
fakes:

| Fake | Facts | Parts |
|---|---|---|
| `tessaloom` | Claude Code's, `agent` renamed | Claude Code's (`shipped().get('claude')` without `facts` and `mapHook`) |
| `gravendrel` | Codex's, `agent` renamed | Codex's (`shipped().get('codex')` without `facts` and `mapHook`) |

Both register at the base: neither declares a new fact. Each session works in its own git repo. Hook lines go to the
hub's socket as deep-hook sends them (`pid` this process), and the record is read through `events.read` with the
control token.

Each transcript sits under `~/.claude/projects/<cwd slug>/`: Claude Code's and `tessaloom`'s as `<session>.jsonl`, where
the base looks for a Claude-faced session's; `gravendrel`'s as `rollout-<time>-<session>.jsonl` there too, since the
base's session check puts every name but `codex` and `pi` in that folder (`1689-core/` and `1689-delivery-redraft/`
found this). `gravendrel`'s file holds Codex's `session_meta` and turn entries, then the same Claude-shaped prompt and
wake-up entries the others hold, so a wrong program that reads any `promptId` turn finds a wake-up there.

A turn: SessionStart; the transcript takes the prompt's user entry with a fresh `promptId`; UserPromptSubmit (Claude
Code and `tessaloom` carry that `prompt_id`); the transcript takes an assistant `tool_use` `ScheduleWakeup`
`{delaySeconds: 1800}`, its user `tool_result` with `toolUseResult`, and a closing assistant text; then `Stop` with
`prompt_id` and no `agent_id`, and no PostToolUse hook for the call (the late-spool case this reading exists for). The
expected `due` is the `tool_use` entry's timestamp plus 1,800,000 ms (no test clock steps the hub).

## The tests

1. **A wake-up at the stop**: Claude Code and `tessaloom` each run that turn. Claude Code's `agent.stop` carries
   `data.loop` `{state: 'looping', due}`; `tessaloom`'s must carry the same, at its own `due`.
2. **The control**: `gravendrel` runs that turn with `prompt_id` added to its Stop payload (Codex's schema lists it as
   an unlisted field, only a reading). Its `agent.stop` must carry no `loop`, as at the base.

## The first draft's base run, and this redraft

A coordinator ran the first draft (`68dc227ca`) at base `a2a36574c` (run `b1689lp`). Test 1 stopped at the real Claude
Code control, before the fake's assertion: Claude Code's `agent.stop` had `data` `{turn: 1, did_work: false,
claim: false, outcome: 'finished', cause: 'unknown', usage: null}`, with no `loop`. Test 2 was green.

What was wrong was the world, not the base. Each test passed `{ prompt_id: s.prompt }` to the helper, but that
argument was evaluated before the helper typed the prompt and set `s.prompt`. So every Stop carried `prompt_id: ''`.
`mapRequest` keeps a payload field in `meta.fields` only when it is a non-empty string, so the Stop had no
`meta.fields.prompt_id`, and the base's own condition (`meta.fields?.prompt_id`) never called `loopsOfTurn` for
Claude Code either. Everything else on the path holds:
- the session is verified and its transcript is read at the Stop (`readTranscript` fills `session.prompts` and
  `session.entries`, from the prompt's entry on);
- `turnFrom` returns those entries;
- `loopsOfTurn` pairs the `tool_use` with its `tool_result` and reads `ScheduleWakeup`'s `tool_input.delaySeconds`
  through `loops.facts.json` `agents.claude`;
- `this.stepped` is 0 with no test clock, so it only adds 0 to `due`;
- `agent.stop@5`'s `data` allows `loop`.

The redraft sends the turn's `promptId` as the Stop's `prompt_id` inside the helper, after the prompt is typed. A
prompt with no id stops the test `BLOCKED`, which cannot happen in this world. The tests now call
`stoppedAfterAWakeup(hub, s)`. Nothing else changed: the shape, the fakes, the transcript entries, the assertions and
the twin are the same, and the twin's find line still matches once in `adapters/codex.facts.json`. Test 2 was also
vacuous in the first draft (its Stop carried no `prompt_id`). It now sends one, as the twin needs.

## Expected base result (not run here; another job runs these at the base)

- Test 1 fails at its last assertion, `assert.deepEqual(fake.loop, …)`. Claude Code's `agent.stop` now carries
  `loop {state: 'looping', due: <the tool_use entry's timestamp + 1,800,000>}`, so its assertions pass. `tessaloom`'s
  has no `loop`, because the base reads the turn only for `meta.agent === 'claude-code'`.
- Test 2 passes: `gravendrel`'s Stop carries a real `prompt_id`, but no name other than `claude-code` reads the turn.
  On the twin, over the change, it fails at `assert.equal(run.loop, undefined, …)`.

Wrong programs each catches once the hub reads the fact: the name test left in place (test 1 at `tessaloom`); a reading
for any stop carrying a `prompt_id` (test 2); a reading keyed to `mapping.common.subagent` or to any adapter with a
`stop` fact (test 2, since Codex's facts have both); loop facts looked up by the fake's own name in `loops.facts.json`,
which has none (test 1 at `tessaloom`).

## The planted twin (test 1)

The fix has landed on main, so test 1 passes on the merge base. A later landing run's proof step then failed the suite
with "fails on neither the merge base nor its planted wrong program". The twin
`twins/loops-read-by-agent-name/lines.json` puts back the old base's name check. It adds
`if (agent !== 'claude-code') return undefined;` as the first line of `promptTurnOf` in `packages/hub/src/turn-loops.ts`.
With it, Claude Code's stop still reads its wake-up, but `tessaloom`'s does not, so test 1 fails at
`assert.deepEqual(fake.loop, …)`. Test 2 still passes on this twin. It is listed under `#1689.a9974a50` in `twins.json`,
beside the test-2 twin.

## The planted twin (test 2)

Test 2 passes at the base, so it is proven on a twin in line form, named under `#1689.a9974a50` in `twins.json`:
`twins/codex-stop-turn-by-prompt-id/lines.json`. It replaces one line of `adapters/codex.facts.json`, Codex's
`stop.turn`, which the shape reads but does not change, so the line is as the change holds it:

- find: `"turn": { "payload": "turn_id", "transcript": "payload.turn_id", "elsewhere": "agent_id" },`
- wrong: `"turn": { "payload": "prompt_id", "transcript": "promptId", "elsewhere": "agent_id" },`

That is the wrong program "reads the loops of any stop carrying a `prompt_id`", planted where the shape reads it: the
hub now takes a Codex-faced stop that carries `prompt_id` for a `promptId` turn. `factsFolder` copies the shipped
`codex.facts.json` when the test runs, so `gravendrel` gets the planted line. Its Stop carries `prompt_id` and no
`agent_id`, and its transcript holds the Claude-shaped prompt and `ScheduleWakeup` entries, so `turnFrom` finds the
turn and `loopsOfTurn` reads the wake-up. Test 2 then fails at `assert.equal(run.loop, undefined, …)`, with
`data.loop` `{state: 'looping', due}`. The assertions before it still pass. Nothing at the base reads `stop.turn`
(it is read only by the shape), so the twin changes no Stop acknowledgement or record before that assertion. At the
base the line has no reader, so the twin has no effect there; it bites only over the change.

The twin bites only if the hub keeps a session for `gravendrel`, from its file under `~/.claude/projects/<cwd slug>/`
(see The world). If it keeps none, `turnFrom` reads nothing, test 2 passes on the twin too, and the suite needs a
redraft.

## Gaps

- The base runs might reveal another path that gives `tessaloom` a loop at the base (none found in the reading above);
  then test 1 passes on the base and needs a redraft.
- Codex's own `codexStop` and the PostToolUse `meta.loop` path (`hookmap.ts` `loopFact(name, …)`, which looks up a fake's
  loop facts by its own name) are other families' branches, not driven here.
- pi, paseo, Cursor, Grok and the alias `claude` are not driven; the table above says what each gets.
- A subagent's stop (`agent_id` in the payload) is not driven; `stop.turn.elsewhere` keeps it out as the base's
  `!meta.fields.agent_id` does. Covered by #965's and #997's loop suites in `packages/hub/test/`.
- "Each moved family keeps its tests green" is by hand: the hub's loop suites (#965, #997) on the change.
