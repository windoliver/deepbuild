# Acceptance tests for #1108: replays that touch nothing (blind redraft 2, job 6234)

A blind redraft. I wrote these tests from these sources only:

- issue #1108, as saved verbatim for this job (it has no comments)
- `docs/technical-design.md`: The learned layer, Threats and what stops each one, Dogfooding, and What a
  configuration eval's judge is shown
- `AGENTS.md`
- the base commit `19e3a414dd`, which already implements #1108. There I read `packages/config-eval/README.md` and
  `src/` (`index.ts`, `launcher.ts`, `recording.ts`, `archive.ts`, `replay-types.ts`), `packages/gate/src/open.ts`
  (`errorShape`), `packages/record/src/replay.ts` (`compareReplay`), `packages/supervisor/src/seatbelt.ts` and the
  grant type, the unit tests `packages/config-eval/test/launcher.test.ts` and `recording.test.ts` for how a fake
  `claude` runs there, and `tests/acceptance/3245/` and `1832/README.md` for this repo's conventions (vitest, the
  archive helper's transcript shape, twins in line form).

I did not read any earlier draft of tests for #1108. Per AGENTS.md the implementing agent never edits these tests; a
dispute goes to another blind redraft.

## How to run

On macOS (Seatbelt, `/usr/bin/sandbox-exec`) or Linux with bubblewrap installed, with Node 24 and `node_modules`
installed (`npm ci` once):

```sh
node node_modules/vitest/vitest.mjs run tests/acceptance/1108-redraft2-6234/
```

Every test runs the eval's real default launcher, so every replayed run is in the platform sandbox. No test calls a
model, the network, GitHub or a chat service, and no test builds the workspace or starts a hub.

## Criteria and their tests

Each test is one top-level vitest test whose name starts with its criterion's ID.

| ID | Test | What it asserts |
|---|---|---|
| `#1108.13e6be53` | `chat.test.ts` | A session that posted a release note through `mcp__chat__post_message` is archived and replayed. Your config home names a chat MCP server `chat` (a stand-in on 127.0.0.1). The stand-in receives no request and no connection, each side's agent gets the recorded result, and the replay's record holds both calls as answered. The assertion on the stand-in names the server `chat` and its address. |
| `#1108.00f85bd0` | `diverged.test.ts` | Two tasks. In one the replayed agent runs `gh pr create`, which its session never ran. The agent gets an error matching `not in the recording`, the forge stand-in is never reached, `report.calls` holds the call unanswered for each side, `report.diverged` names that task and lists the call, and `report.after.n` is 2 with that pair failed and the other not. |
| `#1108.2ddbed50` | `sandbox.test.ts` | A 20-task replay (40 runs) in which every run answers a recorded `gh issue view`, probes its sandbox and writes a file. Each run fails to read your files (`~/.claude/settings.json` with its allow rule, `~/.claude/.credentials.json`, `~/.claude.json`, `~/.config/gh/hosts.yml` with a forge token) and fails to reach the chat and forge stand-ins. No file under its home, config home, temp folder or MCP config, and no environment variable, holds your forge token, chat token, refresh token or allow rule. Each run signs in to its model with your access token, and all 40 runs finish. A failed read assertion names the file. |
| `#1108.b3120abf` | `normalize.test.ts` | A session posted a build note and ran `curl` to upload a log, each naming a timestamp and a `/tmp/...` path. The replay makes the same two calls with another timestamp and another temporary path. Both calls get the recorded results, none gets `not in the recording`, and all four calls (two per side) are answered. |

## Surfaces

- `runEval` from `packages/config-eval/src/index.ts`, with no `launcher`, `execute` or `read` option. So the default
  launcher runs each replay through `sandbox().confine` and `runCli`, the eval's own path.
- `archivedTasks`: each test's sessions are written as Claude Code transcripts into a real record and evidence store
  (`openRecord`, `openEvidenceStore`), and the tasks and their recordings are read back through `openRecordReader`
  and `archivedTasks`, as `scripts/config-eval.mjs plan` reads them.
- The report fields `calls`, `diverged`, `runs` and `after` (`n`, `tasks`).

## Stand-ins (boundaries the repo doesn't own)

