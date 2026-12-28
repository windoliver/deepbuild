# Acceptance tests for #1689: the hub never branches on an agent's name (wiki reading family)

Written first, blind, from issue #1689 (its body: Scope, three acceptance criteria and Proof), the design sections it
links ([One event log, with tables built from it](../../../docs/technical-design.md#data) and
[Five ways in](../../../docs/technical-design.md#interfaces): adapters declare what they can do, and routes come from
those flags, never from an agent's name) and base commit `718f15db6`, by a job that never saw an implementation. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design:
Dogfooding). Node's test runner and built-ins only; the `.mjs` files hold no comments (the comment ratchet's ceiling
for a new file is 0) apart from each timer's `// deadline:` marker, so what they would say is here.

This suite covers one family of the issue's several, the wiki's reading of your history (`packages/hub/src/wiki-build.ts`),
so the pull request says `Part of #1689`.

| AC | ID | Tests | On the base |
|---|---|---|---|
| AC1 | `#1689.00dadc56` | none here (`tests/acceptance/1689/` holds the lint's) | - |
| AC2 | `#1689.a9974a50` | `ac2-wiki-reading.test.mjs` (1) | fails at its first account assertion: the hub reads the agent's name |
| AC3 | `#1689.4556b56f` | none | open: the allowlist ending at must-keep branches with reasons is later work |

The test's name starts with its criterion ID and AC number.

Run, from the repo's root, under Node 24, after `npm ci`, `npm run build --workspaces` and `cargo build -p deep-hook`
(the hub refuses to start without a deep-hook under `target/`; nothing here sends a hook, so deep-hook is only found):

```
node --test --test-concurrency=1 'tests/acceptance/1689-wiki-reading/*.test.mjs'
```

`lane.json` runs the folder alone: the test starts a real hub (`deep hub run`), which binds the OTLP port.
`ac2-wiki-reading.test.mjs` is listed as slow.

## What was read

`AGENTS.md`; the issue's body; the two design sections; `tests/agent-name-branches.json`;
`packages/hub/src/wiki-build.ts` (`AGENTS`, `choose()` and its `signedIn`, the rows' agent in `run()`, `homes`,
`adapted`), `hub-control.ts` (`wiki.build`, `memory.list`, both the CLI's), `hub-runtime.ts` (the archive's sources:
`registry()` and `MEMORY_TRANSCRIPTS`), `memory.ts` (`MEMORY_TRANSCRIPTS`, `projectOf`, `captureRejected`,
`rejectedDirections`), `socket-adapters.ts` and `adapter-facts.ts` (`widened()`: `DEEP_HUB_TEST_FACTS` and
`<agent>.parts.mjs`), `setup.ts` (`readHistory`, which calls `wiki.build`), `client.ts` and `paths.ts` (the CLI's
hello and `control.token`); `packages/archive/src/index.ts` (`places`, `sources`, `homeOf`, `cwdOf`, the
`transcript.archived` event under the source's agent); `packages/adapters/src/{index,transcripts}.ts` (registration
validates facts against their schema; the transcript readers read any agent's lines); `adapters/*.facts.json`
(`signIn`, `launch.readOnlyJob`, `process`, `transcripts`) and the `adapter.facts@16` schema (`signIn` takes no other
field; neither `signIn` nor `process` is required); `tests/acceptance/1689-hook-context/` and `1689/` for the house
shape and the fake-adapter mechanism, and `tests/acceptance/356/` for how the wiki's build is driven.

## What the base does

`wiki-build.ts` decides four things by name:

- **Who can read, and how their sign-in is seen.** `AGENTS = ['claude-code', 'codex']`. The reading agent drafted into
  `config.json` is the first of them signed in, Claude Code by default; Claude Code is signed in when `~/.claude.json`
  or `~/.claude/.credentials.json` exists, Codex when `~/.codex/auth.json` does.
- **Which agent a session is counted under.** A session's agent is the `transcript.archived` event's when that is
  `codex`, `pi` or `cursor`; any other agent, a fake adapter's included, counts as `claude-code`.
- **Whose repos become accounts.** Only `codex` and `claude-code` sessions' folders become `accounts.<agent>.repos`.
- **Which sessions count as heard by hooks.** Every session but `pi`'s and `cursor`'s has its rejections
  (`rejected: \`...\``, said by you) captured as decisions.

So at the base a fake adapter registered through `DEEP_HUB_TEST_FACTS` with Claude Code's facts has its repos put in
Claude Code's account, and one with none of Claude Code's sign-in, launch or process facts has its repos put there too
and its rejections captured, unlike pi's.

## The shapes chosen (the implementer builds exactly this)

**Each branch reads a fact the adapter's facts file already declares, through the hub's registry (`registry()`,
`adapterOf`/`adapterName` in `adapter-facts.ts`), the one `DEEP_HUB_TEST_FACTS` widens.** One new field, below.

- **The agents that can do DeepBuild's own reading** replace `AGENTS`: every registered adapter whose facts declare
  both `signIn` and `launch.readOnlyJob`, in the registry's order. Shipped: Claude Code and Codex, as at the base (pi
  declares a read-only job but no sign-in; paseo and Cursor neither). The drafted reading agent is the first of them
  signed in, else the first of them (Claude Code in the shipped registry); a `reading.agent` that names none of them
  reads as that default, as at the base.
- **How a sign-in is seen**: a new optional field `signIn.files`, the files whose presence means the agent is signed
  in, each `~/`-relative to the hub's home (any one existing is enough). Claude Code's facts list `~/.claude.json` and
  `~/.claude/.credentials.json`, Codex's `~/.codex/auth.json`, so shipped behavior is unchanged; an agent that can read
  and lists none is never seen signed in. No existing fact fits: `signIn` names only a command that runs the agent
  (`args`, `signedIn`), which the base never runs at setup and which a check of a file mustn't start. The facts schema
  takes it in a new version (`adapter.facts@17`); `signIn` keeps `additionalProperties: false` otherwise.
- **Which agent a session is counted under**: the agent its `transcript.archived` event names, as the registry names
  it (`adapterName`, so `claude` reads as `claude-code`), or that agent as recorded when it is an archive source with
  no adapter (`MEMORY_TRANSCRIPTS`: `cursor`); a session with no archived agent counts as Claude Code's, as at the base.
- **Whose repos become accounts**: each agent that can do the reading, with the folders its own sessions worked in,
  under `accounts.<agent>`. Never another agent's sessions folded into Claude Code's.
- **Which sessions count as heard by hooks** for captured rejections: those whose agent's adapter is registered and
  declares `process` (the agent's own program, which deep-hook's hooks run under and which DeepBuild finds). Shipped:
  Claude Code, Codex and paseo, as at the base; pi (no `process`) and Cursor (no adapter's facts with one) are not.

## The world

A home under `/tmp/d1689w-*` (a Unix socket path must fit in 104 bytes). Three git repositories, `work-c`, `work-v`
and `work-s`, each with one commit, and one Claude Code-format transcript for each (`projects/<folder>/<session>.jsonl`
with the repo as `cwd`) whose one line said by you is ``rejected: `make clean-<x>1689`. ...``, plus the agent's reply:

| Agent | Transcript folder | Facts | Session's repo |
|---|---|---|---|
| `claude-code` (control) | `~/.claude` | shipped | `work-c` |
| `velmorant` (fake) | `~/.velmorant` | Claude Code's, `transcripts.home` moved | `work-v` |
| `skardlune` (fake) | `~/.skardlune` | Claude Code's without `signIn` and `process`, `transcripts.home` moved | `work-s` |

Both fakes take Claude Code's parts (`fixtures/claude.parts.mjs`). `DEEP_HUB_TEST_FACTS` also holds copies of the
shipped `codex`, `pi` and `paseo` facts (the parser's warm-up reads every shipped adapter). No sign-in file exists, so
no agent is seen signed in. The hub's environment drops this process's `DEEP_`, `NODE_TEST`, `CLAUDE`, `XDG_`, `GIT_`,
`CURSOR_`, `PI_` and billing variables, sets `HOME`, and sets `PATH` to the system folders only, so a reading job the
build starts finds no agent program and runs nothing.

The test calls `wiki.build` over the hub's socket as the CLI (setup's call), with `control.token`, and does not wait
for it: what it reads is written before any reading job starts. It reads `~/.deepbuild/config.json` once `reading.agent`
is drafted, and the CLI's `memory.list` until Claude Code's and `velmorant`'s rejections are in.

## The tests

1. **Accounts and captured rejections**: `accounts.claude-code.repos` is exactly `[work-c]`;
   `accounts.velmorant.repos` is exactly `[work-v]`; no account holds `work-s`. Claude Code's and `velmorant`'s
   rejections are captured (`memory.list`'s `rejected`); `skardlune`'s is not.

## The expected base failure

The fakes register at the base and their transcripts are archived under their own names; only the name decides. The
test fails at its first account assertion: `accounts.claude-code.repos` is `[work-c, work-s, work-v]`, both fakes'
sessions counted as Claude Code's. With that fixed by name alone it would still fail at `velmorant`'s own account, and
then at `skardlune`'s captured rejection (`skardlune` is neither `pi` nor `cursor`). It fails on the merge base at its
assertion, so it needs no twin. Not run here (no slot; this job runs no build and no test): only `node --check` was
run on each file.

Wrong programs it catches once the hub reads facts: the name test left in place (Claude Code's account); a fake
counted under Claude Code's name (Claude Code's account); accounts for every registered agent, or for those with a
read-only job only (`skardlune` declares one); "heard by hooks" read from `events`, `mapping` or `launch` (`skardlune`
has them all), or every session counted as heard.

## Not covered

- **The reading agent and `signIn.files`.** A fake carrying `signIn.files` fails registration at the base
  (`adapter.facts@16`'s `signIn` takes no other field), so a test of it could not fail at its assertion there; the
  shape above binds it. The hub's own tests of setup's draft (`tests/acceptance/356/`) keep Claude Code's and Codex's.
- Codex's and pi's sessions are not driven here (no Codex rollout or pi file is written); paseo's and Cursor's neither.
- "Each moved family keeps its tests green" is by hand: the wiki's suites (`tests/acceptance/356/`, `111/`) and
  `packages/hub/test/` over the wiki's build, run on the change beside the merge base, showing no new failure.
