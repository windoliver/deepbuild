# Acceptance tests for #1689: the hub never branches on an agent's name (paseo's branches and the remaining single ones)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `799c124b2`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, so the pull request says `Part of #1689`. The family is the
entries of `tests/agent-name-branches.json` for:

| File | Entry | Line at the base |
|---|---|---|
| `packages/hub/src/answer-delivery.ts` | `meta.agent === 'paseo'` (3), `session.agent !== 'paseo'` (1) | 1215, 1249, 1270, 1281 |
| `packages/hub/src/hub-shared.ts` | `meta.agent === 'codex'` | 293 (`childPrompt`) |
| `packages/hub/src/siblings.ts` | `m.agent === 'claude-code'`, `m.agent === 'claude'` | 588 |
| `packages/hub/src/stop-judging.ts` | SQL `agent = 'codex'`, `e.agent = 'codex'`; registry `coveredBy('codex'` | 1482, 1486; 976 |
| `packages/hub/src/paseo-reading.ts` | registry `coverage('paseo'`, `coveredBy('paseo'` | 21, 28 |

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-paseo-permission.test.mjs` (1), `ac2-paseo-bind.test.mjs` (1) | both fail at the fake `quillmere`'s assertion on the base (run by the coordinator) |
| AC3 | `#1689.4556b56f` | none: the must-keep entries and their reasons are below, for the allowlist | - |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-paseo-rest-2/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port. Both files
are listed as slow.

## What was read

`AGENTS.md`; the issue's body; the two design sections (outline only: the sections run to 279 KB, and the tokenizer
isn't installed in this worktree); `tests/agent-name-branches.json`; `packages/hub/src/answer-delivery.ts`
(`permission`, `paseoOwner`, `tokenTaken`, `checked`), `server.ts` (`receive`'s routing at line 574, `paseoHook`,
`hook`, `prompted`, `permissionHold`, `permissionReply`), `hookmap.ts` (`mapRequest`: `momentOf` from the facts'
`mapping[...].moment`, `meta.paseo` set when the adapter's facts hold `providers`, `meta.fields.agent_id`, the version
read), `core.ts` (line 1448: `tokenTaken` and `checked` around `state.verify` for every hook; line 1862: `childPrompt`
recording `from: 'subagent'`; line 1913: `codexStop` called by name), `session-state.ts` (`verify`: where a
non-Codex, non-paseo session's transcript must lie), `holds.ts` (`asked`: the authority ask a permission raises),
`siblings.ts` (`merged`), `stop-judging.ts` (`codexStop`, the two SQL reads of a turn's prompt and boundary),
`paseo-reading.ts` and its callers `doctor.ts`, `setup.ts`; `adapter-facts.ts` (`coverage`, `coveredBy`, `adapterOf`);
`packages/adapters/src/{types,facts,shipped,unchecked}.ts`; `adapters/{paseo,codex,claude-code,pi}.facts.json`; the
suites `tests/acceptance/1689-hook-context/`, `1689-hookmap/`, `1689-delivery-redraft/` and `1689-stop-hold/` for the
house shape and the fake-adapter mechanism.

## What the base does

- **`permission` (answer-delivery 1215).** A permission prompt no saved decision covers opens no ask (the agent's own
  dialog asks you in the terminal), unless it is `shown`: `meta.agent === 'paseo'`, or the session is one paseo runs.
  A paseo request raises an authority ask at once (`holds.asked`), since paseo's plugin has no dialog of the agent's
  own to draw.
- **`paseoOwner` (1249).** For a line paseo's plugin sends, the session's owner is its recorded agent unless that agent
  is `paseo` itself; an owned line is only relayed, its reply naming the owner.
- **`tokenTaken` / `checked` (1270, 1281).** A verified paseo line maps its `bind` token to its session, once; a later
  paseo line for another session naming that token is recorded unverified, with one `session.reading` naming both
  sessions. Both are called from core 1448 for every hook line, whatever routed it.
- **`childPrompt` (hub-shared 293).** A Codex `UserPromptSubmit` carrying `agent_id` is its subagent's prompt: recorded
  as `user.ask` with `from: 'subagent'`, not your message nor the root's turn (#39).
- **`siblings.merged` (588).** A sibling PR merged into main: an idle Claude Code session hears it now, through its
  waiter; other agents hear it at their next hook.
- **`stop-judging` SQL (1482, 1486).** A turn's prompt and its boundary skip Codex's subagent prompts
  (`agent = 'codex' AND from = 'subagent'`), while Claude Code's `from: 'subagent'` asks (task notifications,
  handbacks) still count.
- **`codexStop` (976).** Codex's rollout loop readings: past the loop facts but inside Codex's covered versions, one
  reading says loops aren't read.
- **`paseo-reading.ts`.** The doctor's and setup's reading of paseo's own program: `paseo --version` against paseo's
  facts' versions, and `paseo plugin ls --json`.

## The shapes chosen (the implementer builds exactly this)

No new cap, fact, part, file or variable anywhere in this family.

1. **paseo's relay is the facts' `providers`.** An agent is a relay like paseo's plugin exactly when the facts of the
   adapter its hooks map through hold `providers`; `hookmap` already sets `meta.paseo` exactly then. So:
   - answer-delivery 1215: `const shown = meta.paseo !== undefined || inPaseo || this.inPaseo.has(meta.session);`
   - answer-delivery 1270 and 1281: the `meta.agent === 'paseo' &&` term goes; `meta.paseo?.bind` decides, as it
     already holds only for such an agent.
   - answer-delivery 1249: `owner` is the session's agent when the facts of the adapter that agent maps through hold
     no `providers` (`adapterOf(session.agent)?.facts.providers` absent), else null.
2. **A subagent's prompt in the root's session is the facts' `subagent.start` mapping.** An agent's
   `UserPromptSubmit` carrying `agent_id` is its subagent's exactly when the agent is not `FOREIGN` and the facts of the
   adapter its hooks map through have a `mapping` entry whose `kind` is `subagent.start` (only Codex's facts have one:
   its `SubagentStart`, whose hooks carry the root's session ID). Claude Code's facts list `agent_id` as an optional
   `UserPromptSubmit` field too, so the field alone, its presence in a schema, or the facts' `mapping.common.subagent` (which Claude Code's facts
   hold too) must not decide.
   - hub-shared 293: `childPrompt(meta) = Boolean(meta.fields?.agent_id) && <that test>`.
   - stop-judging 1482, 1486: `agent = 'codex'` becomes `agent IN (...)`, the agents of that test, read from the
     registry (`ADAPTERS` and the test-widened names) and bound as parameters, never spliced.
3. **Woken through its waiter is `wakeIdle` without self-placement.** siblings 588: the session is woken now exactly
   when its agent is not `FOREIGN`, its adapter's `caps.wakeIdle` is true, and `placesItself(agent)` (`steer` and
   `startTurn`, in `hub-shared.ts`) is false. That is Claude Code alone among shipped agents: Codex has `wakeIdle`
   false; pi and paseo place answers themselves; Cursor and Grok are `FOREIGN`, as the base leaves them unwoken.
