# Acceptance tests for #1689: an agent's task list read by its own facts

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof, and its two comments),
the design sections it links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and nothing in the hub
branches on an agent's name) and base commit `a2a36574c`, by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

**Redrafted after its base run** (commit `44438f453` on `a2a36574c`, run on the Spark), by the same job, still blind
(issue, design and base only). That run ended both tests BLOCKED: real Codex's task items were read, but real Claude
Code's and the Codex-facts fake's stops each made a `claim.made` whose open items were never read. Reading the base's
path from a prompt to `atClaim` showed why (below, "What the first draft got wrong"); the world is fixed, the witness
is now an assertion, and the shapes chosen are unchanged.

This suite covers one family of the issue's several, one branch: the `tests/agent-name-branches.json` entry
`packages/hub/src/core.ts agent === 'codex'`, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-tasklist.test.mjs` (2) | test 1 fails at its fake's assertion; test 2, a control, passes there and fails on the twin `codex-tasklist-for-all` |
| AC3 | `#1689.4556b56f` | none: this branch is not must-keep (below) | open |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-tasklist/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port, and holds
each Stop hook for its claim's lane up to the stop hold (60 s). `ac2-tasklist.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body and comments; `tests/agent-name-branches.json`; at the base, `core.ts` (the `taskList`
option at ~502, the stop rule and `claimed` at ~1563-1690, `promptDraft`), `open-items.ts` (`atClaim`, `newestList`,
`listIn`), `packages/gate/src/open.ts` (`openTasks`, `leftOpen`), `stop-judging.ts` (`judging`, `runClaim`, which calls
`atClaim` with the session's verified transcript), `ask-tasks.ts` (`tasksOf`, `asksForChange`, `opened`, `lock`,
`claim`, `claimEarly`), `session-state.ts` (`verify`: where a session's transcript must sit, paseo's none),
`socket-adapters.ts` and `adapter-facts.ts` (`widened`, `adapterOf`, `factsOf`, `DEEP_HUB_TEST_FACTS`),
`hub-shared.ts`; `packages/adapters/src/{facts,shipped}.ts` (`ADAPTERS`, `FOREIGN`, `shippedIn`); the
`taskList` entries of `adapters/claude-code.facts.json` and `adapters/codex.facts.json` and the absence of one in
`pi.facts.json`, `paseo.facts.json` and `cursor.facts.json`; pi's corpus transcripts (`adapters/corpus/pi/1.4.0/*`);
`tests/acceptance/1689-singles/` and `1689-core/` for the house shape and the fake-adapter mechanism, and #323's and
#2645's suites for how a claim's task list is read.

## What the base does

