# Acceptance tests for #1689: a prompt's late transcript entry awaited by an adapter's facts (the `entryLater` family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and nothing in the hub
branches on an agent's name) and base commit `fb3c531bf`, by a job that never saw an implementation. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments apart from each timer's
`// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several: the line in `packages/hub/src/core.ts` `entryLater` (#567) whose
two comparisons are the `tests/agent-name-branches.json` entries `packages/hub/src/core.ts meta.agent !== 'claude-code'`
(count 1) and `packages/hub/src/core.ts meta.agent !== 'claude'` (count 1). Both leave when it moves, so the pull
request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-entry-later.test.mjs` (1) | fails at the fake's `from` assertion (the hub reads the agent's name) |
| AC3 | `#1689.4556b56f` | none: this branch is not judged must-keep | open |

Each test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the test sends hook lines to the hub's socket itself, so
deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-entrylater/*.test.mjs'
```

`lane.json` runs the folder alone: the test starts a real hub (`deep hub run`), which binds the OTLP port and its
socket under its own home, and agent stand-in processes the hub checks each session's process against.
`ac2-entry-later.test.mjs` is listed as slow (each prompt is held up to the hub's 3 s for its entry).

## What was read

`AGENTS.md`; the issue's body; `tests/agent-name-branches.json`; at the base, `core.ts` `entryLater`, its one caller
`routeHook` (a prompt hook whose entry isn't written is set aside in `unplaced` until the session's next hook or
`PROMPT_PLACE_MS`, 3 s, then handled by `placeHeld`), `placeHeld`, `handleHook` (the session must be verified for
`enrich` to get it) and `enrich`'s `user.ask` branch (the origin `from` is `mappedHook(meta, draft, fields, [entry])`,
the entry found by `turnFrom` joining the hook's `prompt_id` to a transcript line's `promptId`; no entry gives the
facts' `otherwise`, `unknown`, and an `unknown` prompt opens no task); `hub-shared.ts` (`childPrompt`,
`PROMPT_PLACE_MS`); `turn-loops.ts` (`turnFrom`); `hookmap.ts` (`mappedHook`: `ADAPTERS[agent] ?? 'claude'`, so a fake's
origin is read by Claude Code's adapter); `session-state.ts` `verify` (a non-Codex, non-pi transcript must sit under
`~/.claude/projects`, and the hook's `ppid` must be a live process); `socket-adapters.ts` and `adapter-facts.ts`
(`widened`, `DEEP_HUB_TEST_FACTS`, `adapterOf`, `nameIn`, `factsOf`); `packages/adapters/src/facts.ts` (`ADAPTERS`,
`FOREIGN`); `mapping.UserPromptSubmit` and `stop.turn` of `adapters/{claude-code,codex,pi,paseo}.facts.json`;
`packages/contracts/schemas/adapter.facts@2.json` (`origin.join`, required `payload` and `transcript`); the corpus
transcript `adapters/corpus/claude-code/2.1.308/tools/transcript.jsonl` for a typed prompt's user entry
(`turnOrigin: "human"`); `tests/acceptance/1689-singles/` and `1689-core/` for the house shape, the fake-adapter
mechanism and the stand-in.

## What the base does

`entryLater` decides whether a `UserPromptSubmit` waits for its transcript entry: it does when the hook carries a
`prompt_id` and a transcript, isn't a child's prompt (`childPrompt`), the agent is `claude-code` or `claude`, the
session hasn't already read that prompt, and the transcript's last 4 MiB hold no line with that ID and `"promptId"`.
While it waits, the prompt is held (its hook's reply too) until the session's next hook or 3 s; then the origin is read
from whatever the transcript holds. So a Claude Code prompt whose entry lands within that time gets its real origin
(`person` for `turnOrigin: "human"`); without the wait it is `unknown`.

Every other agent gets no wait: Codex (its prompts carry no `prompt_id`, and its facts' origin is `person` unless the
prompt is a heartbeat, with no join), pi and paseo (no `UserPromptSubmit` event in their mapping; their facts have
`install`, so `mappedHook` reads nothing for them), Cursor and Grok (`FOREIGN`: their hooks map through Claude Code's
facts, but their origin is never joined, `mappedHook` is skipped for them, and they never reached this branch), and any
fake. A fake with Claude Code's facts and parts registered through `DEEP_HUB_TEST_FACTS` is handled at once, before its
entry is written, and its prompt is recorded `from: 'unknown'`, though its facts read the origin by the same join.

## The shapes chosen (the implementer builds exactly this)

No new cap, fact, part, file or variable; no schema change.

- **`entryLater`'s name test** (`meta.agent !== 'claude-code' && meta.agent !== 'claude'`) becomes a read of the
  existing fact `mapping.UserPromptSubmit.origin.join`: a prompt waits for its entry only when the agent is not
  `FOREIGN` and the facts of the adapter its hooks map through (`adapterOf(meta.agent)`, i.e. `factsOf(meta.agent)`)
  have an object at `mapping.UserPromptSubmit.origin.join` (the facts read the prompt's origin by joining a payload
  field to a transcript entry, so that entry must be there to read it). Every other condition of the line is
  unchanged.
- Each shipped agent keeps its base behavior: Claude Code's facts have `join: { payload: "prompt_id", transcript:
  "promptId" }` (waits); the alias `claude` maps through `ADAPTERS` to the same adapter (waits, as the base includes
  it); Codex's facts have an origin with no `join` (no wait); pi's and paseo's map no `UserPromptSubmit` (no wait);
  Cursor and Grok are `FOREIGN` (no wait, as on the base, though they map through Claude Code's facts).
- Why this fact and not `stop.turn.transcript === 'promptId'` (which `1689-core/` named): the wait exists so the
  prompt's origin can be read, and the origin's join is what reads it; `stop.turn` says how a stop finds its turn, a
  different reading that today happens to name the same field. Both give the same answer for every shipped agent.

## Must-keep judgement

Not must-keep: the fact exists in every shipped agent's facts (present or absent) and says the same thing the name
said, so the line leaves the allowlist.

## The world

A home under `/tmp/d1689e-*` (a socket path must fit in 104 bytes) holding `.deepbuild/`. The hub's environment drops
this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`, `ANTHROPIC_`, `OPENAI_`, `CODEX_`, `CURSOR_`, `PASEO_` and
`PI_` variables and sets `HOME` and `DEEP_HUB_TEST_FACTS`, whose folder holds copies of the shipped `claude-code`,
`codex`, `pi` and `paseo` facts and one fake:

| Fake | Facts | Parts |
|---|---|---|
| `tessavorn` | Claude Code's, `agent` renamed | Claude Code's (`shipped().get('claude')` without `facts` and `mapHook`, from `packages/adapters/dist/unchecked.js`) |

The facts folder holds a one-line module re-exporting `fixtures/tessavorn.parts.mjs` by its file URL. Each session
works in its own git repo under the home; its transcript is an empty file at
`~/.claude/projects/<cwd slug>/<session id>.jsonl`, where the base's `verify()` looks for any agent but Codex and pi,
so the fake's session verifies on the base as Claude Code's does (if the transcript family later moves where a fake's
transcript is looked for, a redraft moves the file). Each session's hooks carry as `pid` and `ppid` the pid of its own
agent stand-in (`fixtures/agent.mjs`, from `1689-singles/`), a live process the hub's `verify` reads the start time
of; the stand-in opens no connection here. Hook lines go to the hub's socket as deep-hook sends them; the record is
read through `events.read` with the control token.

## The test

`ac2-entry-later.test.mjs`: Claude Code (control), then `tessavorn`, each send `SessionStart`, then `UserPromptSubmit`
with a fresh `prompt_id`, its transcript still empty. One second after the hook is sent (inside the 3 s hold), the test
appends the prompt's user entry with that `promptId` and `turnOrigin: "human"`, shaped as the corpus shows, then waits
for the hook's reply and for the session's `user.ask` in the record. Claude Code's `user.ask` must have `from:
'person'`; so must the fake's.

## Expected base result (not run here: this job runs no build and no test; only `node --check` was run on each file)

| Test | Base result |
|---|---|
| `ac2-entry-later.test.mjs` | fails at the last assertion, `assert.equal(fake.ask.data?.from, 'person', …)`: the fake's prompt is handled before its entry is written and recorded `from: 'unknown'`. Every Claude Code assertion before it passes (held, then placed by the 3 s timer with the entry present). |

The test fails on the base at its assertion, so it needs no twin. Wrong programs it catches once the hub reads the
fact: the name test left in place (at the fake); no wait for anyone (at Claude Code); a fact the fake's copy doesn't
carry the same as Claude Code's (at the fake).

## Gaps

- **No control for an agent that must not wait.** Not waiting is visible only as timing (the hook's reply comes back
  without the hold), and the origin of a Codex, pi, paseo, Cursor or Grok prompt doesn't depend on the wait, so a wrong
  program that waits for every agent's prompt is not caught here. Covered by #567's suites and the Codex, Cursor and pi
  prompt suites staying green.
- **The alias `claude`** is not driven; the shape keeps it through `ADAPTERS`, as the base does.
- **The timing**: the entry is written 1 s after the hook is sent. On a hub so loaded that it handles the fake's hook
  more than 1 s late, the base would read the entry and the test would pass on the base; a base run that passes is
  that, not a proof.
