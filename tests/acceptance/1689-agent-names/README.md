# Acceptance tests for #1689: the hub never branches on an agent's name (agent names in words and resume commands)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and the hub reads
those declarations, never an agent's name) and base commit `78ec768d5`, by a job that never saw an implementation.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments but each timer's
`// deadline:` line, so what they would say is here.

This suite covers one family of the issue's several, an agent's name in words and the command that resumes its
session, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (the lint's suite is `tests/acceptance/1689/`) | not touched |
| AC2 | `#1689.a9974a50` | `ac2-resume.test.mjs` (2) | both fail at their assertion (below) |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches is later work |

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-agent-names/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port.

## What was read

`AGENTS.md`; the issue's body; the two design sections; `tests/agent-name-branches.test.mjs` and its list (the
entries `canvas.ts agent === 'claude-code'`, `canvas.ts agent === 'codex'`, `work.ts agent === 'claude-code'`,
`work.ts agent === 'codex'`, `verdict-chat.ts f.agent === 'codex'`); `packages/hub/src/{canvas,hub-canvas,work,
verdict-chat,core,hookmap,hook-replies,socket-adapters,adapter-facts,turn-loops}.ts` where those sites are and where
their words reach a person; `packages/adapters/src/{facts,index,unchecked,types}.ts` and `adapters/index.mjs`'s origin
rules; `adapters/{claude-code,codex,pi,paseo}.facts.json`, `adapters/install.json`; the schemas
`packages/contracts/schemas/adapter.facts@{2,9,13,14}.json`; `crates/deep-show/src/{main,hub,review}.rs` (where the
canvas core uses a session's name); `tests/acceptance/1689/` (house shape and the fake-adapter mechanism) and
`tests/acceptance/83/{status.test.ts,helpers.ts}` (a status question sent through hooks).

## What the base does

Three hub sites write an agent's words by branching on its name:

- `verdict-chat.ts` `statusAnswer`: the answer to a person's status question ("still going?", "all done?", "what's
  next?", "anything for me?", typed into a session) ends with
  `work: <worktree> · session <id8> (<agent>) · resume: <command> · deep://sessions/<id>`, where the command is
  `codex resume <id>` when the agent is `codex` and `claude --resume <id>` for every other agent, pi's and paseo's
  included. The core sends it as the UserPromptSubmit reply that blocks the prompt (`{"decision":"block","reason":...}`),
  so it shows in the agent's chat and never reaches the model.
- `canvas.ts` `nameOf`: the name an agent's outline shows on the canvas (the world `hub-canvas.ts` gives the canvas
  core, `deep-show`): `Codex: <id8>`, `Claude Code: <id8>`, else `<agent>: <id8>`.
- `work.ts` `agentName`: the agent in the standing run's breaker ask and the per-issue breaker ask ("attempt 3: Claude
  Code on <model>, ...").

`DEEP_HUB_TEST_FACTS` (only tests set it) already registers a fake adapter at this base: a facts file in the folder
whose `agent` names no shipped adapter, beside an `<agent>.parts.mjs` whose default export is an `AdapterParts`
(`socket-adapters.ts` `widened()`).

## The shapes chosen (the implementer builds exactly this)

