# #18 blind redraft: every reply is watch-only (`#18.1c162666`)

A blind redraft of one criterion of issue #18, written from the issue and the design at base commit `fb7f1aa293`,
without reading any test under `tests/acceptance/18/` or `tests/acceptance/18-redraft-*`, the git history, or the PRs
and comments about #18.

> Every reply is watch-only: no decision fields
>
> Note (owner, 2026-12-28): a PreToolUse reply that runs a heavy command under `deep lease` (its `updatedInput`) is
> allowed in a watch-only session and is not a decision field in this criterion's sense; every other decision field
> stays forbidden. Design: "Watch-only is about gates: the shipped guard entries block from the first minute" (#1100).

The ID is the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space collapsed. Every test title
carries it as literal text.

## What was read

- The issue body (`gh issue view 18 --json body`), and `AGENTS.md`.
- `docs/technical-design.md`: "Hooks are evidence, not a state machine", "Before each command" (the guard engine,
  `heavy.command@1`, "A Claude Code rewrite carries no decision"), "Socket roles and contract versions", "Ask", the
  watch-only paragraphs of "What each agent gives us", "Numbers version 0 has to hold", "How we know version 0 works",
  "Dogfooding", and the DeepBuild app row (#1100's line).
- Product surfaces at the base, to find what the issue names: `packages/cli/src/main.ts` (`deep setup`, `deep hub`),
  `packages/hub/src/setup.ts`, `setup-steps.ts` and `contracts/setup-steps.json` (which rows setup runs here),
  `packages/hub/src/claude-settings.ts` (the entries setup writes), `packages/hub/src/hook-replies.ts` and the hook path
  of `packages/hub/src/server.ts` (how a reply is made), `packages/hub/src/paths.ts` (where the hub and its token live),
  `crates/deep-hook/README.md`, `crates/deep-hook/src/heavy.json` and `heavy.rs` (the shipped heavy entries and the
  leased form), `adapters/claude-code.facts.json` (versions, hook timeouts, payload fields, mapping) and the payloads and
  transcripts of `adapters/corpus/claude-code/2.1.332/` and `2.1.308/tools/`, for their shape only.
- Tooling: `scripts/lanes-lists.mjs`, the headers of `scripts/comment-ratchet.mjs`, `wait-ratchet.mjs`,
  `alone-lint.mjs`, `loads-lint.mjs` and `twins-lint.mjs`, `tests/acceptance/1832/README.md` (the line form), and
  `tests/acceptance/15-redraft-ids-store/` and `80-redraft-ids/` for form.

## The surface under test

Everything runs through the real programs, in a temp folder of its own:

1. **`deep hub run`** (`node packages/cli/dist/main.js hub run`), with `HOME` a fresh temp home, until it prints its
   ready line. It is started first, so `deep setup` finds a hub answering and asks no login service.
2. **`deep setup`**, in that home, which writes DeepBuild's entries into the home's `~/.claude/settings.json`. A stand-in
   `claude` on `PATH` answers `--version` with the newest version the facts cover, so setup's install row doesn't run.
   With no project's checks approved, the session below is watch-only, as setup's own line says.
3. **Claude Code**, as `fixtures/claude-code.mjs`: one long-lived process that, for each hook it is handed, reads the
   home's settings, picks the groups whose matcher fits, and runs each `command` entry the way Claude Code does, through
   `/bin/sh -c` with the payload on stdin and the entry's timeout (else the facts' default for that hook). Entries marked
   `async` or `asyncRewake` (the Stop waiter) run in the background in Claude Code and are not read here. So every
   reply read is **deep-hook's**, printed for the hub's answer.
4. **The record**, read through the hub's socket (`events.read` as the cli role, with the home's control token): after
   the session and its resume, the record must hold for that session at least two `session.start`, three `user.ask` and
   two `session.end` events, so the resume's start, its prompt and its end reached the hub too, and at least one each of
   `tool.before`, `permission.request`, `tool.after` and `agent.stop`, or the run is `BLOCKED`. Without this a hub that
   never answered would pass: deep-hook fails open with an empty reply.

The session is one a person would have, its payloads shaped as the corpus records them and its transcript written under
`~/.claude/projects/` with the facts' newest version on every entry, so the session is on a covered version and its
gates are watch-only for want of approved checks, not for an unknown version:

