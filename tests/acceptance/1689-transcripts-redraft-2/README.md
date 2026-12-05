# Acceptance tests for #1689: the hub never branches on an agent's name (transcript-reading family, blind redraft)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and the hub reads those
declarations, never an agent's name) and base commit `0b176dd78`, by a job that never saw an implementation, another
draft of this family, or the issue's comments. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files
hold no comments (the comment ratchet's ceiling for a new file is 0) apart from each timer's `// deadline:` marker, so
what they would say is here.

This suite covers one family of the issue's several, transcript reading, and only AC2, so the pull request says
`Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC2 | `#1689.a9974a50` | `ac2-transcripts.test.mjs` (2) | both expected to fail at an assertion on a fake (not run here; see "The expected base failure") |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-transcripts-redraft-2/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port.
`ac2-transcripts.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body; the two design sections (outline and the parts on adapters); `tests/agent-name-branches.json`
(its nine `session-state.ts` entries); `packages/hub/src/session-state.ts` (`verify`, `goneSessions`, `closedAtExit`,
`sessionOver`), `codex-settings.ts` (`sessionHomes`), `adapter-facts.ts` (`ownProcess`), `socket-adapters.ts`
(`widened`, `adapterIn`), `hookmap.ts` (`mapRequest`, `payloadCaller`, `versionOf`), `core.ts` (`handleHook`,
`appendHookDrafts`, where `verified` comes from `verify` and is stamped on every hook event), `log-reads.ts` (`events.read`
and its `verified` field), `hub-shared.ts` (`isUnder`, `manyThreads`), `answer-delivery.ts` (`tokenTaken`, `checked`),
`beat.ts`; `packages/adapters/src/types.ts` (`AdapterCaps`, `AdapterParts`); `adapters/{claude-code,codex,pi,paseo}.facts.json`
(`transcripts`, `events`, `mapping`, `process`, `launch`, `versions`); `packages/hub/test/gone-watch.test.ts` (how a
process that hooks name is watched); `tests/acceptance/1689/`, `1689-hook-context/` and `1689-stop-hold/` (README,
helpers, fixtures, lane) for the house shape and the fake-adapter mechanism; `scripts/wait-ratchet.mjs`.

## What the base does

`SessionState.verify` decides whether a hook is checked against its session, and so whether its events are recorded
`verified`; `goneSessions` decides what a watched session's process exit does. Nine comparisons on the agent's name:

1. **No transcript** (`meta.agent === 'codex' && !meta.transcript`, `meta.agent === 'paseo'`): a Codex hook with no
   `transcript_path` and every paseo hook are checked by working folder and process tree alone; any other agent's hook
   with no absolute transcript path is unverified.
2. **The homes** (`meta.agent === 'codex' ? sessionHomes(root) : [~/.claude/projects]`): a Codex transcript must be under
   `~/.codex/sessions` or `<home setup recorded>/sessions`; every other name's (a fake's too) under `~/.claude/projects`.
3. **Anywhere** (`meta.agent !== 'pi'`): pi's transcript is under no home check (`--session-dir` puts it anywhere).
4. **A child's rollout** (`meta.agent === 'codex' && agent_id && transcript ends -<agent_id>.jsonl`): a Codex
   SubagentStart naming the child's rollout belongs to the root's session and never establishes one.
5. **A resume** (`meta.agent === 'codex' && source === 'startup'`): any Codex SessionStart of a known session counts as
   a resume, as `source: resume` does for every agent; with a command line its `process.commandLines` match and the old
   process gone or the session ended, the session is bound to the new process.
6. **pi's restarted session** (`meta.agent === 'pi' && session.agent === 'pi'`): a pi SessionStart naming the session's
   file takes the session over once its old process is gone.
7. **Closed at exit** (`session.agent === 'codex'`): a watched Codex session whose process exits gets `session.gone`
   and then `session.end` (`reason: process_exited`), a reading, and its waiting answers moved on; any other agent's
   only `session.gone`.

So at the base a fake registered through `DEEP_HUB_TEST_FACTS` with Codex's facts and parts is checked as Claude Code
is: its rollout under `~/.codex/sessions` and its hook with no transcript are unverified, a transcript under
`~/.claude/projects` is verified, and its process's exit never closes its session.

## The shapes chosen (the implementer builds exactly this)

Every branch reads the adapter the hook's agent maps through (`adapterOf(meta.agent)`, for a session
`adapterOf(session.agent)`), never the name. "The newest events" below means the entry of the adapter's `events.versions`
for the newest version in its facts' `versions`. Six of the seven decisions read facts the shipped adapters already
declare; one needs a new optional field. No new cap, part, file or variable.

1. **No transcript, from `events`.** If no event in the newest events lists `transcript_path` (in `required` or
   `optional`), the adapter's sessions keep no transcript: every hook is checked without one (paseo). If an event there
   types it `string|null`, a hook whose `transcript_path` is null, absent or empty is checked without one (Codex).
   Otherwise a hook needs an absolute transcript path (Claude Code, pi, and Cursor and Grok through Claude Code's).
2. **The homes, from `transcripts`.** A transcript must be under `<home>/<first segment of transcripts.path>` for each
   home: the `~/`-entry of `transcripts.home` with `~` the hub's home directory, plus any home setup recorded for that
   adapter. Claude Code: `~/.claude/projects`; Codex: `~/.codex/sessions` plus `<recorded home>/sessions`. Where setup
   keeps a recorded home is the settings-install family's; until it moves, the recorded home is Codex's setup record as
   `sessionHomes` reads it, for the adapter whose `transcripts.home` names the variable that record keeps
   (`CODEX_HOME`). `transcripts.archived` adds no home (an archived rollout is not accepted, as at the base). A session
   on a host keeps `<host home>/.claude/projects`, as at the base (no name branch).
3. **Anywhere, a new fact `transcripts.dirFlag`.** pi's facts gain `"dirFlag": "--session-dir"`: the launch flag that
   puts a session's file in any folder. An adapter whose `transcripts` names a `dirFlag` has no home check; its hooks
   are checked by folder and process. The facts schema version pi's file names gains the optional string field. Why
   new: no fact the base declares says a transcript may sit outside its home; `transcripts.home` and `path` say only
   where it sits by default, and pi's facts have no `process` fact to stand for "its process is what is checked".
4. **A child's rollout, from `mapping`.** A hook is a child's when the adapter's `mapping` has an entry of kind
   `subagent.start` (its child start names the child's own transcript; Codex's `SubagentStart`), the payload's
   `agent_id` is set, and the transcript ends in `-<agent_id>.jsonl`. Claude Code maps no `subagent.start`.
5. **A resume, from `mapping`.** A SessionStart counts as a resume when its `source` is `resume`, or when the adapter's
   `mapping` entry for its start (the entry of kind `session.start`) maps a `thread`: the thread the payload names is the
   session's identity, so any start of a known one resumes it (Codex's maps `thread: thread_id`; Claude Code's and pi's
   don't). The command-line check stays `ownProcess` (`process.commandLines`).
6. **pi's restarted session, from `process`.** A SessionStart naming the session's transcript takes a session whose old
   process is gone over when the session's agent is the hook's agent and the adapter it maps through declares no
   `process.commandLines` (no start can be checked against a command line, so the file is what binds it): pi. Paseo
   declares none either but maps no SessionStart; Cursor maps through Claude Code's adapter, which declares them.
7. **Closed at exit, from `events` and `mapping`.** A watched session whose process exits is closed (the base's
   `closedAtExit`: `session.end` with `reason: process_exited`, its reading, its waiting answers moved on) when the
   adapter's `mapping` maps an event to `session.end` that the newest events don't list: the agent's covered versions
   never send the end the facts can read (Codex maps `SessionEnd`, and no covered Codex version lists it). Claude Code
   and pi list theirs; paseo maps none. The reading's words stay the base's.
   `leaves-codex-session-open` still plants the wrong program for every such adapter.

The shipped agents keep the base's behavior under each rule: the readings above give Codex, Claude Code, pi, paseo,
Cursor and Grok exactly the base's answers. The fakes reuse the base's mechanism unchanged (`DEEP_HUB_TEST_FACTS`,
`<agent>.facts.json` a shipped file with only `agent` renamed, `<agent>.parts.mjs` whose default export is a shipped
adapter's parts, `facts` and `mapHook` left out, read from `packages/adapters/dist/unchecked.js` at load time so the
caps are exactly the shipped ones'):

| Fake | Facts | Parts |
|---|---|---|
| `thessarine` | Codex's | Codex's |
| `morvalique` | Claude Code's | Claude Code's |

## The world

A home under `/tmp/d1689t-*` (a Unix socket path must fit in 104 bytes) holding `.deepbuild/`, a git repository `work`
every session works in, and, per session, an empty transcript where the case puts it: Codex-style at
`~/.codex/sessions/2026/12/03/rollout-2026-12-03T09-00-00-<session>.jsonl`, Claude Code-style at
`~/.claude/projects/<work with each non-alphanumeric character as ->/<session>.jsonl`. No setup runs, so no home is
recorded. The hub's environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `CODEX_`, `PI_`,
`CURSOR_` and billing variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose folder holds copies of the shipped
`claude-code`, `codex`, `pi` and `paseo` facts (the parser's warm-up reads every shipped adapter; the controls are real
agents) and the two fakes.

Each session's agent process is a `sleep` this test starts; its hook lines name that process as `ppid`, as deep-hook
names the agent that ran it, and go to the hub's socket as deep-hook sends them (the hub's first line, the request, the
acknowledgement, the reply). Codex-faced payloads carry Codex's required `model` and `permission_mode` (and `turn_id` on
a prompt); Claude Code-faced ones Claude Code's fields. What is read is the record, through `events.read` with the CLI's
control token: each event's `session`, `kind`, `data` and `verified`.

## The tests

1. **The homes and no transcript.** Each session sends one SessionStart. Controls: Codex with its rollout under
   `~/.codex/sessions` (verified), with `transcript_path: null` (verified) and with a transcript under
   `~/.claude/projects` (unverified); Claude Code with its transcript under `~/.claude/projects` (verified), a rollout
   under `~/.codex/sessions` (unverified) and no `transcript_path` (unverified). The fake `thessarine` repeats Codex's
   three and must be recorded as Codex's are; `morvalique` repeats Claude Code's three and must be recorded as Claude
   Code's are.
2. **Closed at exit.** Codex, Claude Code, `thessarine` and `morvalique` each start a session with a transcript in its
   own home, SessionStart then UserPromptSubmit from its own `sleep`, so the hub watches that process. Every `sleep` is
   killed with no SessionEnd. Within 30 s each session must be recorded `session.gone` once; Codex's and `thessarine`'s
   must also be closed, one `session.end` with `reason: process_exited`; Claude Code's and `morvalique`'s get none.

## The expected base failure

Not run by this job (no machine slot; no build, test or script was run). Expected, from the base's code:

1. Every control passes, and `morvalique`'s three pass (any name but Codex's is checked as Claude Code's). The test
   fails at `thessarine`'s first case: `thessarine's session start with its rollout under ~/.codex/sessions was recorded
   unverified; it must be verified, as codex's is` (homes 2: a fake's transcript must be under `~/.claude/projects`).
   Its `transcript_path: null` case would fail next (rule 1), and its `~/.claude/projects` case after that.
