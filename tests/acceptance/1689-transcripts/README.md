# Acceptance tests for #1689: the hub never branches on an agent's name (transcript-reading family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces)) and base commit `0b176dd78`, by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from
each timer's `// deadline:` marker.

This suite covers one family of the issue's several, transcript reading, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-transcripts.test.mjs` (2) | both fail at their assertion at the fake (the hub reads the agent's name) |
| AC3 | `#1689.4556b56f` | none | open: later work |

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; hook lines go to the socket straight from the test):

```
node --test --test-concurrency=1 'tests/acceptance/1689-transcripts/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub, which binds the OTLP port.

## What was read

`AGENTS.md`; the issue's body; the two design sections; `tests/agent-name-branches.json`;
`packages/hub/src/session-state.ts` (`verify`, `goneSessions`, `closedAtExit`), `core.ts` (`handleHook`: how
`verify` makes an event `unverified`), `codex-settings.ts` (`sessionHomes`), `adapter-facts.ts` (`ownProcess`,
`adapterOf`), `process-versions.ts`, `hub-control.ts` (`events.read`), `packages/record/src/index.ts` (the
`unverified` mark); `packages/adapters/src/types.ts`; `adapters/{claude-code,codex,pi,paseo}.facts.json`
(`transcripts`, `process`, `mapping`, `events`); `tests/acceptance/1689/`, `1689-hook-context/`, `1689-stop-hold/`
for the house shape, `1023/` README for the closed-at-exit route, `1334/helpers.mjs` for `events.read`.

## What the base does

`SessionState.verify` decides by name:

- `meta.agent === 'codex' && !meta.transcript` or `meta.agent === 'paseo'`: the session is checked with no transcript.
- Homes: Codex's are `sessionHomes(root)` (`~/.codex/sessions` and setup's recorded home's `sessions`); every other
  agent's is `~/.claude/projects` (a host session's is the host home's `.claude/projects`, by no name).
- `meta.agent !== 'pi'`: pi's transcript is not required under any home.
- `meta.agent === 'codex' && agent_id` and the transcript ending `-<agent_id>.jsonl`: a child's rollout.
- `meta.agent === 'codex' && source === 'startup'`: a SessionStart counts as a resume.
- `meta.agent === 'pi' && session.agent === 'pi'`: pi's SessionStart from a new process takes its session over once
  the old process is gone.

`goneSessions`: `session.agent === 'codex'`: a watched process exiting closes the session (`closedAtExit`: a
`session.end` with `reason: "process_exited"` and a reading).

So a fake adapter with Codex's facts and parts has its rollout under `~/.codex/sessions` judged against
`~/.claude/projects` (recorded unverified), and is never closed at exit.

## The shapes chosen (the implementer builds exactly this)

Every branch reads the adapter its hooks map through (`adapterOf(meta.agent)`, or `session.agent`'s), its facts or
parts. Behavior for claude-code, codex, pi, paseo and cursor stays exactly as at the base.

- **No transcript** (`codex && !transcript`, `paseo`): a session is checked without a transcript when its facts'
  `transcripts.conformance` ends in `/none` (paseo's `paseo/transcripts/none`), or when the hook carries no transcript
  path and the facts' `events` schema for the event types `transcript_path` as `string|null` (Codex's). Existing facts.
- **Homes** (`codex ?`): an agent's homes are its facts' `transcripts.home` entry starting `~/`, joined with the
  leading fixed folder of `transcripts.path` (Claude Code: `~/.claude/projects`; Codex: `~/.codex/sessions`; pi:
  `~/.pi/agent/sessions`), plus, for Codex as at the base, setup's recorded home's same folder (`sessionHomes`, read
  where setup records one). A host session's home stays `.claude/projects` under the host's home. Existing fact.
- **pi's anywhere** (`!== 'pi'`): a new fact, `transcripts.anywhere: true` in pi's facts (with the schema's field),
  meaning the file may be put anywhere (`--session-dir`); such a session's transcript is not checked against its
  homes. New because no existing fact says where a transcript may not be: pi's `home` and `path` look like the others',
  and its missing `process` fact means something else (no PATH binary to read).
- **Thread sessions** (`codex` in the child rollout, the `startup` resume, and `session.agent === 'codex'` at exit):
  an adapter whose facts' `mapping.SessionStart.data` carries `thread` (Codex's: `"thread": "thread_id"`; no other
  shipped adapter's does) keeps sessions as threads, whose identity is the payload's. For such an adapter: a
  SessionStart with `source` `startup` counts as a resume; a hook whose `mapping.common.subagent` field is set and whose
  transcript ends `-<that value>.jsonl` is a child's rollout; and a watched process exiting with no SessionEnd closes
  the session (`closedAtExit`, the reading's words unchanged). Existing fact.
- **pi's restart** (`pi` and `session.agent === 'pi'`): the same `transcripts.anywhere` fact, read for both the hook's
  agent and the session's.
- No new cap or part. The planted wrong program `leaves-codex-session-open` keeps its name and now leaves any thread
  session open.

The fake reuses the base's mechanism: `DEEP_HUB_TEST_FACTS` with `brintavel.facts.json` (Codex's facts, `agent`
renamed) and `brintavel.parts.mjs` re-exporting `fixtures/brintavel.parts.mjs`, which copies Codex's parts from
`packages/adapters/dist/unchecked.js` without `facts` and `mapHook`.

## The world

A home under `/tmp/d1689t-*` that is each process's `HOME`, a git repository `work`, and a hub (`deep hub run`) whose
`DEEP_HUB_TEST_FACTS` folder holds copies of the shipped claude-code, codex, pi and paseo facts and the fake. Hook
lines are sent to `hub.sock` as deep-hook sends them; Codex-faced payloads carry Codex's required `model`,
`permission_mode`, `source` and `turn_id`. A session's agent process is a `sleep` the test starts and ends by its PID
(SIGINT); a hook names it as `ppid`. Events are read through `events.read` with the CLI's token.

## The tests

1. **Homes**: Codex (control) and the fake each run SessionStart and UserPromptSubmit in two sessions, one with its
   rollout under `~/.codex/sessions/2026/12/03/`, one under `~/elsewhere/`. Under the home, both sessions'
   `session.start` and `user.ask` carry no `unverified` mark; outside it, both carry it.
2. **Closed at exit**: Claude Code (control) runs a turn with its transcript under `~/.claude/projects`, its process
   ends, and the record gets its `session.gone` (BLOCKED if not in 60 s). Codex (control) and then the fake each run a
   turn with the rollout under `~/.codex/sessions` and their process ends with no SessionEnd: each gets a `session.end`
   with `reason: "process_exited"` within 60 s. Claude Code's session then holds no `session.end`.

## The expected base failure

The fake registers and its hooks are acknowledged; only the name decides. Test 1 fails at the fake's first session:
its events carry `unverified` (its rollout is judged against `~/.claude/projects`). Test 2 fails at the fake: no
`session.end` within 60 s (unverified, and not Codex by name). The controls pass at the base. Not run here (no slot;
this job runs no build and no test): only `node --check` on each file.

Wrong programs caught once the hub reads facts: the name left in place (both, at the fake); no home check for any
non-Claude adapter (test 1, the fake outside its home); every adapter closed at exit (test 2, Claude Code). These tests fail on the merge base at their assertion, so they need no twin.

## Not covered

- pi's `transcripts.anywhere` (both the home skip and the restart) needs a facts field the base schema refuses, so no
  fake can register with it at the base; the shape binds it, and the pi suites stay green by hand.
- The no-transcript case (`transcript_path` null, paseo's `/none`), the child rollout and the `startup` resume are
  bound by the shape but not driven: each needs a session already checked plus a second process or a SubagentStart,
  past this job's budget.
- A Claude Code transcript under `~/.codex/sessions` (pooled homes) is not driven.
- "Each moved family keeps its tests green" is by hand: `tests/acceptance/806/`, `1023/`, `1033/`, `2329/`, `55/` and
  the hub suites over `session-state.ts`.