SessionStart, InstructionsLoaded; a typed prompt; `git status --short` (PreToolUse, PostToolUse); a Write of
`notes.txt` with its PermissionRequest and permission Notification; `ls build-output` failing (PostToolUseFailure);
`cargo build` (PreToolUse, then PostToolUse with whatever input the reply rewrote it to); an MCP call
`mcp__docs__search` with an Elicitation, its Notification and ElicitationResult; a subagent's SubagentStop and a
TaskCompleted; a FileChanged for the file the SessionStart reply asks to watch; Stop after the turn's work; an idle
Notification; a second prompt that ends in StopFailure `rate_limit`; SessionEnd. Then the same session resumed
(SessionStart `resume`), a prompt answered with no tool call and its Stop, and SessionEnd. After the record check the
hub is stopped by its PID, and a second session (start, prompt, `git status`, a Write with its PermissionRequest,
`cargo build`, Stop, SessionEnd) reads deep-hook's own replies with the hub away.

The session sends every hook the facts for its version name a payload for: the issue's nine, and InstructionsLoaded,
Notification, Elicitation, ElicitationResult, FileChanged, SubagentStop and TaskCompleted. A hook setup installs no
DeepBuild entry for gets no DeepBuild reply, so its test has nothing to judge and passes on none; one of the issue's
nine missing is `BLOCKED`. Setup installing an entry for a hook the facts name no payload for is `BLOCKED`, since the
session can't send it and its reply would go unread. A hook setup installs an entry for that runs no entry, or a
deep-hook that exits other than 0 or 2 (a crash, a timeout), is `BLOCKED` too: there is no reply to judge.

## What counts as a decision field

From Claude Code's hook output as the issue's reference (code.claude.com/docs/en/hooks) names it:

- exit code 2, which blocks a call, a prompt or a stop;
- top level: `decision`, `stopReason`, `continue: false`;
- under `hookSpecificOutput`: `permissionDecision`, `permissionDecisionReason`, `decision` (PermissionRequest's
  behavior), `updatedPermissions`, `updatedMCPToolOutput`, `action` and `content` (an elicitation's answer), `interrupt`,
  and `updatedInput`.

`additionalContext`, `systemMessage`, `suppressOutput`, `watchPaths` and plain stdout are words or watch requests, not
decisions, and are allowed.

The owner's note is read as one exception: `hookSpecificOutput.updatedInput` on the PreToolUse of a heavy command,
`cargo build` (a shipped `heavy.command@1` entry), whose `command` is `deep lease [kinds] -- <the command as typed>` (or
its `/bin/sh -c '…'` form), and whose other fields are exactly the call's own as typed: none dropped, changed or
added. The waits' deadline `timeout` rides a rewrite only in a session that bypasses approvals, and this one never
does (`permission_mode: default`), so no correct program adds a field here. Each kind before `--` is one word of
letters, digits, `:`, `.` or `-` and never `--` itself, so a leased form that runs anything before the typed command
fails. An `updatedInput` on any
other call, or one on the heavy call that runs anything but the typed command under `deep lease` or drops, changes or adds a
field, is a decision field. So is any other decision field beside the rewrite. The rewrite is allowed, not
required: a heavy call let through as typed passes. That the case ran is checked by the call itself: the heavy call's
PreToolUse must have been sent and answered by a DeepBuild entry, or the test is `BLOCKED`.

No call in the session matches a shipped block entry, so #1100's guard blocks are never asked for here; whether such a
block is a decision field in this criterion's sense is left to the guard suites.

## How to run

From the checkout root, with the workspace and deep-hook built (`npm run build`, `cargo build -p deep-hook`):

```sh
npx vitest run tests/acceptance/18-redraft-replies/
```

It starts a hub and runs setup in a temp home, so `lane.json` runs it alone. Not timed here; a few
hooks are held by the hub up to 10 s each.

## Wrong programs

Each twin is in line form (`twins/<name>/lines.json`, as `tests/acceptance/1832/README.md` defines it), listed in
`twins.json` under `#18.1c162666`, and edits product code only:

| Twin | Edits | What it breaks | The test that fails, at its assertion |
|---|---|---|---|
| `core-reply-approves` | `packages/hub/src/hook-replies.ts`, `coreReplyLine` | every reply the core gives a held hook carries `decision: "approve"` | the SessionStart reply's |
| `permission-none-allows` | `packages/hub/src/server.ts`, `permissionReply` | a permission prompt no decision covers is answered `behavior: allow` | the PermissionRequest reply's |
| `lease-with-allow` | `hook-replies.ts`, `heavyReply` | the note's boundary from above: the `deep lease` rewrite also carries `permissionDecision: "allow"`, as Codex needs | the cargo build PreToolUse reply's |
| `leases-every-shell-call` | `hook-replies.ts`, `heavyReply` | the note's boundary from above: every shell call, heavy or not, is rewritten under `deep lease` | the PreToolUse replies to calls that run no heavy command (`git status`, `ls`) |
| `heavy-denied-not-rewritten` | `hook-replies.ts`, `heavyReply` | the note's boundary from below: the heavy call is denied once with its leased form (exit 2) instead of being rewritten | the cargo build PreToolUse reply's |

Each was checked to match its file at exactly one place at the base; each edit keeps the types its file already had
(`out` and `specific` are `Record<string, unknown>`, and `line` is already imported in `server.ts`), so it builds under
the hub's tsconfig.

## What this job ran

Only static checks, as its brief allows (no test was run, no hub started, no build):

- `node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/18-redraft-replies/tsconfig.json`
- `node scripts/comment-ratchet.mjs`, `node scripts/wait-ratchet.mjs`, `node scripts/alone-lint.mjs`,
  `node scripts/loads-lint.mjs`, `node scripts/twins-lint.mjs --listed`
- a script that counted each twin's `find` lines in their files at the base: each matches once.

The twins were not built and the tests were not run; the before lane is the first run of either.

## The fresh read, and what changed

A fresh reader's four points on the first draft (commit `15a9606689`), and what this revision does:

1. **The heavy call's rewrite was required.** Agreed: the note allows it, and a correct program that lets `cargo build`
   through as typed read `BLOCKED` for good. The test now only requires the heavy PreToolUse to have been sent and
   answered. The twins on the note's boundary still fail it.
2. **A new hook entry blocked the suite.** Agreed. The session now sends SubagentStop and TaskCompleted too, so every
   hook the facts name a payload for is sent, and a hook setup installs no entry for has no reply to judge.
   Only an entry for a hook the facts name no payload for is still `BLOCKED`, since its reply can't be read.
3. **The rewrite had to keep the typed input exactly.** Agreed: the rewrite now must keep each typed field and may add
   fields, as the hub's merge with an earlier `updatedInput` (the waits' `timeout`) does.
