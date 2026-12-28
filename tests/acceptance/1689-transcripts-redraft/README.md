# Acceptance tests for #1689: the hub never branches on an agent's name (transcript reading family, a blind redraft)

Written first, blind, from issue #1689 (its body only), the design sections it links
([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces)) and base commit `0b176dd78`, by a job that never saw an
implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from
each timer's `// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, transcript reading, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-transcripts.test.mjs` (2) | both fail at their assertion: each fake's session is never checked, because the hub reads the agent's name |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches is later work |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests write hook lines to the hub's socket
themselves):

```
node --test --test-concurrency=1 'tests/acceptance/1689-transcripts-redraft/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port.

## What was read

`AGENTS.md`; the issue's body; the two design sections; `tests/agent-name-branches.json`;
`packages/hub/src/session-state.ts` (`verify`, `goneSessions`, `closedAtExit`), `core.ts` (`handleHook`: what an
unverified hook leaves out), `codex-settings.ts` (`sessionHomes`), `hookmap.ts` (`meta.transcript`, `versionOf`, the
paseo block), `answer-delivery.ts` (`checked`), `log-reads.ts` (`events.read` and its `kinds`), `paths.ts`;
`packages/adapters/src/{types,shipped}.ts`; the `transcripts`, `process`, `launch`, `events` and `providers` facts of
`adapters/{claude-code,codex,pi,paseo,cursor}.facts.json`; `tests/acceptance/1689-hook-context/`,
`tests/acceptance/1689-stop-hold/` and `tests/acceptance/1689/` for the house shape and the fake-adapter mechanism;
`tests/acceptance/1334/helpers.mjs` for the CLI's control call and how session endings are matched.

## What the base does

`SessionState.verify` decides whether a hook is checked against its session; only a checked hook creates the session,
has its transcript read, and later makes it watched (its process, by PID and start time, checked each second). Nine
name tests decide it:

- **Read at all** (`none`): `(agent === 'codex' && no transcript) || agent === 'paseo'`: such a session is checked by
  working folder and process alone, and nothing is read from a transcript.
- **Homes**: `agent === 'codex'` → `sessionHomes(root)` (`~/.codex/sessions` and the home Codex's setup recorded);
  any other → `~/.claude/projects`; a session on a host → that host's `~/.claude/projects`. `agent !== 'pi'`: pi's
  transcript may be anywhere.
- **Child**: `agent === 'codex'` and the payload's `agent_id` set and the transcript's file ending `-<agent_id>.jsonl`.
- **Resume**: `source === 'resume'`, or `agent === 'codex'` and `source === 'startup'`.
- **pi restarted**: `agent === 'pi' && session.agent === 'pi'`, a SessionStart on the same transcript whose old process
  is gone takes the session over.
- **Closed at exit**: `session.agent === 'codex'`: its process gone, the hub appends `session.end`
  (`reason: process_exited`) and a reading after `session.gone`.

So a fake adapter with Codex's facts and parts, its rollout under `~/.codex/sessions` as Codex's facts place it, is
refused by the homes test (it gets `~/.claude/projects`): never checked, never watched, no `session.gone`, no close.
A fake with paseo's facts and parts, which names no transcript as paseo's plugin doesn't, is refused by
`!isAbsolute('')`: never checked, no `session.gone`.

## The shapes chosen (the implementer builds exactly this)

Each branch reads a fact the agent's facts file already holds, except closing at exit, which gets one new fact.

- **Read at all.** A session's transcript is not read, and the session is checked by working folder and process
  alone, when its hook names no transcript and either the facts' `events` payload schemas type `transcript_path` as
  `string|null` (Codex), or the facts declare `providers` (paseo: an agent host whose providers each keep their own
  history, so it keeps none). Claude Code (`transcript_path: string`), pi and Cursor (neither) keep the base's refusal
  of a hook with no transcript.
- **Homes.** The folders a transcript must be under are the facts' `transcripts`: each `~/`-default entry of
  `transcripts.home` (with `~` the hub's home) joined to the first segment of `transcripts.path` (`projects` for
  Claude Code, `sessions` for Codex), plus, for the agent whose settings install records a home (Codex's record, as
  `sessionHomes` reads it), that recorded home's same folder. A home named by an environment variable is not read,
  as at the base. An agent whose facts hold no `transcripts` (Cursor) gets `~/.claude/projects`, the folder of the
  adapter its hooks map through (Claude Code's), as at the base. A session on a host keeps the base's host home.
- **Anywhere.** A transcript's folder is not checked for an agent whose facts declare `transcripts` and no `process`
  (pi: its package runs inside pi, whose `--session-dir` puts the file anywhere, and pi's process is what is checked).
- **Child.** A hook is a child agent's when its payload's `agent_id` is set, the facts' `transcripts.path` names a
  `{thread}` placeholder (Codex), and the transcript's file name ends `-<agent_id>.jsonl`.
- **Resume.** A SessionStart is a resume when its `source` is `resume`, or `startup` for an agent whose facts'
  `transcripts.path` names `{thread}` (a thread's identity is its payload's, so a new process starting a known thread
  binds to it).
- **pi restarted.** The takeover by a SessionStart on the same transcript after the old process is gone applies when
  both the hook's agent and the session's agent have facts that declare `transcripts` and no `process` (the same test
  as "Anywhere").
- **Closed at exit (a new fact).** `process.exitEndsSession: true` in `adapters/codex.facts.json` (with its `readBy`:
  Codex ended with Ctrl-C fires no SessionEnd, #1023, so its process ending is its session's end), added to the facts
  schema; the hub closes a gone session at exit when its agent's facts say so. No existing fact fits: `process` names
  the program and command lines, `transcripts` the files, `events`/`mapping` the hooks that do fire, and no cap is about
  a hook's absence at exit. The planted setting `leaves-codex-session-open` keeps its name and meaning.

The fakes reuse the base's mechanism unchanged: `DEEP_HUB_TEST_FACTS` names a folder holding copies of the shipped
`claude-code`, `codex`, `pi` and `paseo` facts and, per fake, `<agent>.facts.json` (the checkout's shipped facts with a
renamed `agent`, so a fact the change adds to Codex's file is the fake's too) and `<agent>.parts.mjs` (a shipped
adapter's parts, from `packages/adapters/dist/unchecked.js`, without `facts` and `mapHook`).

| Fake | Facts | Parts |
|---|---|---|
| `quessarine` | Codex's | Codex's |
| `vandrelisk` | paseo's | paseo's |

## The world

A home under `/tmp/d1689t-*` (a Unix socket path must fit in 104 bytes) that is the hub's `HOME`, with a git repository
`work` every session works in. The hub's environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`,
`GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_`, `CURSOR_` and `PI_` variables. Each session's agent process is a `sleep`
this test starts; its PID is the hook line's `ppid`. Claude Code's transcript is an empty file under
`~/.claude/projects/<work folder>/`, Codex's and `quessarine`'s an empty rollout under `~/.codex/sessions/2026/12/03/`,
each with Codex's required payload fields (`model`, `permission_mode`, `turn_id`). paseo's and `vandrelisk`'s hooks are
`agent.turn.before` and `agent.turn.after` with paseo's payload fields and no transcript. Each session sends two hooks
(the second makes its process watched). The core checks a hook against its session after the hub acknowledges it,
so the test waits, for up to 30 s, until the second hook's event (`user.ask`, or `agent.stop` for paseo's turn end)
is in the record for that session; checked or not, the hook's event is recorded. Only then is its process killed, and the record is read through `events.read`
(`session.gone`, `session.end`) with the CLI's control token, matched by session ID, polled for up to 30 s.

