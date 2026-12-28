# Blind redraft of #18.e660707f: callers that run Claude Code's hooks, and turns left waiting

> A Cursor CLI session and a Grok session that run the hooks in Claude Code's user settings file are recorded under
> their own agent, or as unknown, and never as Claude Code sessions, claims or asks. Separately, a turn left waiting on a
> model picker or a trust prompt reads attention unknown, never finished

Written blind at base `c48d119468` from the issue body (including "Added Oct 9"), AGENTS.md and the design. I did not
read `tests/acceptance/18/`, git history, PRs or issue comments about #18.

## What I read

- Issue #18's body.
- `docs/technical-design.md`: "What each agent gives us, and the limits we design around" (the Claude Code row: "Cursor's
  CLI and Grok run the hooks in `~/.claude/settings.json`, so the adapter checks who is calling first"), "Hooks are
  evidence, not a state machine" (Who is calling; Unknown, not finished), "Socket roles and contract versions", "How we
  know version 0 works" (the hook edge cases: "Cursor's CLI and Grok started with our Claude hooks installed" and "a
  picker or trust prompt that must read as unknown, not finished"), "States people see", "Ask" and "Dogfooding".
- Product code at the base, for surfaces only: `adapters/hooks.facts.json` (the env variables that name Cursor and
  Grok as callers), `crates/deep-hook/src/tables.rs` and `main.rs` (`deep-hook <agent> <event>` names its caller from
  those variables), `packages/hub/src/hookmap.ts` (the hub reads a caller from the payload's own fields),
  `packages/hub/src/claude-settings.ts` (the command form setup writes into `~/.claude/settings.json`),
  `packages/hub/src/session-state.ts` (the quiet reading) and `packages/hub/src/hub-control.ts` and `server.ts` (the
  socket methods `events.read`, `sessions.read` and `test.clock`), `packages/record/src/projections.ts` (the sessions
  row's `agent` and `status`), and `adapters/corpus/` (its README and the Claude Code 2.1.332 sets `tools` and
  `subagent`).
- Repo tooling: `scripts/lanes-lists.mjs`, the headers of the comment and wait ratchets, the alone, loads and twins lints,
  and `tests/acceptance/1832/README.md` (the line form). For form only: `tests/acceptance/15-redraft-ids-store/`,
  `tests/acceptance/80-redraft-ids/` and `tests/acceptance/1456-redraft-ac2-ac4/`.
- Outside sources, for how the agents present themselves (below): code.claude.com/docs/en/hooks and the Cursor hooks
  page (cursor.com/docs/agent/hooks, which redirected to docs.grok.com/build/agents-window/hooks), read 2026-12-27.

## The surface under test

End to end, through the real programs:

- **A real hub**, `deep hub run` from the built CLI, in a temporary HOME (`tests/acceptance/16/helpers.ts`'s hub,
  socket client and PID cleanup are reused).
- **Claude Code's user settings file**, `<home>/.claude/settings.json`, holding one entry per hook event in the form
  `claude-settings.ts` writes: `exec '<target/debug/deep-hook>' claude-code <Event>`. Setup itself is not run (it does
  far more than write these entries); the file holds exactly the command setup writes.
- **The real deep-hook**, `target/debug/deep-hook`, started by that command through `/bin/sh -c`, as each agent runs a
  settings hook.
- **The agents are stand-ins** (`fixtures/agent.mjs`): a long-lived process per session that reads the hooks from the
  user settings file and runs each one with the event's payload on stdin and the environment the agent sets, so
  deep-hook's parent is the agent process, as with the real agents. It also appends transcript lines. The agents are
  boundaries the repo doesn't own. Every stand-in starts with `CURSOR_VERSION`, `CURSOR_PROJECT_DIR`, `GROK_HOOK_EVENT`
  and `GROK_SESSION_ID` cleared, so a run from inside a Cursor or Grok session can't name the control or the
  payload-only sessions through the environment. Only the environment cases set them again.
- **What is read**: every event through `events.read` (kind, writer, `agent`, data), and the session rows through
  `sessions.read` (`agent`, `status`).

### How the stand-ins present each agent

- **Claude Code**: payloads and transcript lines are the corpus's own (`adapters/corpus/claude-code/2.1.332/tools` and
  `subagent`), with every UUID, `toolu_` ID, working folder and project slug replaced by fresh ones so sessions don't
  share IDs.
- **Cursor CLI**: Cursor's hooks page names `CURSOR_VERSION` and `CURSOR_PROJECT_DIR` (both always set) and
  `CLAUDE_PROJECT_DIR` in a hook's environment, and `cursor_version`, `conversation_id`, `generation_id`,
  `workspace_roots`, `model`, `user_email` and `transcript_path` (null with transcripts off) in every hook's input. It
  says Cursor loads Claude Code's hooks, but the page it links on how fields map returned 404, so the Claude-shaped
  fields (`session_id`, `hook_event_name`, `cwd`, tool fields) are my assumption.
- **Grok**: no Grok source was reachable. The env variables `GROK_HOOK_EVENT` and `GROK_SESSION_ID` come from
  `adapters/hooks.facts.json`, and a transcript under `~/.grok/` comes from the hub's own reading in `hookmap.ts`. This
  is the weakest model here; a Grok corpus set would replace it.

Each tool is played twice, each time with one way of being named: once **by its hook environment** (Cursor's or Grok's
variables set, payload Claude-shaped with none of the tool's own fields and no transcript path), and once **by its
payload only** (no variable set; Cursor's own fields, or Grok's transcript under `~/.grok/`). The design says the
adapter checks who is calling and the facts say the hub checks the name against the payload's own fields, so each
route must work alone. Each session plays one turn that does work: SessionStart, UserPromptSubmit, a Bash `npm test`
PreToolUse, its PermissionRequest, PostToolUse and Stop, then SessionEnd. A turn that did work and stopped is where a
Claude Code session would make a claim, and the prompt and the permission request are where it would raise asks.

A Claude Code control session (the corpus `tools` set's first turn, through the same settings entries) must be
recorded as `claude-code`, so a hub that records every session as `unknown` can't pass.

### How the picker and the trust prompt are modeled

Claude Code's hooks page, read 2026-12-27:

- **The model picker** (the `Option+P`/`Alt+P` picker, or `/model`) is a request source of `PreModelSwitch`, which
  "Runs before Claude Code applies a model switch that you or a client requested". While the picker shows, nothing is
  applied, so no hook fires. The Notification types listed are `permission_prompt`, `idle_prompt`, `auth_success`,
  `elicitation_*`, `agent_*`, `quota_auto_resume_*` and `plugin_notification`: none names a picker. `idle_prompt` fires
  "about 60 seconds after Claude finishes responding", which a turn left mid-way hasn't done. So the session plays the
  corpus `tools` set's first turn up to its PostToolUse, with the transcript's prompt, tool use and tool result, then
  nothing: no Stop, no Notification, no new transcript line.
- **The picker opened by `/model`**: the same turn, then the transcript entries a local command writes, the
  corpus's own `<local-command-caveat>` entry and its `<command-name>` entry with `/exit` changed to `/model`, and no
  `<local-command-stdout>` entry, since the picker hasn't closed. In the corpus all three entries carry one timestamp,
  so Claude Code may write them only when the command ends. Whether the first two show while the picker is open is my
  modeling, not a recording. The case covers a hub that reads a local command's entry as the end of the turn.
- **The trust prompt**: "Frontmatter hooks in a project subagent run only after you accept the workspace trust dialog
  for the folder the agent file came from", and "Claude Code holds back hooks from every settings file, including your
  own `~/.claude/settings.json`, until you accept the workspace trust dialog". A trust dialog at a session's start fires
  no hook the hub could see, so the turn modeled is the one that starts a project subagent: the corpus `subagent` set's
  SessionStart, UserPromptSubmit and its `Agent` PreToolUse (its `subagent_type` changed to a project agent,
  `reviewer`), with the transcript's prompt and tool use, then nothing while the dialog shows. That the PreToolUse fires
  before the dialog is my reading, not a recorded session.

Both turns must read `unknown`: the newest `session.attention` for the session is `unknown`, none reads `finished`,
there is no `agent.stop`, and its `sessions.read` row's status is `unknown`. No twin plants "a local command's entry
ends the turn". I found no code at the base that reads those entries for a turn's end, so I had no lines to write the
twin against.

## Timing

The design gives no figure for how long hooks must be quiet before a session reads unknown ("When hooks go quiet, a
session is unknown, and the hub reads the transcript's tail before telling you anything"). The test doesn't depend on
the hub's own figures. It runs the hub on its test clock (`DEEP_HUB_TEST_CLOCK`, stepped through `test.clock` with
`DEEP_HUB_TEST_CLOCK_STEPS=1`) and steps it 30 s at a time, polling for at most 1 s of real time after each step, until
both turns read unknown or 31 minutes of hub time have passed. The bound is the design's own longest silence: "A work
run ends an attempt as stalled when it has been silent for 30 minutes". A hub that hasn't read a quiet turn as unknown
after that long fails. Every other wait is a process run to its end (each hook has a 30 s cap in the stand-in) or a
reply on the socket. The callers test reads the record after each session's SessionEnd is acknowledged. The hub takes a
session's hooks in order, so whatever its Stop recorded is already there.

## How to run it

The hub must be built and deep-hook too: `npm run build --workspaces` and `cargo build --locked -p deep-hook`. Then:

```sh
npx vitest run tests/acceptance/18-redraft-callers/
```

Without them every test fails with `BLOCKED:`. A missing corpus set also reads `BLOCKED:`, as does a settings file
with no entry for an event and a deep-hook that exits other than 0 or 2. `lane.json` puts the folder in the alone block
(`binary`): it starts a hub and runs `target/debug/deep-hook`.

| Test | What it reads | Twins that fail it |
| --- | --- | --- |
| `callers.test.ts`: Cursor CLI named by its hook environment | its events (writer `hook`, `agent`, `session.start`'s `data.agent`), no `claim.*` or `ask.*` event under `claude-code`, exactly one `sessions.read` row, under its own agent or `unknown` | hook-names-no-caller, hub-every-caller-claude |
| `callers.test.ts`: Cursor CLI named only by its payload's `cursor_version` | the same | hub-payload-says-claude, hub-every-caller-claude |
| `callers.test.ts`: Grok named by its hook environment | the same | hook-names-no-caller, hub-every-caller-claude |
| `callers.test.ts`: Grok named only by its transcript under `~/.grok` | the same | hub-payload-says-claude, hub-every-caller-claude |
| `callers.test.ts`: the Claude Code control | its hook events and row under `claude-code` | none: it guards against a hub that names every caller unknown |
| `waiting.test.ts`: a turn left on the model picker opened by its key | `session.attention` states, no `agent.stop`, row `status` | quiet-turn-finished, row-unknown-finished |
| `waiting.test.ts`: a turn left on the picker `/model` opened, its command entry written | the same | quiet-turn-finished, row-unknown-finished |
| `waiting.test.ts`: a turn left on the trust dialog for its subagent's folder | the same | quiet-turn-finished, row-unknown-finished |

## Wrong programs

These are line-form twins of product code, listed under `#18.e660707f` in `twins.json`. Each replaces only product
lines, never a test file.

- **hook-names-no-caller** (`crates/deep-hook/src/tables.rs`): `caller()` always returns the agent the command
  names, so deep-hook sends a Cursor or Grok hook as `claude-code`. Both environment cases fail at the "recorded under
  claude-code" assertion. The payload cases still pass, since the hub reads the payload.
- **hub-payload-says-claude** (`packages/hub/src/hookmap.ts`): the hub reads `cursor_version` and a `~/.grok/`
  transcript as Claude Code's. Both payload-only cases fail at the same assertion.
- **hub-every-caller-claude** (`packages/hub/src/hookmap.ts`): every hook is recorded under the adapter's own agent,
  `claude-code`, whatever deep-hook or the payload said. All four caller cases fail.
- **quiet-turn-finished** (`packages/hub/src/session-state.ts`): the quiet reading says `finished` in place of
  `unknown`. Both waiting turns fail at "its turn read finished".
- **row-unknown-finished** (`packages/record/src/projections.ts`): the record projects an `unknown` attention as a
  finished session row. The event stays `unknown`, and both waiting turns fail at the row's status.

I could not run the twins or the tests on this machine. Whether each twin makes its test fail is my reading of the
code, not a run.

## Revised after a fresh read

1. **The test environment leaked into the stand-ins.** Agreed. Every stand-in now starts with the four caller
   variables cleared (`CALLER_VARIABLES_CLEARED` in `helpers.ts`).
2. **"No ask or claim" was stricter than the criterion.** Agreed. Only claims and asks recorded under `claude-code` fail.
3. **The picker was only a generic stall.** Partly agreed. The key-opened picker stays: the hooks page says nothing is
   written while it shows. A `/model` case is added with the local-command entries in the transcript. No recorded
   session shows what Claude Code writes while that picker is open, so the case is modeled as said above.
4. **The row check passed with no row.** Agreed. Each other-tool session now needs exactly one row, under its own agent
   or `unknown`.

## What I ran

On this shared measuring Mac I ran only static checks, never a test, a hub, cargo or a build:

- `node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/18-redraft-callers/tsconfig.json`, which exits 0
  (node_modules was linked from the main checkout for the check, then removed).
- Each TypeScript twin laid in place, `tsc --noEmit -p` run on its package, and the files restored. No twin adds an
  error in the file it edits. That checkout's packages give errors of their own against the linked node_modules, so
  only the change was compared. The Rust twin was not compiled: it swaps a closure `|(name, _)| name` for `|_| agent`,
  which returns the same `&str`.
- `node scripts/comment-ratchet.mjs`: PASS. `node scripts/wait-ratchet.mjs`: PASS. `node scripts/alone-lint.mjs`: PASS.
  `node scripts/twins-lint.mjs --listed`: PASS. `node scripts/loads-lint.mjs` exits 1 on
  `tests/acceptance/284/helpers.ts` only, which this folder doesn't touch.

## What this suite does not prove

- That the real Cursor CLI and Grok send these payloads and variables: neither is in the corpus. Recording one of each
  under `adapters/corpus/` should replace the stand-ins' shapes.
- That Claude Code fires no hook while its picker or trust dialog shows, beyond what its hooks page says. A recorded
  session with the picker open would settle it.
- "Never as claims or asks" is read as no `claim.*` and no `ask.*` event naming the session under `claude-code`, by the
  event's `agent` or its `data.agent`. A claim or ask under the session's own agent is allowed. An ask filed elsewhere
  with no reference to the session would go unseen.
- Each other-tool session must have exactly one `sessions.read` row. A hub that recorded its events but listed no
  session for it fails. I read "recorded under their own agent" as a session listed under that agent.
