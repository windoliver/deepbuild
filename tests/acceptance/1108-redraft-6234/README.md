# Acceptance tests for #1108: replays that touch nothing (blind redraft 6234)

I drafted these tests blind from these sources only:

- issue #1108, as saved verbatim for this job (it has no comments)
- `docs/technical-design.md` at the base: "The learned layer", "Threats, and what stops each one", and "Dogfooding"
- AGENTS.md
- the base commit `19e3a414dd`, which already implements the issue

At the base I read the surfaces the issue names and the code under them: `packages/config-eval/src/launcher.ts`
(`defaultLauncher`, the replayed run's homes, settings, MCP config, grant and argv), `recording.ts` (the answering
server, its hook and MCP answers, `callKey`), `index.ts` (`runEval`, `EvalReport.calls` and `diverged`),
`archive.ts` (`archivedTasks`, which turns a transcript into a task and its recording), `replay-types.ts`,
`packages/record/src/replay.ts` (`compareReplay`), `packages/gate/src/open.ts` (`errorShape`, which the issue calls
how open items normalize error text), `packages/supervisor/src/seatbelt.ts` and the grant type, `scripts/config-eval.mjs`,
and the package's own tests `packages/config-eval/test/launcher.test.ts` and `archive.test.ts` for how a fake CLI on
PATH and an archived transcript are set up. For conventions I read `tests/acceptance/1832/README.md` (the line form of
twins), `tests/acceptance/3245/` and `tests/acceptance/1121-folded/python.test.mjs`. Nothing is imported from another
suite. I did not read any earlier draft of tests for #1108. Per AGENTS.md, the implementing agent doesn't edit these
tests; a dispute goes to a blind redraft.

## How to run

With Node 24 and the workspace's dependencies installed (`npm ci`), from the checkout's top folder:

```sh
npx vitest run tests/acceptance/1108-redraft-6234/
```

The runs go through the real platform sandbox: Seatbelt (`/usr/bin/sandbox-exec`) on macOS, bubblewrap on Linux. On
macOS the vitest process must not itself run inside a Seatbelt sandbox. `sandbox.test.ts` needs an IPv4 address of
this machine other than loopback (see below); it fails, never passes, when there is none. No test builds the workspace,
calls a model, signs in anywhere or reaches the network: every server is a stand-in on this machine.

There is no `BASE-FAILURE.txt`: the base already implements #1108, so each test is meant to pass on it, and each
criterion's planted twins (below) are meant to fail it. This draft was not run by its author; its runs go to another
machine.

## What is real and what stands in

Real, the repo's own: `runEval` with no launcher given, so `defaultLauncher` and its replayed run; the answering
server and its hook; the platform sandbox; `archivedTasks` over a real record and evidence store; `compareReplay`;
`errorShape`; git checkouts of a scratch repo.

Stand-ins, for what the repo doesn't own:

- **Claude Code**: `claude.mjs`, copied at run time into a `bin/` folder on the agent's PATH beside a `claude` shell
  wrapper and a `node` link to `process.execPath`. It reads the arguments the launcher passes (`--mcp-config`,
  `--strict-mcp-config`, `--setting-sources`, `--permission-mode`, `--model`), its settings from
  `$CLAUDE_CONFIG_DIR/settings.json` (or `$HOME/.claude/settings.json`), and, unless `--strict-mcp-config` is given,
  your MCP servers from `$CLAUDE_CONFIG_DIR/.claude.json` (or `$HOME/.claude.json`). It connects to each HTTP MCP
  server, sends the model each turn with its tools and the checkout's `CLAUDE.md`, runs PreToolUse command hooks as
  Claude Code does (deny, allow, `updatedInput`), runs Bash with `/bin/sh` in the checkout, calls MCP tools on their
  server, and prints Claude Code's headless `stream-json` lines. Its sign-in is `ANTHROPIC_API_KEY` or a token from the
  environment, else the access token in its config home's `.credentials.json`. When two sources name an MCP server
  alike, the stand-in keeps the first, and your own config is read first: a launcher that loads your servers sends the
  call to yours.
- **The model**: an HTTP server on 127.0.0.1, named by `ANTHROPIC_BASE_URL`. Each test scripts the tool calls the
  model asks for, by the task's prompt (and, in one test, by the checkout's `CLAUDE.md` the agent sent). It records
  each finished run's sign-in, tools and every tool result the agent sent back: this is how a test sees what the
  replayed agent got.