**The name in words is `entries.name`**, a field the facts already hold and every facts schema the shipped files name
already requires inside `entries`: `adapters/claude-code.facts.json` `/entries/name` = `"Claude Code"`,
`adapters/codex.facts.json` `/entries/name` = `"Codex"`, `adapters/pi.facts.json` `/entries/name` = `"pi"`;
`adapters/paseo.facts.json` has no `entries`. An agent's name in words is the `entries.name` of the facts of the
adapter its hooks map through (`adapterOf(agent)`, so `claude-code` and `claude` read Claude Code's facts), else its
raw name: an agent with no adapter, one whose facts have no `entries`, and one in the adapters package's `FOREIGN` set
(`cursor`, `grok`, which map through Claude Code's facts but are not Claude Code) keep their raw name. `canvas.ts`
`nameOf` (after the world file's names, which still come first) and `work.ts` `agentName` both read it, through one
helper (two callers need it now). No schema change; the implementer may widen `entries.readBy`'s words. At the base
pi's and paseo's words are already their raw names, and these are unchanged; a hook agent named `claude` now reads
`Claude Code`.

**The resume command is a new optional fact, `launch.resume`**, an object `{ "readBy": <string>, "args": [<string>, ...] }`
(both required, no other field), whose `args` hold the placeholder `{session}`, as `launch.started.args` hold
`{prompt}`. The command is the facts' `process.binary`, then each of `args` with `{session}` replaced by the session's
ID, joined by single spaces:

- `adapters/claude-code.facts.json` `/launch/resume/args` = `["--resume", "{session}"]`, so `claude --resume <id>`
  (`/process/binary` is `claude`)
- `adapters/codex.facts.json` `/launch/resume/args` = `["resume", "{session}"]`, so `codex resume <id>`
  (`/process/binary` is `codex`)
- pi and paseo get none.

`launch` is `additionalProperties: false` in every facts schema, so `resume` is added, optional, to `launch` in the
two versions the shipped files that carry it name, `adapter.facts@14` (Claude Code) and `adapter.facts@9` (Codex).
`statusAnswer` reads it from the facts of the adapter the session's agent maps through (`FOREIGN` agents read none).
An agent whose facts have no `launch.resume` (or no `process.binary`) gets no resume command: its work line leaves out
the ` · resume: <command>` part whole, `work: <worktree> · session <id8> (<agent>) · deep://sessions/<id>`. The rest
of the answer, the `(<agent>)` raw name included, is as at the base.

## The world

A home under `/tmp/d1689n-*` (a Unix socket path must fit in 104 bytes), with the ask settings setup drafts in
`.deepbuild/config.json` and a git repository `work` every session works in. The hub's environment drops this
process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_` and billing variables. Hook lines go to the socket as
deep-hook sends them (hello, line, acknowledgement, reply), as in `tests/acceptance/1689/`.

`DEEP_HUB_TEST_FACTS` names a folder holding copies of the shipped `claude-code`, `codex`, `pi` and `paseo` facts (the
parser's warm-up reads every shipped adapter; Claude Code and Codex are the controls) and three fakes. Each fake's
facts are a shipped file copied whole at run time with `agent` renamed, so on the change they carry the shipped
`launch.resume` and on the base they carry what the base ships. Nothing is added: at the base the registry checks
facts against their schema, which refuses an unknown `launch.resume`, so adding it would stop every adapter
registering and block the controls. Each fake's `<agent>.parts.mjs` in the folder is one line re-exporting a fixture
here, and each fixture copies a shipped adapter's `caps` and `unsupported` when it loads, from
`packages/adapters/dist/unchecked.js`, with a `doctor()` that lists nothing; no other part, so no word can come from a
part.

- `zorvanthic`: Claude Code's facts; `fixtures/claude.parts.mjs` (Claude Code's caps).
- `velmontrix`: Codex's facts; `fixtures/codex.parts.mjs` (Codex's caps).
- `quorvelline`: Claude Code's facts with `launch.resume` removed (absent at the base, so the same file there);
  `fixtures/claude.parts.mjs`.

**A person's status question.** Each session sends SessionStart, then a UserPromptSubmit of `still going?` typed by a
person. A Claude Code-shaped session (Claude Code itself, `zorvanthic`, `quorvelline`) writes its transcript entry
first, as Claude Code does: `promptId`, `turnOrigin: "human"`, `origin.kind: "human"`, `promptSource: "typed"`, and
its hook carries `prompt_id`; that is where Claude Code's facts read a person from. A Codex-shaped session sends
`model`, `permission_mode` and a `turn_id`, as Codex's facts require; Codex's facts read any prompt but a heartbeat as
a person's. `velmontrix`'s prompt also carries a `prompt_id` joined to such an entry: at the base the core reads every
agent outside the `ADAPTERS` table's prompt origin through Claude Code's facts (`hookmap.ts` `mappedHook`,
`ADAPTERS[meta.agent] ?? 'claude'`), so without it the base would read its prompt as nobody's and never answer it;
with it the prompt is a person's whichever facts read it, on the base and on the change. No transcript entry names a
version, so no session is made watch-only by a version its facts don't list.

The answer is read from the UserPromptSubmit reply: every string in its stdout's JSON (and its stderr), and the line
naming `deep://sessions/<the session's ID>`. A control with no such line is `BLOCKED` (the world didn't work); a fake
with none fails (it didn't get the same behavior).

## The tests

1. **Codex's facts** (`velmontrix`): Codex's own session (control) is answered with `resume: codex resume <its id>`,
   as at the base. The fake's SessionStart and prompt must be acknowledged with no error, its prompt answered from the
   record, and its work line must hold `resume: codex resume <its own id>` and not `claude --resume`.
2. **Claude Code's facts** (`zorvanthic`, `quorvelline`): Claude Code's own session (control) is answered with
   `resume: claude --resume <its id>`, as at the base. `zorvanthic`'s work line must hold
   `resume: claude --resume <its own id>`. `quorvelline`'s, whose facts are Claude Code's without `launch.resume`,
   must hold no `resume` at all: the command comes from the fact, and with no fact there is none, as pi's and paseo's
   have none under the shape.

## Expected failure at the base

Not run by this job (it runs no build and no test). Read from the base code:

1. Fails at `velmontrix`'s resume assertion: the base's `statusAnswer` gives every agent not named `codex`
   `claude --resume <id>`, so the line reads `resume: claude --resume <its id>`, not `codex resume`. (Should the base's
   hub not place `velmontrix`'s prompt as a person's after all, it fails one assertion earlier, at "was not answered
   from the record"; either is the base's fault, not the world's, since the Codex control passed.)
2. `zorvanthic`'s assertion passes at the base (Claude Code's words are the base's default); it fails at
   `quorvelline`'s: the base gives it `resume: claude --resume <its id>`.

Both need no twin. Wrong programs they catch on the change: the resume command still picked by name (test 1),
every agent read through Claude Code's facts (test 1), and a default command for an agent with no fact (test 2).

## Not covered (by hand)

- **The name in words** (`canvas.ts` `nameOf`, `work.ts` `agentName`) has no test here. The canvas name is drawn by
  the canvas core (`deep-show`, a cargo build) into a session's outline, reached through a `deep_show` call bound to a
  session; the breaker asks need a standing run whose attempts were started agents that ended five times without a
  landing. Neither shows in a bounded run without a live agent. By hand on the change: with the fakes above, the
  canvas outline of a session of `zorvanthic` reads `Claude Code: <id8>` and of `velmontrix` `Codex: <id8>`, and a
  breaker ask names `Claude Code`/`Codex` for those agents' attempts; pi's and paseo's read their raw names.
- pi's and paseo's status answers under the shape (no resume command; at the base `claude --resume`): not asserted,
  since no shipped agent's words are this suite's to change; `quorvelline` stands for them.
- "Each moved family keeps its tests green": by hand, the suites that read a status answer (`tests/acceptance/83/`,
  `tests/acceptance/3229/`, `tests/acceptance/25/fallbacks/`) and the hub's own tests over `statusAnswer`, `nameOf`
  and the breakers, run on the change beside the merge base, with no new failure.
- Found, not in this family's lint entries (they look up a table by name, not `===`): `rows.ts` `AGENTS`,
  `rule-load.ts` `NAMES` and `doctor.ts`'s `agents` table also map `claude-code`/`codex` to `Claude Code`/`Codex`, and
  could read `entries.name` too; and `hookmap.ts` `mappedHook`'s `ADAPTERS[meta.agent] ?? 'claude'` reads an unlisted
  agent's prompt origin through Claude Code's facts (the transcript-reading family's).