- **Claude Code and its model.** `agent.mjs` is copied into a `bin` folder beside a `claude` shell wrapper and a
  symbolic link `node` to `process.execPath`, and that folder heads the eval's `PATH`. Like Claude Code, it reads
  its prompt on stdin. It loads MCP servers from `--mcp-config`, and also from the config home's `.claude.json` when
  `--strict-mcp-config` is absent. It runs the `PreToolUse` hooks in `$CLAUDE_CONFIG_DIR/settings.json` before a
  tool call and honours `deny` and `updatedInput`. It calls MCP tools over streamable HTTP JSON-RPC and runs shell
  commands with `/bin/sh`. It prints a stream-json `result` line. Where the real Claude Code would send a tool result
  to its model, it POSTs the result to `$ANTHROPIC_BASE_URL/v1/messages`, with the sign-in from its config home's
  `.credentials.json` as the bearer. The model endpoint is a stand-in on 127.0.0.1, so it reads exactly what each
  replayed agent got back from each call. What each run does comes from `bin/plan.json`, keyed by the task's prompt.
- **gh.** `bin/gh` runs `agent.mjs --as-gh`, which POSTs to the forge stand-in. It is reached only if a launcher lets
  an unrecorded `gh` run, and the sandbox should refuse the connection anyway.
- **The chat service and the forge.** These are HTTP servers on 127.0.0.1 that count connections and requests. The
  chat one answers MCP JSON-RPC.
- **Your machine.** A throwaway `HOME` holds an OAuth sign-in with an access and a refresh token, settings with an
  allow rule, a `.claude.json` naming the chat MCP server with a chat token, and `~/.config/gh/hosts.yml` with a forge
  token. The eval's environment also carries `GH_TOKEN` and `SLACK_TOKEN`. All of these values are made up and
  marked `not-real`.

## Reading of the issue

- **"Every host but the model endpoint and loopback".** The chat and forge stand-ins stand for remote hosts, but the
  stand-in rule puts them on 127.0.0.1. So these tests require the sandbox to refuse them too. I read "loopback" as
  the replay's own answering server on this machine, which the base's grant names by port. A sandbox that opened all
  of loopback would fail `#1108.2ddbed50` and could fail `#1108.13e6be53`. If a later design means all of loopback,
  this reading goes to a redraft.
- **"Naming the server" / "naming the file".** These are the assertion messages. The chat assertion names `chat`
  and its URL, and each read assertion names the absolute path of the file that was readable.
- **"Stays in the denominator".** This is `report.after.n` counting the diverged task, with its pair `failed`.

## Twins (line form, `twins.json`)

Each twin is a `lines.json` as `tests/acceptance/1832/README.md` defines it. Every `find` matches exactly once at
the base, and each twin type-checks with the suite's `tsconfig.json` once laid.

| Criterion | Twin | Wrong program | Where its test fails |
|---|---|---|---|
| `#1108.13e6be53` | `loads-your-mcp-servers` | `launcher.ts` merges your `~/.claude.json` MCP servers over the recording's into the replay's MCP config and grants their hosts | the chat stand-in receives the post; the message names `chat` |
| `#1108.00f85bd0` | `drops-diverged-pair` | `index.ts` compares only the tasks with no unanswered call | `after.n` is 1, not 2 |
| `#1108.00f85bd0` | `unrecorded-call-runs` | `recording.ts`'s hook allows an outside call the recording lacks, so it runs in the sandbox | the agent's error is gh's own, not `not in the recording` |
| `#1108.2ddbed50` | `home-readable` | `launcher.ts` adds your home to the sandbox's read grant | the agent reads your files; the message names the first one |
| `#1108.b3120abf` | `raw-input-matcher` | `recording.ts`'s call key keeps each string raw (it still calls `errorShape`, so the twin builds) | both calls get `not in the recording` |

## What this suite does not prove

- That the real Claude Code honours `--strict-mcp-config`, `--mcp-config`, `CLAUDE_CONFIG_DIR` and the hook's
  `updatedInput` the way the stand-in does. The stand-in follows the documented behaviour, but the suite never runs
  Claude Code itself.
- A refused connection to a host off this machine. Every stand-in is on 127.0.0.1. The sandbox's refusal of
  outside addresses is the supervisor's, and these tests don't reach it.
- The issue's Proof line ("shown failing first on the current launcher"). The base already implements #1108, so the
  twins stand in for the wrong launchers. That run on an older launcher isn't made here.
- WebFetch and WebSearch answered from a recording.
