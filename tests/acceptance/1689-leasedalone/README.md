# Acceptance tests for #1689: a late heavy command's lease read by an adapter's caps

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof, and its comments), the
design sections it links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `a2a36574c`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, one comparison counted twice in `tests/agent-name-branches.json`
(`packages/hub/src/core.ts meta.agent === 'claude-code'` and `... meta.agent === 'codex'`, each losing one), so the pull
request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-leased-alone.test.mjs` (1) | fails at the `velmorrow` assertion (the hub reads the agent's name) |
| AC3 | `#1689.4556b56f` | none; this branch is judged movable, not must-keep | open |

The test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`):

```
node --test --test-concurrency=1 'tests/acceptance/1689-leasedalone/*.test.mjs'
```

`lane.json` runs the folder alone: the test starts a real hub (`deep hub run`), which binds the OTLP port, and writes a
spool file into that hub's home for it to replay. `ac2-leased-alone.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body and comments; `tests/agent-name-branches.json`; at the base, `core.ts` (`routeHook`:
`leasedAlone` and the `ran_unleased` reading, `replayed`, `replayLate`, `handleHook`, `appendReading`), `spool.ts`
(`waiting`, `replay`, the `{"v":1,"agent":` line start), `hookmap.ts` (`mapRequest`: `momentOf`, `meta.late`,
`meta.heavy`, `meta.call`; `tool.before`'s `call`), `server.ts` (`leased`, `rewrites`), `hook-replies.ts`
(`heavyReply`), `hub-shared.ts` (`noWake`, `unseenTools`, `placesItself`), `socket-adapters.ts` (`widened`, `adapterOf`,
`FOREIGN`); `crates/deep-hook/src/main.rs` (`forward`'s late path, `leased_alone`), `tables.rs` and `tables.json`
(`agents`: `claude-code` `late: rewrite`, `codex` `late: deny`, `cursor` and `grok` `runs: claude-code` with no `late`,
`caller`); `packages/pi/src/index.ts` (`sendHook` spools a late line marked `late`, with the `heavy` its matcher read,
and lets the call run); `packages/adapters/src/{types,facts,shipped}.ts` (the caps, `ADAPTERS`, `FOREIGN`); the shipped
facts files (`mapping`, `events.versions`); `packages/contracts/schemas/hook.request@3.json` (`late`, `heavy`);
`tests/acceptance/1689-singles/` and `1689-core/` for the house shape and the fake-adapter mechanism;
`tests/acceptance/1015-redraft-4644a/` (the down-hub "ran unleased" suite).

## What the base does

A heavy command (#1015) whose hook reaches the hub late is let through by the hook's sender and spooled with `late: true`
and its `heavy` entry. When the hub replays it, `routeHook` appends `session.reading {code: 'ran_unleased'}`
("`<command>` ran unleased: the hub was away when it started, so it took no cpu.slot …") unless
`meta.late && (meta.agent === 'claude-code' || meta.agent === 'codex')`. Those two run deep-hook as their command hooks,
and deep-hook, finding the hub late, leased the call itself from its own `tables.json` `agents` table: Claude Code's call
rewritten into its `deep lease` form, Codex's denied once with it. The reading's absence is the only thing the branch
changes in the record.

Per shipped agent at the base, on a late replayed heavy PreToolUse:

| Agent | Who sent the hook | What the sender did late | Reading |
|---|---|---|---|
| Claude Code | deep-hook | rewrote it into `deep lease` | none |
| Codex | deep-hook | denied it once with the `deep lease` form | none |
| pi | pi's own package (`packages/pi`) | spooled it and let it run as written | `ran_unleased` |
| paseo | paseo's own plugin | never reached: its facts map no event to the `PreToolUse` moment | - |
| Cursor, Grok | deep-hook, named by `caller` from their variables | ran it as written (no `late` entry) | `ran_unleased` |

## The shape chosen (the implementer builds exactly this)

**`leasedAlone = meta.late && !FOREIGN.has(meta.agent) && !placesItself(meta.agent)`**, with `placesItself` the
existing helper in `hub-shared.ts` (`caps.steer && caps.startTurn`, read through `adapterOf`) and `FOREIGN` the existing
set from `@deepbuild/adapters` (as `server.ts`'s `rewrites` already reads it). No new cap or fact.

Why these: what decides the reading is who ran the agent's hook when the hub was late. An agent whose own package runs
in-process and places your words itself (`steer` and `startTurn`: pi, paseo) has no deep-hook between it and the hub,
and its package lets a late call run as written; an agent whose hooks are deep-hook's commands (Claude Code, Codex) had
the call leased by deep-hook. Cursor and Grok run Claude Code's hooks and map through Claude Code's caps, but deep-hook
names them by their own variables and its table gives them no late lease, so they stay out through `FOREIGN`, which is
what that set already says ("their events are recorded under their own agent, never as Claude Code's"). Every shipped
agent keeps its base behavior:

| Agent | `FOREIGN` | `steer`, `startTurn` | `leasedAlone` | Reading, after = base |
|---|---|---|---|---|
| Claude Code | no | false, false | true | none |
| Codex | no | false, false | true | none |
| pi | no | true, true | false | `ran_unleased` |
| paseo | no | true, true | false | (never reached) |
| Cursor, Grok | yes | - | false | `ran_unleased` |

Considered and not chosen: `rewrite` (true for Claude Code only; Codex's call is denied, not rewritten, and is leased all
the same); a deny cap (none exists; every PreToolUse reply the hub sends may deny, pi's included, so it can't tell pi
apart); `holdStop` (true for exactly Claude Code and Codex, but it says a Stop hook can block, not who leases a late
call); `answerPermission` (true for paseo too). A new fact naming deep-hook's late decision per agent would duplicate
deep-hook's own `tables.json`, which is keyed by agent name in the hook binary, not the hub.

## The world

A home under `/tmp/d1689l-*` (a socket path must fit in 104 bytes) with `.deepbuild/config.json` holding the asks
settings. The hub's environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`,
`OPENAI_`, `CODEX_`, `CURSOR_`, `PASEO_`, `PI_` and `GROK_` variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose
folder holds copies of the four shipped facts files and three fakes, each `<name>.facts.json` written at the test's start
as a copy of a shipped agent's facts with `agent` renamed, and `<name>.parts.mjs` re-exporting the fixture that copies
that agent's shipped parts (`shipped().get(...)` without `facts` and `mapHook`):

| Fake | Facts and parts | `steer`, `startTurn` | Expected |
|---|---|---|---|
| `velmorrow` | Codex's | false, false | no reading, as Codex |
| `tarnquill` | Claude Code's | false, false | no reading, as Claude Code |
| `brisvane` | pi's | true, true | the reading, as pi (control) |

Each session works in its own plain folder (no repo: nothing here reads one). Each sends its start hook live to the
hub's socket (`SessionStart`, or pi's `session_start` for `brisvane`) with the test process's pid, since no deep tool is
bound and no stand-in is needed. Then one late heavy call per session is written, as deep-hook and pi's package spool
it, into `<home>/.deepbuild/spool/spool.jsonl` (staged and renamed in, so the hub never reads half a file): a
`hook.request@3` line with `late: true`, `matched: []`, `heavy {name: 'cargo test', kinds: [], form: 'deep lease --
cargo test --workspace'}` and the agent's own PreToolUse (`PreToolUse` with `Bash`, or pi's `tool_call` with `bash`)
whose `tool_input.command` is `cargo test --workspace`. The running hub replays it (its spool watch, or its 2 s spool
beat). The test waits for each call's `tool.before` (by `tool_use_id`) in the record: `routeHook` awaits the reading
before the call's events are appended, so once all five are there every reading that will be appended is. The record is
read through `events.read` with the control token.

Transcripts: Claude Code's sits under `~/.claude/projects/<cwd slug>/`, Codex's rollout under
`~/.codex/sessions/<y>/<m>/<d>/` with its `session_meta`; each fake's under `~/.claude/projects/<cwd slug>/`, where the
base's `verify()` looks for every name but `codex` and `pi` (`1689-singles/` found this). The reading is appended before
`verify()` runs, so whether a session verifies doesn't change what this test reads.

## The test

**A late replayed heavy command**: Codex, Claude Code, `velmorrow`, `tarnquill` and `brisvane` each start, then each has
one late `cargo test --workspace` replayed from the spool. Codex's and Claude Code's sessions get no `ran_unleased`
reading; `brisvane`'s gets one; `velmorrow`'s and `tarnquill`'s must get none.

## Expected base result (not run here; another job runs it on the base)

Fails at `assert.equal(reads('velmorrow'), false, …)`: at the base `leasedAlone` is true only for the names `claude-code`
and `codex`, so `velmorrow`'s replayed call is read as `ran unleased`. The Codex, Claude Code and `brisvane` assertions
before it pass. (`tarnquill`'s, after it, would fail the same way.)

Wrong programs it catches once the hub reads the caps: the name test left in place (at `velmorrow`); `leasedAlone` for
every late agent, or `rewrite`/`answerPermission`-style caps that take in pi (at `brisvane`); no `leasedAlone` at all
(at Codex); `rewrite` alone (at Codex).

## Gaps

- pi itself is not driven; `brisvane` carries its facts and caps. Real pi's late spool (#1854) is in its own suites.
- Cursor and Grok are not driven: the hub records them under their own names only from a Claude Code payload carrying
  their fields (`payloadCaller`), and they keep the reading through `FOREIGN`, unchanged from the base.
- paseo is not driven: its facts map nothing to the `PreToolUse` moment, so no late heavy call of its reaches the branch.
- deep-hook's own late lease (`leased_alone`) is not exercised: this test reads only what the hub records of a line
  deep-hook would have spooled.
