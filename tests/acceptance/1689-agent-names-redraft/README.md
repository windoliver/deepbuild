# Acceptance tests for #1689, redrafted: the hub never branches on an agent's name (agent names in words and resume commands)

A blind redraft of `tests/acceptance/1689-agent-names/` for criterion `#1689.a9974a50` (AC2: "Each moved family keeps
its tests green, and a fake adapter that declares the same caps and facts gets the same behavior through the real
hub"), written from issue #1689's body, the design sections it links
([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces)), base commit `78ec768d5`, the first draft and that
draft's run on the base, by a job that never saw an implementation. The implementing agent doesn't edit these files
(AGENTS.md, Proof). Node's test runner and built-ins only; the `.mjs` files hold no comments but each timer's
`// deadline:` line, so what they would say is here. The suite stands alone: it copies what it needs from the first
draft and imports nothing from it.

This suite covers one family of the issue's several, an agent's name in words and the command that resumes its
session, so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC2 | `#1689.a9974a50` | `ac2-resume.test.mjs` (2) | both fail at their assertion about the resume command (below) |

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; the tests send hook lines to the hub's socket
themselves, so deep-hook is never run, only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-agent-names-redraft/*.test.mjs'
```

`lane.json` runs the folder alone: each test starts a real hub (`deep hub run`), which binds the OTLP port.

## What was read

`AGENTS.md`; the issue's body; the two design sections; the first draft (its README, helpers, test, fixtures) and its
base run; at the base, `packages/hub/src/verdict-chat.ts` (`statusAnswer`, `isStatusQuestion`), `core.ts`
(`handleHook`, `enrich`'s `user.ask` handling, `entryLater`, `buildReply`, `promptReply`, `promptOrigin`,
`statusReply`), `hookmap.ts` (`mapRequest`, `payloadCaller`, `mappedHook`, `versionOf`), `session-state.ts`
(`verify`, `whose`, `childOf`, `threadOf`), `turn-loops.ts` (`turnFrom`), `socket-adapters.ts` (`widened`),
`adapter-facts.ts`, `canvas.ts` (`nameOf`), `hub-canvas.ts` (`canvasWorld`), `work.ts` (`agentName`);
`adapters/index.mjs` (`origin`, `verify`, `map`, `mapHook`), `packages/adapters/src/facts.ts`;
`adapters/{claude-code,codex}.facts.json` (the prompt's origin rules, the strict payload schemas, `process`, `launch`,
`entries`); `tests/acceptance/1689/helpers.mjs` (the fake-adapter mechanism), and the session shapes of
`tests/acceptance/83/helpers.ts`, `tests/acceptance/669/helpers.ts` and `tests/acceptance/1884/helpers.ts` (suites
whose typed prompts the hub reads as a person's).

## What the first draft's base run showed, and what changed

The first draft's world was at fault, beside the base's name branch:

1. Its second test stopped `BLOCKED` at its own control: Claude Code's own `still going?` got an empty reply.
2. In its first test Codex's control was answered, but the fake copying Codex's facts got an empty reply: no status
   answer at all, so it failed before its assertion about the resume command.

Why, read from the base. The hub answers a status question only when the prompt's `user.ask` reads `from: person`
(`statusReply`). For every agent but one named `codex` in the adapters table, the base reads a prompt's origin through
Claude Code's facts (`hookmap.ts` `mappedHook`, `ADAPTERS[meta.agent] ?? 'claude'`), whose rule joins the hook's
`prompt_id` to the transcript entry's `promptId` and reads `turnOrigin: "human"`. The core hands that rule an entry
only for a session it has established (`enrich`: no session, no entry), and `session-state.ts` `verify` establishes a
session only when its transcript is where its agent keeps it: for every agent not named `codex`, `pi` or `paseo`,
under `~/.claude/projects`. The first draft wrote every transcript at `<home>/<id>.jsonl`, outside it, so no
Claude-read session was ever established, its entry was never read, its prompt read `unknown`, and nothing answered.
Codex's own prompt needs no entry (its facts read any prompt but a heartbeat as a person's), which is why only that
control was answered.

The one change: a session whose origin the base reads through Claude Code's facts (Claude Code's own, and all three
fakes) keeps its transcript where Claude Code keeps one, `<home>/.claude/projects/<the work folder's path, every
character but letters and digits a dash>/<session>.jsonl`, as `tests/acceptance/83/`, `669/` and `1884/` do. The
session's SessionStart then establishes it (the hook's parent process, this test's own parent, has a start time the
hub can read), its prompt's entry is joined, and its typed `still going?` reads as a person's. Codex's own session is
as the first draft had it (its control passed on the base). Nothing else of the world, no shape and no assertion about
the resume command changed. The two failure messages for an unanswered prompt now also carry the end of the hub's
stderr, with the checkout and the home replaced by `<checkout>/` and `<home>`.

That route leans on two name branches of other families (the transcript-reading family's `mappedHook` default and
`verify`'s home), on the base only as far as needed to reach this family's branch: the fake copying Codex's facts
sends what both readings accept. Its prompt carries Codex's required fields (`model`, `permission_mode`, `turn_id`)
and a `prompt_id` joined to a person's entry in a transcript under `~/.claude/projects`. Read through Claude Code's
facts (the base, and the change of this family alone) the entry makes it a person's; read through its own facts, as a
later family will, any prompt but a heartbeat is a person's, entry or not, established or not. Neither reading stops
the hub's parser, which already reads a fake's payload through its own facts at the base and takes an unlisted field
as a reading only (the first draft's run shows both of that fake's hooks acknowledged with no error).

No transcript entry names a version, as in the first draft: a version would be checked against the session's agent's
facts, and a Claude Code version in the transcript of the fake copying Codex's facts would make it watch-only, which
is never established.

## The shapes chosen (unchanged from the first draft; the implementer builds exactly this)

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

A home under `/tmp/d1689r-*` (a Unix socket path must fit in 104 bytes), with the ask settings setup drafts in
`.deepbuild/config.json` and a git repository `work` every session works in. The hub's environment drops this
process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_` and billing variables, and its `HOME` is that home, so
`~/.claude/projects` is under it. Hook lines go to the socket as deep-hook sends them (hello, line, acknowledgement,
reply), as in `tests/acceptance/1689/`.

`DEEP_HUB_TEST_FACTS` names a folder holding copies of the shipped `claude-code`, `codex`, `pi` and `paseo` facts (the
parser's warm-up reads every shipped adapter; Claude Code and Codex are the controls) and three fakes. Each fake's
facts are a shipped file copied whole at run time with `agent` renamed, so on the change they carry the shipped
`launch.resume` and on the base they carry what the base ships. Nothing is added: at the base the registry checks
facts against their schema, which refuses an unknown `launch.resume`. Each fake's `<agent>.parts.mjs` in the folder is
one line re-exporting a fixture here, and each fixture copies a shipped adapter's `caps` and `unsupported` when it
loads, from `packages/adapters/dist/unchecked.js`, with a `doctor()` that lists nothing; no other part, so no word can
come from a part.

- `zorvanthic`: Claude Code's facts; `fixtures/claude.parts.mjs` (Claude Code's caps).
- `velmontrix`: Codex's facts; `fixtures/codex.parts.mjs` (Codex's caps).
- `quorvelline`: Claude Code's facts with `launch.resume` removed (absent at the base, so the same file there);
  `fixtures/claude.parts.mjs`.

**A person's status question.** Each session sends SessionStart, then a UserPromptSubmit of `still going?` typed by a
person. A Claude Code-shaped session (Claude Code itself, `zorvanthic`, `quorvelline`) keeps its transcript under
`~/.claude/projects` and writes its entry before its hook, as Claude Code does: `promptId`, `turnOrigin: "human"`,
`origin.kind: "human"`, `promptSource: "typed"`, and its hook carries `prompt_id`. Codex's own session sends `model`,
`permission_mode` and a `turn_id`, with its transcript at `<home>/<id>.jsonl`. `velmontrix` sends Codex's fields and
also the `prompt_id` of such an entry in a transcript under `~/.claude/projects` (above).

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

Not run by this job (it runs no build and no test; `node --check` only). Read from the base code and the first
draft's base run:

1. Codex's control passes (it did in the first draft's run, and is unchanged). `velmontrix`'s session is established,
   its entry joined, its prompt a person's, so `statusAnswer` answers it; the base's
   `f.agent === 'codex' ? ... : ...` gives every agent not named `codex` `claude --resume <id>`, so the test fails at
   `was not told to resume with codex resume <id>`, the line reading `resume: claude --resume <its id>`.
2. Claude Code's control passes: its session is established and its typed prompt answered with
   `resume: claude --resume <its id>`. `zorvanthic`'s assertion passes at the base (Claude Code's words are the base's
   default). The test fails at `quorvelline`'s: the base gives it `resume: claude --resume <its id>`, where the shape
   gives none.

A base run that instead stops at a control's `BLOCKED`, or at a fake's `was not answered from the record`, is this
world's fault again, not the proof of the criterion; its message carries the hub's stderr.

Both need no twin. Wrong programs they catch on the change: the resume command still picked by name (test 1),
every agent read through Claude Code's facts (test 1), and a default command for an agent with no fact (test 2).

## Not covered: by hand

- **The name in words** (`canvas.ts` `nameOf`, `work.ts` `agentName`) has no test here; looked for again and not
  found within a bounded run. `nameOf` writes only into the world `hub-canvas.ts` hands the canvas core (`deep-show`,
  a cargo build this lane doesn't have), read back through a `deep_show` call bound to a session by its process tree;
  no deep command or record row prints that name. `agentName` writes only the breaker asks, which need a standing run
  whose attempts were started agents that ended five times without a landing. By hand on the change: with the fakes
  above, the canvas outline of a session of `zorvanthic` reads `Claude Code: <id8>` and of `velmontrix`
  `Codex: <id8>`, and a breaker ask names `Claude Code`/`Codex` for those agents' attempts; pi's and paseo's read
  their raw names.
- pi's and paseo's status answers under the shape (no resume command; at the base `claude --resume`): not asserted,
  since no shipped agent's words are this suite's to change; `quorvelline` stands for them.
- "Each moved family keeps its tests green": by hand, the suites that read a status answer (`tests/acceptance/83/`,
  `tests/acceptance/3229/`, `tests/acceptance/25/fallbacks/`) and the hub's own tests over `statusAnswer`, `nameOf`
  and the breakers, run on the change beside the merge base, with no new failure.
- Found, not in this family's lint entries: `rows.ts` `AGENTS`, `rule-load.ts` `NAMES` and `doctor.ts`'s `agents`
  table also map `claude-code`/`codex` to `Claude Code`/`Codex`, and could read `entries.name` too; and the two
  branches this world leans on, `hookmap.ts` `mappedHook`'s `ADAPTERS[meta.agent] ?? 'claude'` and
  `session-state.ts` `verify`'s transcript home by name, are the transcript-reading family's.