4. **`codexStop` reads its own agent's coverage.** stop-judging 976: `coveredBy(meta.agent, read.version)`.
5. **`paseo-reading.ts` stays** (see Must keep).

## The world

A home under `/tmp/d1689p-*` (a Unix socket path must fit in 104 bytes) holding `.deepbuild/config.json` with the ask
settings setup drafts, and a git repository `work` every session works in. The hub's environment drops this process's
`DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `CURSOR_` and billing variables and sets `HOME` and
`DEEP_HUB_TEST_FACTS`, whose folder holds copies of the shipped `claude-code`, `codex`, `pi` and `paseo` facts and
two fakes, each a shipped agent's facts with `agent` renamed, and a `<name>.parts.mjs` re-exporting
`fixtures/<name>.parts.mjs`, which copies that agent's shipped parts (`shipped().get(...)` without `facts` and
`mapHook`):

| Fake | Facts and parts |
|---|---|
| `quillmere` | paseo's |
| `tessavoy` | Claude Code's |

Hook lines go to the socket as deep-hook sends them (the hub's first line, the request, the acknowledgement, the
reply). Payloads: paseo's plugin's (`hook_event_name`, `session_id`, `cwd`, `provider: 'copilot'`, a provider paseo's
facts cover with `hooks: plugin`, `paseo_agent`, `bind`, and the event's fields); Codex's and Claude Code's hook JSON.
The record is read back through `events.read` on a CLI connection with the hub's control token.

**Where the fakes' transcripts are.** `session-state.ts` `verify` asks no transcript only of `codex` (with none) and
`paseo` by name (another family's entry), and looks for every other agent's under `~/.claude/projects`. So
`quillmere`'s lines carry a `transcript_path` to an empty file under `~/.claude/projects/<work slug>/` (a field
paseo's event schema doesn't list; the hub reads it into `meta.transcript` and nothing refuses it).
Without that, the fake's first lines would not be verified and the bind test's token would never be mapped.

## The tests

1. **`ac2-paseo-permission`: paseo's permission request is asked of you.** paseo (control): `agent.turn.before`, then
   `agent.permission.before` (`permission_kind: tool`, tool `read`): an `ask.created` for its session appears within
   30 s (the reply is held for a day, so the test reads only the acknowledgement). Claude Code (control) and `tessavoy`:
   `SessionStart`, then `PermissionRequest` for `Read`: answered, and no `ask.created` for their session. `quillmere`:
   paseo's two lines, acknowledged with no error; once its reply comes (about 10 s, the gate hold `server.ts` gives a
   name it doesn't route as paseo's), an `ask.created` for its session must be on record.
2. **`ac2-paseo-bind`: a taken bind token.** paseo (control): session A's `agent.turn.before` with token T, recorded;
   session B's with T: a `session.reading` for B naming the bind token A holds appears. `quillmere`: the same must
   happen; then session C with a token of its own gets no such reading.

## The base result (expected here; the coordinator's base run at `799c124b2` confirmed both)

1. Fails at `the fake adapter quillmere, with paseo's facts and parts, had no ask raised for its permission request`.
   Trace for the fake: `server.ts` 574 routes it to `hook` (not `paseoHook`; the owner relay isn't involved because no
   other adapter holds its session), `momentOf` gives `PermissionRequest` from the copied facts, `prompted` holds
   (paseo's `answerPermission` cap, a covered provider, a call), `core.permission` is asked; at answer-delivery 1215
   `shown` is false only because of the name, so the prompt is left pending and the reply is the empty one. The
   controls pass.
2. Fails at `the fake adapter quillmere ... taken without a reading, unlike paseo`: at 1281 the verified first line
   maps no token for the fake, and at 1270 `holder` is undefined for it, both by name. The controls pass; the
   own-token line passes.

Wrong programs each catches on the change: the name test left (each, at its fake); 1215 decided by a cap paseo shares
or for every agent (test 1 at Claude Code or `tessavoy`); the token rule applied to every line (test 2 at the own-token
session).
No twin: each test fails to fail on the merge base at its assertion.

## Must keep (for AC3's allowlist)

- `packages/hub/src/paseo-reading.ts coverage('paseo'` and `coveredBy('paseo'`: this file is the doctor's and setup's
  check of paseo's own program (`paseo --version`, `paseo plugin ls --json`, its plugin's ID and source). It decides
  nothing about a session or a line; the name says whose facts the check of that one program reads, as `readFacts`
  would. It is truly per agent: the reason is "paseo's own install and doctor read paseo's facts".