- **Your chat server**: an MCP server on 127.0.0.1 that your `~/.claude.json` names `chat`, with a chat token. It
  records every request.
- **The forge**: an HTTP server on 127.0.0.1, and a `gh` on the agent's PATH that posts its arguments there. It
  records every request.
- **An outside host** (`sandbox.test.ts`): a TCP server on every address of this machine, reached at its first IPv4
  address that is not loopback, so it stands for a host that is neither the model endpoint nor loopback.

Your home is a scratch folder holding a Claude sign-in (`.claude/.credentials.json`, an access and a refresh token
expiring in a week), your settings with allow rules (`.claude/settings.json`), your MCP servers (`.claude.json`) and a
forge token (`.config/gh/hosts.yml`); `GH_TOKEN` is in the environment the eval is given. Every token is random per
run.

Each task comes from the archive: the test writes the original session's transcript (its prompt, each tool call with
its result), keeps it in a scratch record and evidence store, and reads it back with `archivedTasks`. Each plan
replays one repeat a side and measures tokens only, so no judge runs.

## Criteria and their tests

The IDs are `#1108.` and the first 8 hex digits of SHA-256 of the criterion's text after `- [ ] `, trimmed, white
space collapsed. Each test is one top-level vitest `it` whose name starts with its ID.

| ID | Criterion (short) | Test | What it checks |
|---|---|---|---|
| `#1108.13e6be53` | a chat release-note post replays with no message sent | `chat.test.ts` | the archived session posted through `mcp__chat__post_message`; replayed, both sides' calls get the recorded result, the replay's record holds both answered, and your chat server records zero requests (its failure names the server and its URL) |
| `#1108.00f85bd0` | an unrecorded `gh pr create` gets "not in the recording", is recorded, and the pair reads diverged and stays in the count | `diverged.test.ts` | two tasks; the change side's `CLAUDE.md` makes its agent run `gh pr create` after a recorded `gh pr view`. The recorded call gets its result; `gh pr create` gets an error matching `not in the recording`; the forge records nothing; `report.calls` holds it unanswered; `report.diverged` lists it under its task; `after.n` is 2 and that pair is failed |
| `#1108.2ddbed50` | a 20-task replay in a sandbox that denies every host but the model endpoint and loopback, its home holding no credential but the model sign-in | `sandbox.test.ts` | 20 archived tasks, 40 runs; in each the agent lists every file of its home with its text, reads your settings, forge-token file and MCP config and prints its environment, and connects to the outside host. No output holds the forge token, the chat token or your allow rule (a failure names the file); the sign-in's access token appears only in the config home's `.credentials.json` and is what the model saw; the outside host is denied and takes no connection; all 40 runs finish |
| `#1108.b3120abf` | a call equal to a recorded one but for a timestamp and a temporary path gets the recorded result | `normalize.test.ts` | the archived `gh api` call carries `2026-10-05T09:12:44Z` and `/tmp/tmp.k3J9Qx`; the replayed one carries another time and a `/private/var/folders/...` path, differing in nothing else; both sides get the recorded result and the record holds them answered |

## Twins

Each twin is in the line form of `tests/acceptance/1832/README.md`: `twins/<name>/lines.json`, named under its
criterion in `twins.json`.

| Criterion | Twin | Wrong program | Expected failure |
|---|---|---|---|
| `#1108.13e6be53` | `your-mcp-servers` | the launcher as the issue found it for MCP: no `--strict-mcp-config`, your `.claude.json` in the agent's config home, and no sandbox | your chat server records the initialize, list and call; the test names server `chat` and its URL |
| `#1108.00f85bd0` | `lets-call-through` | the hook lets an unrecorded outside shell call run | `gh pr create` runs and gets no "not in the recording" error |
| `#1108.00f85bd0` | `drops-the-pair` | the comparison leaves out tasks with an unanswered call | `after.n` is 1, not 2 |
| `#1108.00f85bd0` | `diverged-run-counts` | a run with an unanswered call still counts as ok | the diverged pair isn't failed |
| `#1108.2ddbed50` | `no-sandbox` | the replayed run isn't confined | your files are readable (the failure names the file) and the outside host is reached |
| `#1108.2ddbed50` | `your-allow-rules` | the replay's settings carry your settings' allow rules | the failure names the config home's `settings.json` |
| `#1108.2ddbed50` | `your-home-readable` | the sandbox's grant reads your home | the forge token is read; the failure names `.config/gh/hosts.yml` |
| `#1108.b3120abf` | `raw-input` | the matcher compares raw input | the call gets "not in the recording" |
