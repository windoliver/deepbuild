# Acceptance tests for #1689: the hub never branches on an agent's name (the hub core family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and nothing in the hub
branches on an agent's name) and base commit `c21d881f1`, by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, the branches in `packages/hub/src/core.ts`, so the pull request
says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-network-try.test.mjs` (1), `ac2-usage.test.mjs` (2) | all three fail at an assertion on the fake (the hub reads the agent's name) |
| AC3 | `#1689.4556b56f` | none: the must-keep branches and their reasons are listed below for the allowlist | open |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-core/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port. Both files
are listed as slow.

## What was read

`AGENTS.md`; the issue's body; `tests/agent-name-branches.json` (the `core.ts` entries: 18 comparisons across 10 keys
and `registry().get('codex'`); `packages/hub/src/core.ts` at each branch (`atReserve` 476, `taskList` 501, `olderSet`
1228 and 1231, `tryNetwork` 1259, `entryLater` 1296, `leasedAlone` 1392, the pi `SessionStart` 1462, the continuation
resume 1876, `loopsOfTurn` 1909, `codexStop` 1912, `recordUsage` 2117, 2123 and 2127, `readCodexTrust` 2267);
`reach.ts` (`apiHost`, `reachable`); `stop-judging.ts` `codexStop`; `adapter-facts.ts` (`registry`, `adapterOf`,
`DEEP_HUB_TEST_FACTS`); `packages/readings/src/usage.ts` (`UsageTail`); `packages/adapters/src/{types,facts,shipped}.ts`
(caps, `ADAPTERS`, `FOREIGN`, `readUsage`, `readClaudeUsage`, `readCodexUsage`); the top-level keys of
`adapters/{claude-code,codex,pi,paseo}.facts.json` and their `usage`, `readUsage`, `stop`, `taskList`, `daemon`,
`continuation`, `transcripts` and `process` facts; `tests/acceptance/1689-hook-context/`, `1689-hookmap/` and
`1689-delivery-redraft/` for the house shape and the fake-adapter mechanism; `tests/acceptance/1531/offline.test.ts`
for a `StopFailure` on `server_error`.

## What the base does

- `tryNetwork` (1259): a stop whose payload's `error` is `server_error`, under 10 minutes old, makes the hub try the
  API host (`apiHost()`: `~/.claude/settings.json`'s `HTTPS_PROXY` or `ANTHROPIC_BASE_URL`, else the service) before
  the stop is recorded, only for `claude-code` and `claude`. A `timed_out` stop whose try failed is owned by `you` and
  signed `stop:network` with the host; any other agent's `timed_out` stop is owned by the `service` and signed by its
  cause, error and folder.
- `recordUsage` (2117, 2123, 2127): at a stop, `claude-code`'s usage is read by the hub's `UsageTail` over the
  transcript and its subagents' files, priced from the rate card, as `turn.usage@2`; `codex`'s by
  `registry().get('codex').readUsage` over the rollout, its last reading, as `turn.usage@1`; any other agent's is not
  read at all.

So at the base a fake adapter registered through `DEEP_HUB_TEST_FACTS` with Claude Code's facts and parts gets neither
the network try nor its usage, and one with Codex's facts and parts gets no usage, though each declares exactly what
the shipped agent declares.

## The shapes chosen (the implementer builds exactly this)

No new cap, fact, part, file or variable. `FOREIGN` (Cursor, Grok) is the existing set the hub already reads; each
shape keeps it out, as the base does.

- **The network try at a `server_error` stop** (1259) reads the facts' `stop.cause.payload`: the hub tries the API host
  when the agent is not `FOREIGN`, the adapter its hooks map through (`adapterOf(agent)`) has facts whose
  `stop.cause.payload.values` maps `server_error` to `timed_out`, and the stop payload's field that
  `stop.cause.payload.field` names holds `server_error`. Only Claude Code's facts have that entry (Codex reads its
  causes from the rollout, pi and paseo have no `stop` fact), so every shipped agent keeps its base behavior. The host
  tried is unchanged (`apiHost()`), and so are the owner and signature it leads to.