4. **Paths the session never took.** Partly agreed. Added: a resumed SessionStart, a Stop after a turn with no tool call,
   and a second session with the hub stopped, whose replies are deep-hook's own. Not added: a hub reply that arrives
   after deep-hook gave up. Then what Claude Code reads is deep-hook's own late reply, which this suite does judge, and
   nothing any surface named by the issue or design tells this suite which replies came from the hub in time. Making
   the hub late takes a planted delay (`DEEP_HUB_TEST_LATE_REPLY`), a test-only hook into the implementation that a blind
   draft shouldn't lean on. So deep-hook's late path is not reached here. That covers its lease rewrite and its denial of
   matched block entries. The record check proves the hub took each hook, not that each reply was the hub's.

## The second fresh read, and what changed

A second reader's four points on commit `c3b784cb1d`, all agreed and made:

1. **Added fields passed.** A rewrite that added `dangerouslyDisableSandbox` or `run_in_background` beside the lease
   passed. The rewrite's fields other than `command` must now equal the typed call's exactly. The first revision allowed
   additions for the waits' `timeout`, which only a session that bypasses approvals gets; this one doesn't.
2. **Words before the command passed.** `deep lease -- rm -rf . -- cargo build` read as the lease of `cargo build`.
   The kinds before `--` are now single words that are never `--`.
3. **Signals after the hub was gone.** `close()` signalled the hub's process group long after the hub had exited, so a
   reused PID could have been signalled. Every signal now goes only to a child this suite started that hasn't exited, and
   to the hub's group only while the hub itself is still running and so still holds its PID. Once the hub has exited,
   nothing in its group is signalled; anything it left there is not stopped by this suite.
4. **The record check didn't cover the resume.** It now requires two `session.start`, three `user.ask` and two
   `session.end` events for the session, as listed under the surface.

## What this suite does not prove

- The Stop and StopFailure waiter's output (an `asyncRewake` entry): Claude Code reads it only when it exits, an
  answer later, and no ask is open here.
- A gated session (approved checks), a session on a version past its facts, Codex, pi and paseo: other criteria.
- deep-hook's reply with the hub reached but late (point 4 above).
- A live Claude Code session: the stand-in runs the entries setup wrote as Claude Code does, but it is not Claude Code.