## The tests

1. **Codex's facts and parts**: Claude Code (control) is acknowledged, recorded gone, and not closed at exit, as at the
   base; Codex (control) is acknowledged, recorded gone and closed (`session.end`, `reason: process_exited`). The fake
   `quessarine` must be acknowledged with no error, recorded gone, and closed at exit.
2. **paseo's facts and parts**: paseo (control) is acknowledged, recorded gone with no transcript, and not closed at
   exit. The fake `vandrelisk` must be acknowledged with no error, recorded gone, and not closed at exit.

## The expected base failure

Both fakes register at the base and their hooks are acknowledged; only the name decides. Test 1 fails at
`assert.ok(gone(fakeEnds))`: `quessarine`'s rollout under `~/.codex/sessions` is outside `~/.claude/projects`, so its
session is never checked or watched and no `session.gone` is recorded. Test 2 fails at `assert.ok(gone(fakeEnds))`:
`vandrelisk` names no transcript and isn't `paseo`, so its session is never checked. The controls pass at the base.
Not run here (no slot; this job ran no build and no test).

Wrong programs each test catches once the hub reads facts: the name tests left in place (both, at the fake); homes not
taken from `transcripts` (test 1, at `quessarine`'s gone); closing at exit decided by anything Claude Code shares with
Codex, or given to every agent (test 1 at Claude Code's control, test 2 at paseo and `vandrelisk`); closing left out
for the fake (test 1, at `quessarine`'s close); "read at all" left out for the fake (test 2, at `vandrelisk`'s gone).
A hub that checks every hook naming no transcript passes test 2; that wrong program is caught only by hand (below).
These tests fail on the merge base at their assertion, so they need no twin.

## Not covered

- **Anywhere and pi restarted**: pi's hooks name their transcript through pi's own payload, and a fake with pi's facts
  would also need the hub's pi-only branch in `core.ts` (another family); not driven here. The shape binds them.
- **Child and Resume**: a SubagentStart naming a child rollout, and a second Codex process starting a known thread,
  need a resumed process whose command line matches Codex's `process.commandLines`, which a `sleep` doesn't. The shape
  binds them.
- Homes from a recorded Codex home or on a host (#999), and Cursor's and Claude Code's refusal of a hook with no
  transcript, are not driven.
- "Each moved family keeps its tests green" is by hand: the hub suites over sessions, transcripts and Codex's close
  at exit (`packages/hub/test/`, and the acceptance suites for #806, #1023, #1033, #55, #999 and #2329) and a run on
  the change beside the merge base's, showing no new failure.
