# Acceptance tests for #1689: the resume command, for a fake adapter through the real hub

A blind job wrote these tests, a second redraft of the resume-command family's test, from these inputs only: issue
#1689 as saved for the job, the design sections it links ("One event log, with tables built from it" and "Five ways in,
all onto the same core", with the Dogfooding and "Proven on the base" rules), `AGENTS.md`, and the base commit
`e6744f1c5`. The implementing agent doesn't edit these files; a dispute goes to a blind redraft by this job.

## What it covers

One family of #1689's second criterion: the command that resumes an agent's session. When a person types a status
question ("still going?") into a session, the hub answers from the record, and the answer's work line says how to
resume that session. The criterion asks that a fake adapter declaring the same caps and facts as a shipped one gets the
same behavior through the real hub. Here:

- a fake adapter, `kestrel`, declaring Codex's facts (`adapters/codex.facts.json` with only `agent` changed) and
  Codex's caps, is told to resume its own session with Codex's command, read from those facts (`process.binary` and
  `launch.resume.args`, `{session}` filled): `codex resume <its session ID>`, as a real Codex session in the same hub is;
- a fake adapter, `heron`, declaring Claude Code's facts and caps, is told `claude --resume <its session ID>`, as a real
  Claude Code session in the same hub is.

Each fake is set up as the agent it copies appears to the hub: the kestrel session's rollout is under
`~/.codex/sessions/YYYY/MM/DD/`, opening with a `session_meta` that names the newest Codex version the facts list; the
heron session's transcript is under `~/.claude/projects/<folder>/`, each entry stamped with the newest Claude Code
version the facts list, and its typed prompt's entry (`turnOrigin: human`) is written before its prompt hook, as for the
real Claude Code session beside it. Each sends `SessionStart`, then `UserPromptSubmit` with the question.

## Criterion

The ID is `#1689.<first 8 hex of the SHA-256 of the criterion's text, trimmed, white space collapsed>`, worked out at
run time in `helpers.mjs`.

| ID | Criterion | Test (`resume.test.mjs`) | Wrong programs (`twins.json`) |
|---|---|---|---|
| `#1689.a9974a50` | Each moved family keeps its tests green, and a fake adapter that declares the same caps and facts gets the same behavior through the real hub | a fake adapter declaring Codex's facts and caps is told to resume its own session with Codex's resume command, as a real Codex session is | the merge base; `resume-by-name-as-claude-code`: an agent other than `codex` or `claude-code` resumes by Claude Code's facts |
| `#1689.a9974a50` | (same) | a fake adapter declaring Claude Code's facts and caps is told to resume its own session with Claude Code's resume command, as a real Claude Code session is | `resume-by-name-as-codex`: an agent other than `codex` or `claude-code` resumes by Codex's facts |

Each test first reads the real agent's answer: it must name that agent's command for its own session. Then the fake's
prompt must be answered from the record (the reply blocks the prompt with the answer as its reason), and the answer must
name the copied agent's command for the fake's own session.

## The surfaces

- **The hub** is the checkout's `deep hub run` (`packages/cli/dist/main.js`), `HOME` a temporary folder under `/tmp`, so
  its root and socket are `~/.deepbuild/`.
- **The fake adapter** is registered through `DEEP_HUB_TEST_FACTS`, the hub's test seam at the base
  (`packages/hub/src/socket-adapters.ts`, `widened`): a folder holding every shipped `adapters/*.facts.json` as the
  checkout has them, plus `<fake>.facts.json` and `<fake>.parts.mjs`, whose default export holds the caps, the
  unsupported operations and a doctor.
- **Hooks** go to the hub's socket as deep-hook sends them (the design's hook protocol: one request line, then the
  acknowledgement and the reply), with this test's process as the agent's process. No deep-hook build is needed.
- **The answer** is the reply's `stdout` holding `decision: block` with the answer as `reason`
  (`packages/hub/src/hook-replies.ts`, `coreReplyLine`).

## Run

```sh
npm ci && npm run build --workspaces
node --test 'tests/acceptance/1689-agent-names-redraft2/*.test.mjs'
```

Node 24. Each test starts its own hub, stopped by its PID after the test, and removes its temporary folder. Nothing is
stopped by name or port. The folder runs alone (`lane.json`): the hub holds a prompt for its answer 2 s, which a loaded
machine can miss.

## How each test should fail on the base `e6744f1c5`

Not run here: this job runs no commands. From reading the base:

- **Codex's**: at `the kestrel session's "still going?" is answered from the record`. The base's core reads a prompt's
  origin again through `mappedHook` (`packages/hub/src/hookmap.ts`), which maps an agent not in `ADAPTERS` with Claude
  Code's facts (`ADAPTERS[meta.agent] ?? 'claude'`). Codex's facts place a prompt with no other mark as a person's;
  Claude Code's join it to a transcript entry by `prompt_id`, which a Codex payload has none of, so the fake's prompt
  reads `unknown`, and only a person's status question is answered from the record. The reply carries no answer. The
  real Codex session's assertion before it passes.
- **Claude Code's**: may pass on the base. The fake's prompt is read through Claude Code's facts there too, which are
  its own, and `resumeCommand` already reads the command from the adapter's facts. Its proof is its twin.

## Wrong programs

Line twins (`twins/<name>/lines.json`), each one line of `packages/hub/src/socket-adapters.ts`'s `resumeCommand`:

- `resume-by-name-as-claude-code` reads the command from Claude Code's facts for any agent not named `codex` or
  `claude-code`: the kestrel session is told `claude --resume <id>`, and Codex's test fails at its last assertion.
- `resume-by-name-as-codex` reads it from Codex's facts for any such agent: the heron session is told
  `codex resume <id>`, and Claude Code's test fails at its last assertion.

Neither changes what a real session is told, so each test's first assertion still holds on them. If the change moves
that line, the twins read BLOCKED in the before lane rather than applying.

## What I read at the base

`packages/hub/src/socket-adapters.ts` (`widened`, `resumeCommand`), `adapter-facts.ts`, `verdict-chat.ts`
(`isStatusQuestion`, `statusAnswer`), `core.ts` (`statusReply`, `promptOrigin`, `promptReply`, `buildReply`, the
`user.ask` origin in `enrich`, `entryLater`, `handleHook`), `hookmap.ts` (`mapRequest`, `versionOf`, `mappedHook`),
`session-state.ts` (`verify`, `whose`, `follow`), `server.ts` (`hook`, `holdFor`, `coreReply`), `hook-replies.ts`,
`process-versions.ts`, `codex-settings.ts` (`sessionHomes`), `packages/adapters/src/` (`types.ts`, `facts.ts`,
`shipped.ts`, `index.ts`, `unchecked.ts`), `adapters/index.mjs`, `adapters/codex.facts.json` and
`adapters/claude-code.facts.json`, `packages/contracts/src/validate.ts` and `schemas/hook.request@3.json`, and for
conventions `tests/acceptance/83/` (`status.test.ts`, `helpers.ts`), `39/helpers.ts`, `1501/helpers.ts`,
`1832/README.md`, `25/twins.json` and `4279/`.