2. The controls pass (Codex's session gone and closed, Claude Code's only gone). `thessarine`'s hooks are unverified at
   the base (as test 1 shows), so its process is never watched and the test fails, after its 30 s bound, at
   `thessarine's session ... was not recorded gone`. Were its hooks verified, it would fail at `was not closed when its
   agent's process exited` (rule 7 by name).

Wrong programs each catches on the change: the homes still by name (test 1 at `thessarine`'s rollout; test 2 at its
gone); no transcript still by name (test 1 at `thessarine`'s null case); every agent given every home (test 1 at
Claude Code's rollout case); every missing transcript accepted (test 1 at Claude Code's no-transcript case); a
`string`-typed `transcript_path` read as nullable (same); closed at exit still by name (test 2 at `thessarine`'s end);
every agent closed at exit (test 2 at Claude Code's). These tests fail on the merge base at their assertions, so they
need no twin.

## Not covered

- **Anywhere** (rule 3) needs the new `dirFlag` field, which the base's facts schema refuses, so a fake declaring it
  can't register at the base and a test could not fail at its assertion there. The shape binds it; by hand, pi's
  transcript outside `~/.pi/agent` stays verified.
- **A child's rollout** (rule 4), **a resume** (rule 5) and **pi's restarted session** (rule 6) need a process whose
  command line the facts' `process.commandLines` match, a second hub-bound process with the same session, or a
  SubagentStart after a root session; each would pass or fail on the base for reasons other than the name, through
  surfaces (the process table's command lines) this suite doesn't drive. The shape binds them; the hub suites over
  them (`packages/hub/test/` files that resume Codex or Claude Code sessions, send Codex `SubagentStart`, or restart a pi
  session) stay green by hand.
- `core.ts`'s `meta.event === 'SessionStart' && meta.agent === 'pi'` (`session.ended = false`) is `core.ts`'s, not
  `session-state.ts`'s; it is another family's.
- The reading's words at a fake's exit, and the waiting answers moved on, are not read here.
- "Each moved family keeps its tests green" is by hand: the hub suites over verification, gone sessions and transcript
  reading (`packages/hub/test/`, among them `gone-watch.test.ts`) and a recorded run of them on the change beside the
  merge base's, showing no new failure.