- **A stop's usage** (2117, 2123, 2127) reads the adapter's `readUsage` part: an agent that is not `FOREIGN`, whose
  adapter (`adapterOf(agent)`) has a `readUsage` part, has its usage recorded at a stop with a transcript. Which reader:
  when that adapter's facts' `usage.cost` is `"reported"`, the hub's `UsageTail` over the transcript, priced from the
  rate card, as `turn.usage@2` (Claude Code's at the base); otherwise the part's own last reading over the transcript's
  lines, as `turn.usage@1` (Codex's at the base), from `adapterOf(agent).readUsage`, never
  `registry().get('codex')`. Claude Code (`readUsage` part, cost `reported`) and Codex (`readUsage` part, cost
  `unpriced`) keep their base readers; pi (cost `reported`, no `readUsage` part) and paseo (no part) keep recording
  none.

The fakes reuse the base's mechanism unchanged (`DEEP_HUB_TEST_FACTS`, `<agent>.facts.json` with a renamed `agent`,
`<agent>.parts.mjs` whose default export is an `AdapterParts`). Each parts module copies a shipped adapter's parts from
`packages/adapters/dist/unchecked.js` (`shipped().get(...)` without `facts` and `mapHook`), so caps and parts are the
shipped adapter's exactly. The facts folder holds a one-line module per fake re-exporting `fixtures/<agent>.parts.mjs`
by its file URL.

| Fake | Facts | Parts |
|---|---|---|
| `velmorant` | Claude Code's | Claude Code's |
| `brintavel` | Codex's | Codex's |

## The world

A home under `/tmp/d1689k-*` (a Unix socket path must fit in 104 bytes) holding `.deepbuild/` and, for the network
test, `.claude/settings.json` whose `env.ANTHROPIC_BASE_URL` is `http://127.0.0.1:<port>` for a port the test listened
on and closed, so the try is refused at once. The hub's environment drops this process's `DEEP_`, `NODE_TEST`,
`CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_` and `CURSOR_` variables and sets `HOME` and
`DEEP_HUB_TEST_FACTS`, whose folder holds copies of the shipped `claude-code`, `codex`, `pi` and `paseo` facts and the
two fakes.

Each session works in its own git repository under the home. Where its transcript lives, as
`1689-delivery-redraft` placed them: Claude Code's and `velmorant`'s at `~/.claude/projects/<cwd slug>/<id>.jsonl`,
where the base looks for a Claude-faced session's transcript; Codex's rollout at
`~/.codex/sessions/<YYYY>/<MM>/<DD>/rollout-<time>-<id>.jsonl`, where the base looks for Codex's; `brintavel`'s
rollout also in `~/.claude/projects/<cwd slug>/`, since the base checks a non-Codex agent's transcript against that
folder. Each session sends SessionStart, then UserPromptSubmit after its transcript took the prompt (a Claude-faced
one as a user entry with its `promptId`, so the base's wait for that entry ends at once; a Codex-faced one as
`task_started`, `turn_context` naming `gpt-5`, the user message), then its stop. The tests read acknowledgements and
the record through the control socket's `events.read`.

## The tests

1. `ac2-network-try.test.mjs`: with the API host refusing, Claude Code (control) sends `StopFailure` with
   `error: server_error`; its `agent.stop` is `timed_out`, owned by `you`. The fake `velmorant` does the same; its
   `agent.stop` must be `timed_out` with Claude Code's owner and signature.
2. `ac2-usage.test.mjs`, Claude-faced: Claude Code (control) and `velmorant` each have one assistant entry with the same
   model and `message.usage` in their transcript, then `Stop`. The fake's `turn.usage` must exist and match Claude
   Code's in version, model, covers, tokens and cost.
3. `ac2-usage.test.mjs`, Codex-faced: Codex (control) and `brintavel` each have one `token_count` with the same totals
   in their rollout, then `Stop`. The fake's `turn.usage` must exist and match Codex's in version, model, covers,
   tokens and cost.

## The expected base result

Both fakes register at the base and their hooks are acknowledged; only the name decides. Not run here (this job runs
no build and no test): only `node --check` was run on each file.

| Test | Base result |
|---|---|
| 1 network try | fails at `assert.equal(fakeStop.data.owner, claudeStop.data.owner)`: `velmorant`'s stop is owned by `service`, Claude Code's by `you` |
| 2 usage, Claude-faced | fails at `assert.ok(fake.usage)`: no `turn.usage` for `velmorant` within 30 s |
| 3 usage, Codex-faced | fails at `assert.ok(fake.usage)`: no `turn.usage` for `brintavel` within 30 s |

Wrong programs each test catches once the hub reads the fact or part: the name test left in place (all three);
usage given by `readUsage` alone with one reader (test 2 or 3: the version or cost differs from the control's); the
try given to any agent with a `stop` fact or `errorTurnHook` (not caught here: no negative fake; the base suites for
Codex and pi stops cover it). These tests fail on the merge base at their assertion, so they need no twin.

## Must-keep branches (for AC3's allowlist), each with its reason

- `atReserve` (476) and `olderSet`'s `reached` (1228): `agent === 'claude' ? 'claude-code' : agent` folds the legacy
  agent name `claude` into `claude-code`, the name the runner's accounts and a sync's `agents` use. It is an alias of
  one agent, not a decision about what an agent can do; it stays until `claude` stops being an accepted name, or moves
  to `ADAPTERS`' own alias table, not to a cap.

## Gaps (not driven here, with what covers them)

Each needs more than hook lines through the socket can reach in a bounded run, or no fact or cap on the base says the
same thing for every shipped agent yet:

- `taskList` (501): `agent === 'codex' ? 'codex' : 'claude'` gives pi and paseo Claude Code's `taskList` fact. The fact
  exists (`taskList` in Claude Code's and Codex's facts); the shape is `adapterOf(agent).facts.taskList`, which gives pi
  and paseo none, a change to their base behavior the implementer must show is unreachable (they write no `TodoWrite`
  or `update_plan` call) or name. Reached through open items, which need a GitHub stand-in. Covered by the open-items
  suites (`packages/hub/test/`, `tests/acceptance/` for #39 and #1018).
- `olderSet`'s text (1231): Codex's daemon wording; the fact is Codex's `daemon` (only its facts have it). Needs a sync
  landing; covered by #148's suites.
- `entryLater` (1296): a prompt waits for its transcript entry when the facts' `stop.turn.transcript` is `promptId`
  (Claude Code's alone). Observable only as timing; covered by #567's suites.
- `leasedAlone` (1392): deep-hook leased a late heavy command itself. No cap says "deep-hook runs this agent's hooks"
  for Claude Code and Codex but not Cursor; needs a replayed spool. Covered by #1015's suites.
- pi `SessionStart` reopening an ended session (1462): no fact says an agent replaces a session in its own process;
  pi's facts are the candidate home for one. Covered by pi's suites.
- the continuation resume (1876) and `loopsOfTurn` (1909): both read Claude Code's transcript shapes (the app's resume
  prompt, the turn's loop calls); `loops.facts.json` is the candidate fact. Covered by #82 and #997's suites.
- `codexStop` (1912) and `readCodexTrust` (2267): Codex's goal and heartbeat readings from its rollout, and running the
  `codex` binary for its trust of the entries; the facts' `daemon` and `process.binary` are the candidates. Covered by
  #39's suites and the trust suites.
- "Each moved family keeps its tests green" is by hand: the hub suites over these branches and a recorded run on the
  change beside the merge base's, showing no new failure.