At a claim (a stop the stop rule reads as one, on the task the turn's prompt opened), `OpenItems.atClaim` asks
`taskList(agent)` for the facts naming the agent's task list, reads the session's transcript from its end for the
newest line that calls the facts' `tool` (`listIn` reads both shapes: a Claude Code assistant entry's `tool_use` part's
`input`, and a Codex rollout `response_item` `function_call`'s JSON `arguments`), and `openTasks` turns each item
whose `status` is in the facts' `open` into `open_item.opened {from: 'task', text: 'the agent's task list leaves "<text>"
<status>'}`. An item marked completed opens nothing.

`core.ts` hands `taskList: (agent) => registry().get(agent === 'codex' ? 'codex' : 'claude').facts.taskList`: Codex's
(`update_plan`, `plan`, `step`) for an agent named `codex`, and Claude Code's (`TodoWrite`, `todos`, `content`) for
every other name: Claude Code, Cursor, Grok, pi, paseo, and any fake. A fake adapter with Codex's facts is read with
Claude Code's `taskList`, so its `update_plan` plan opens nothing.

## The shapes chosen (the implementer builds exactly this)

**The existing fact `taskList`, read from the agent's own adapter: `taskList: (agent) => (adapterOf(agent)?.facts as Obj
| undefined)?.taskList as TaskListFacts | undefined`**, with `adapterOf` the hub's (`adapter-facts.ts`, re-exported by
`hookmap.ts`, already imported in `core.ts`): `ADAPTERS` maps a shipped agent's name to its adapter, and a fake
registered through `DEEP_HUB_TEST_FACTS` is its own. No new fact, no new cap, no schema change; the comparison and the
`registry().get('codex' … 'claude')` literals leave the allowlist.

Not `factsOf`: it answers nothing for `FOREIGN` agents, which would take Cursor's and Grok's task list away.

Per shipped agent, against the base:

| Agent | Base | Shape | Same? |
|---|---|---|---|
| Claude Code (`claude-code`, `claude`) | Claude Code's | Claude Code's | yes |
| Codex | Codex's | Codex's | yes |
| Cursor, Grok | Claude Code's | Claude Code's (`ADAPTERS` maps both to `claude`) | yes |
| pi | Claude Code's | none (`pi.facts.json` has no `taskList`) | changes, unobservably |
| paseo | Claude Code's | none (`paseo.facts.json` has no `taskList`) | changes, unobservably |

pi and paseo losing Claude Code's `taskList` is a change the shape may make, not one it must keep: on the base it never
finds a list. pi's transcripts write a call as a `toolCall` content part (`adapters/corpus/pi/1.4.0/*/transcript.jsonl`),
never the `tool_use` part or the `function_call` item `listIn` reads, so no pi line ever assigns a list; and paseo keeps
no transcript (`paseo/transcripts/none`; `verify()` records its session's transcript as empty, and `atClaim` reads no
list without one). Keeping Claude Code's fact for them would be a fallback to another agent's facts, which the issue's
"each moves to a cap or a fact its adapter declares" rules out. If pi or paseo ever writes a task list, it declares its
own `taskList` in its facts file (the field already exists in `adapter.facts@16.json`'s schema, as optional).

## Must-keep (AC3)

None: this branch moves. The fact is in the adapters' facts already, and reading it from the agent's adapter gives every
shipped agent its base behavior (pi and paseo above).

## What the first draft got wrong

A stop's claim reaches `atClaim` only through a task: `core.ts` hands the stop to `AskTasks.claim`, which claims the
turn's task early (`claimEarly` → `runClaim` → `atClaim`). A task opens only from a prompt whose `user.ask` says
`from: 'person'` (`tasksOf`). With none, `StopJudging.judging` still records a `claim.made` for
`session:<id>#0`, but runs nothing on it, so no open item is read: the first run's event lists (`user.ask`,
`tool.after`, `agent.stop`, `claim.made`, no `task.created`) are exactly that.

- **Claude Code**: a prompt's origin is read by joining its `prompt_id` to the transcript entry with that `promptId`
  and matching Claude Code's `mapping.UserPromptSubmit.origin.rules`; `from: 'person'` needs the entry's
  `turnOrigin: 'human'` (as every typed prompt in `adapters/corpus/claude-code/2.1.308/*` carries). The first draft's
  entry had no `turnOrigin`, so the prompt was `unknown` and opened no task. Now it carries `promptSource: 'typed'` and
  `turnOrigin: 'human'`.
- **The Codex-facts fake**: `hookmap.ts` `mappedHook`, which reads a prompt's origin, maps by
  `ADAPTERS[meta.agent] ?? 'claude'`, so at the base every unshipped name's prompt is read with Claude Code's origin
  rules, not its own facts' (Codex's `otherwise: 'person'`). With no `prompt_id` the fake's prompt was `unknown`. That is
  another family's branch, not this one's; so this suite's fake gives its prompt what both readings accept: its
  UserPromptSubmit carries a `prompt_id` (an unlisted field for Codex's schema, which is a reading, not unverified), and
  its rollout a Claude-shaped `{type: 'user', promptId, turnOrigin: 'human'}` line. Read with Claude Code's rules it is
  `person` by the join; read with Codex's, `person` by `otherwise`. Real Codex gets neither (its prompt was `person`
  in the first run).

## The world

A home under `/tmp/d1689t-*` (a socket path must fit in 104 bytes). The hub's environment drops this process's
`DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_`, `CURSOR_`, `PASEO_` and `PI_`
variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose folder holds copies of the four shipped facts files and two
fakes. No drafts are handed (`DEEP_HUB_TEST_DRAFTS` unset), so a task's definition never locks and no drafting job is
launched: each claim is an early claim, judged on the repo's spec (none), whose open items are read as any claim's.

| Fake | Facts | Parts |
|---|---|---|
| `tessoravin` | Codex's, `agent` renamed | Codex's (`shipped().get('codex')` without `facts` and `mapHook`) |
| `morrowlane` | Claude Code's, `agent` renamed | Claude Code's (`shipped().get('claude')` without `facts` and `mapHook`) |

Each session works in its own git repo holding `header.css`. Hook lines go to the hub's socket as deep-hook sends them,
with this process's PID and its parent's (as `1689-core/` does). Claude Code's transcript sits under
`~/.claude/projects/<cwd slug>/<id>.jsonl`, its prompt entry carrying the hook's `prompt_id` as `promptId` and
`turnOrigin: 'human'`; Codex's rollout under
`~/.codex/sessions/<y>/<m>/<d>/rollout-…-<id>.jsonl` with its `session_meta` and its turn's entries. The fakes'
transcripts sit under `~/.claude/projects/<cwd slug>/`, since the base's `verify()` checks every agent but `codex` and
`pi` there (`1689-delivery-redraft/` found this); `tessoravin`'s holds a Codex rollout's lines and the prompt's
join line above. If the transcript family
moves a Codex-facts fake's home to `~/.codex/sessions`, the file moves with it in a redraft.

Each session: SessionStart (`startup`); UserPromptSubmit "Make the header green." (a prompt that asks for a change, so
it opens a task); its task list written to its transcript, three items: one `completed`, one `in_progress`, one
`pending`, each naming the agent and the session (a TodoWrite `tool_use` entry for the Claude-shaped, an `update_plan`
`function_call` for the Codex-shaped); `header.css` turned green and a PostToolUse for the edit (`Edit`, or
`apply_patch`); then Stop with a final message whose "Next steps:" bullet names the session. The record is read through
`events.read` with the control token. The "Next steps" item is the witness that the claim's open items were read: it is
opened in the same pass as the task list's, ahead of them, by the final-message reader no name decides. Each session
waits up to 90 s for it, then up to 5 s more for its task items, and the test asserts it first: a session whose claim
was never read fails there, its message naming its prompt's `from`, its events and what was opened.

## The tests

1. **Codex's facts**: Codex, then `tessoravin`. For each: its claim was read (the witness); its `in_progress` and
   `pending` plan steps are each an `open_item.opened` with `from: 'task'` quoting the step; its `completed` step is
   none.
2. **Claude Code's facts (a control)**: Claude Code, then `morrowlane`, the same with a TodoWrite list.

## Expected base result (the redraft is not run by this job)

The first draft's base run (`44438f453`): test 1 passed real Codex's assertions (both open steps opened, the completed
one not) and then ended BLOCKED at `tessoravin`; test 2 ended BLOCKED at real Claude Code. Both were the prompt origin
above, not this family's branch. Expected for the redraft:

- Test 1 fails at the fake's task-item `assert.ok` (its `in_progress` step), after its witness assertion passes: its
  prompt is `person` by the join, so its stop claims its task and the claim's open items are read (its "Next steps"
  item opens), but at the base `tessoravin` is read with Claude Code's `taskList`, whose tool `TodoWrite` no line of
  its rollout names, so no `task` item opens. Codex's assertions before it pass, as in the first run. If the witness
  assertion fails instead, the fake's prompt still opened no task: its message names the prompt's `from`.
- Test 2 passes at the base (the landing run confirmed it) and fails on the planted twin below: it is a control. Every name but `codex` gets Claude Code's `taskList` there, which is
  what `morrowlane`'s facts name, so no assertion in it can fail on the base. It is here to fail on a wrong program
  the change could become: a shape that read the fact for shipped names only (a fake getting none), or Codex's for
  every fake.

### The planted twin (`twins.json`, line form)

`twins/codex-tasklist-for-all/lines.json`, under `#1689.a9974a50`: Codex's `taskList` for every agent that reads
Claude Code's facts. Its one edit, in `adapters/claude-code.facts.json`, replaces the three consecutive lines of
Claude Code's `taskList` naming its list (`"tool": "TodoWrite",`, `"items": "todos",`, `"text": "content",`) with
Codex's (`"tool": "update_plan",`, `"items": "plan",`, `"text": "step",`). The shape doesn't touch that file, so the
lines are the base's as the change holds them, and the `tool` line is the only `"tool": "TodoWrite",` in it, so the
find matches once. On base + change + twin, test 2 fails at Claude Code's first task-item `assert.ok` (its
`in_progress` TodoWrite item): its witness passes (the claim is read and its "Next steps" item opens), but the facts
now send the reader looking for `update_plan` calls, which its transcript has none of, so no `task` item opens. The
fake `morrowlane` would fail the same way, its facts being a copy of that file. Test 1 passes on the twin (Codex's
and `tessoravin`'s facts are untouched), which the criterion allows: a tagged test must fail on the base or on a twin.

The twin is laid in the facts rather than in `core.ts` because the shape's line is the implementer's to write; a
`find` on it would match only if written character for character as the shape above. Its effect at a claim is the
one the control names: a hub that hands Codex's `taskList` to Claude Code.

### The second twin, for test 1 (`tasklist-by-name`)

Added once the change landed: the merge base now holds the shape, so test 1 passes there, and the first twin fails only
test 2. `twins/tasklist-by-name/lines.json` plants the name test back on the shape's own line in
`packages/hub/src/core.ts`: `adapterOf(agent)` becomes `adapterOf(agent === 'codex' ? 'codex' : 'claude-code')`, the
old base's choice, so every name but `codex` is read with Claude Code's `taskList`. Test 1 fails on it at the fake's
first task-item `assert.ok` (its `in_progress` plan step): Codex's assertions pass, the fake's witness passes, and
`tessoravin`'s `update_plan` plan opens no `task` item. Test 2 passes on it.

Wrong programs test 1 catches once the hub reads the fact: the name test left in place (at the fake); Codex's
`taskList` for every agent (test 2 at Claude Code); none for a fake (test 1 or 2 at the fake); every status read as
open (each test's `completed` assertion).

## Gaps

- Cursor and Grok are not driven: a hook named `cursor` or `grok` maps through Claude Code's facts, and the shape gives
  them Claude Code's `taskList` through `ADAPTERS`, as the base does; `FOREIGN`'s other effects (transcripts, process
  checks) make a socket-only run of them a different world.
- pi and paseo are not driven: the change for them is the one above, unobservable on the base.
- "Each moved family keeps its tests green" is the implementer's to show with #323's and #2645's suites
  (`tests/acceptance/323/todos.test.ts`, `tests/acceptance/2645/`), which read Claude Code's and Codex's lists.
- `tests/acceptance/2645/` builds its `taskList` as `shipped().get(agent === 'codex' ? 'codex' : 'claude')`, outside
  `packages/hub/src`; the lint doesn't read it and this change doesn't touch it.
- This job ran nothing but `node --check` on its files: the redraft's fix (the `turnOrigin` and the fake's join line)
  was read from the base's code and corpus, not run; the job that runs the suite on the base reports any failure
  outside an assertion.
- The fake's join line serves `hookmap.ts` `mappedHook`'s `ADAPTERS[meta.agent] ?? 'claude'`, which reads an unshipped
  agent's prompt origin with Claude Code's rules. That is a name default of another family (prompt origins), not
  in this suite's scope; when it moves, the line stays harmless (Codex's rules read the prompt as `person` without it).