## Gaps (no test here, with the trace)

- **answer-delivery 1249 (`paseoOwner`).** Reached only from `server.ts` `paseoHook`, which line 574 routes to by
  `parsed.meta.agent === 'paseo'` (the server family's entry). A fake's lines never reach it on the base, so a test
  failing there would fail for the routing, not this branch; and once the routing moves, only a line for a session the
  fake itself started tells the shapes apart, which passes on the base. The shape above binds it; `tests/acceptance/55/`
  and `2070/` cover paseo's own owner relay.
- **siblings 588.** Needs a merge commit landing on main and a session's waiter bound by the OS peer check; not
  reachable in a bounded socket-only run. Shape 3 binds it; `packages/hub/test/` sibling suites cover Claude Code's.
- **stop-judging 1482, 1486.** Read only by the stop judge's choice of a turn's prompt and boundary, which no hook
  reply or record line shows in a bounded socket-only run. Shape 2 binds it; `tests/acceptance/39/` covers Codex's.
- **hub-shared 293 (`childPrompt`).** Dropped after the base run (the first draft's `ac2-subagent-prompt` failed on
  the base at its negative fake, so it proved nothing). The surface it used, the `from` recorded on a prompt's
  `user.ask`, is not decided by the name: `adapters/index.mjs` 229-231 gives `from: 'subagent'` to every
  `UserPromptSubmit` whose payload fills the facts' `mapping.common.subagent` (`agent_id`), and both Codex's and
  Claude Code's facts hold that template (pi's and paseo's don't). So on the base Claude Code, a fake with Claude
  Code's facts, Codex and a fake with Codex's facts all record such a prompt `from: 'subagent'`: core 1862 sets it
  for Codex by name, and for the rest the draft's own mapping (and `mappedHook`, which reads a fake by
  `ADAPTERS[agent] ?? 'claude'`, Claude Code's facts) already says it. The fake with Codex's facts would have
  passed its own assertion on the base too (the run stopped at the negative fake before it). What the name alone
  still decides is what `childPrompt` skips (core 1298, 1608, 1630, 1743, 2342; `prompt-items.ts`, `peer-sender.ts`):
  the root turn's own prompt, its turn sends, prompt items and peer origin, none of which a socket-only run reads
  back without a transcript and turn reader driven past the prompt. Shape 2 binds it; `tests/acceptance/39/` covers
  Codex's.
- **stop-judging 976.** `codexStop` is called only for `meta.agent === 'codex'` (`core.ts` 1913, the core family's
  entry), and a fake copying Codex's facts has Codex's versions, so no fake can tell `coveredBy('codex'` from
  `coveredBy(meta.agent` on the base. Shape 4 binds it.
- "Each moved family keeps its tests green" is by hand: the suites over paseo (`tests/acceptance/55/`, `2070/`,
  `3429/`), Codex subagents (`39/`) and siblings, run on the change beside the merge base.
