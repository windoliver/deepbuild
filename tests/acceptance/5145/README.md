# Acceptance tests for #5145: a `deep_run` held on a host grant starts one run per grant answer

Written first, blind, by a job that saw only issue #5145, `docs/technical-design.md` and the base commit `59f04a7da`.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

- Issue #5145: what happens, Expected, Proof.
- `docs/technical-design.md` and `AGENTS.md` at the base.
- The base, for surfaces only: `packages/hub/src/mcp-operations.ts` (`mcpCall`, `runCheck`, `runOne`: a check naming
  `host:` goes to `runs.start`), `runs.ts` (`start` awaits `hosts().granted(host)` before `launch`, which appends
  `run.started`), `hosts.ts` (`granted`: one open ask per host, every caller awaiting the same answer, the host's facts
  read over `ssh` before the ask is raised; `answered`; `run` and lingering), `mcp.ts` (`deep mcp`: its 55 s wait, and
  `notifications/cancelled`), `server.ts` (`mcp.cancel`), `claude-settings.ts` (`MCP_TOOL_TIMEOUT`), and the suites
  `1942`, `1947` (hub in a temp home, the agent through the real deep-hook and its own `deep mcp`, `deep inbox answer`,
  `events.read` on the cli role) and `1122` and `packages/hub/test/hosts.test.ts` (a stand-in `ssh` on `PATH`).

## Criterion and test

One criterion, `#5145.777516d5`: the Expected paragraph without its label (`#5145.` and the first 8 hex of SHA-256 of
its text). The `describe` title is the ID and the text; the test's own name starts with the ID too.

| File | Test | What it holds |
|---|---|---|
| `held.test.ts` | `#5145.777516d5 two deep_run calls for one host check and claim, made while its host grant is open, and one answer to that grant start one run of the check` | after the agent calls `deep_run` twice for the check `remote` (naming `host: dh5145`) and its claim while the host grant for `dh5145` is open, and you answer that grant once, the record holds exactly one `run.started` for that check and claim |

## How it drives the product

- **The hub**: a real `deep hub run` from `packages/cli/dist/main.js` in a temp home `/tmp/dh5145-<id>/h`, with
  `DEEP_HUB_TEST_CONFIRM` (the OS confirming you, stubbed) and `MCP_TOOL_TIMEOUT=30000` (also in the home's
  `~/.claude/settings.json` `env`), so the hub knows the client's tool timeout whichever way it reads it.
- **The host**: `dh5145`, the only `Host` the home's `~/.ssh/config` names. No machine stands behind it. `ssh` is
  OpenSSH, a boundary DeepBuild doesn't own, so a stand-in `ssh` (written at run time to `/tmp/dh5145-<id>/bin`, first
  on every child's `PATH`) answers every call as a reachable host whose shell runs nothing: it logs its arguments and
  exits 1. The base reads the host's facts before raising the grant (that read fails at once and the ask is raised
  without them, as `granted` allows); `run.started` is appended before anything reaches the host, and the run then
  ends failed when lingering can't be read. Nothing the test counts depends on the host.
- **The agent** (`fixtures/agent.mjs`, #1947's with one change: a call past its timeout answers `timedOut` instead of
  failing): stands for Claude Code in the repo `/tmp/dh5145-<id>/work`, one commit holding `.deepbuild/done.yaml`,
  trusted in `~/.claude.json`. Its hooks are the real deep-hook (SessionStart, UserPromptSubmit) and its tools its own
  `deep mcp`, initialized as `claude-code`.
- **The flow** (`heldTwice` in `helpers.ts`):
  1. `deep_claim` for the session, then `deep_run {check: remote, claim}` (the first call).
  2. The test polls the record (`events.read` on the hub's cli-role socket) until an `ask.created` names `dh5145`,
     offers an `allow` option and isn't a root plan: the host grant, now open.
  3. The client waits for the first call up to its own 30 s tool timeout, as Claude Code does; past it, it sends
     `notifications/cancelled` for that call, as an MCP client does.
  4. It calls `deep_run` again with the same check and claim (the retry), and gives that call up to 5 s to answer;
     the hub records nothing when it holds a call, so a call still unanswered after 5 s is taken as held.
  5. You answer the grant once: `deep inbox answer <ask> allow`.
  6. The test polls the record until the second call has answered (or reached the client's timeout), at least one
     `run.started` for the check and claim exists, each such run has its `run.finished`, and no such event has come
     for 3 s; at most 2 minutes. Then it counts.
- **The assertion**: `expect(started.length, <what happened>).toBe(1)`, where `started` is every `run.started` whose
  `data.check` is `remote` and `data.claim` the session's claim.

## Both fixes the issue allows pass it

- **A held call returns early, saying it waits on the grant**: the first call answers before 30 s and the second at
  once; neither starts a run of its own on the answer beyond the one waiting start. One `run.started` after the answer.
- **A retry joins the run already waiting**: the first call is held, times out on the client and is cancelled; the
  retry joins the waiting start and answers once it has started. One `run.started`.

The test reads neither call's answer; it counts runs. A fix that starts no run on the answer fails (0), as does one
that still starts a run per held call (2).

## Expected failure on the base

On `59f04a7da` both calls wait in `granted` on the same ask; the cancel of the first leaves its call running in the
hub; the one answer resolves both, and each goes on to `launch` and appends its own `run.started`. So the test fails at
its one `expect`:

```
AssertionError: run.started for the check remote on claim:<id> after two deep_run calls held on the host grant ask:<id> and one answer to it (runs: run:<a>, run:<b>; the first call answered no answer within the client's 30 s; the second answered {…"outcome":"running"…}): expected 2 to be 1
```

A world that can't be built (missing builds, a hub that doesn't start, a hook that fails, no claim, no grant asked
within 60 s, `deep inbox answer` failing) fails the test with one `BLOCKED:` message instead, never as a pass.

## Run it

macOS or Linux, the repo's Node first on `PATH`:

```sh
npm ci
npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -p deep-hook -p deep-evidence
node node_modules/vitest/vitest.mjs run tests/acceptance/5145
node node_modules/typescript/bin/tsc -p tests/acceptance/5145/tsconfig.json
```

The file takes about a minute once the hub is up: the client's 30 s timeout on the first call is real time. Its own
timeouts are set in the file (`beforeAll` 15 minutes, the test's reading none). No VM, network beyond the hub's
socket, model or `git` remote is used, so it needs no `lane.json`.

## Safety

Everything local is under `/tmp/dh5145-<id>/`, removed after the file. Every hub, `deep` command, `deep mcp` and
deep-hook runs with `HOME` in that folder and without the caller's `DEEP_*`, `XDG_*`, `CLAUDE*`, `CODEX*`, `MCP_*`,
billing keys, `SSH_AUTH_SOCK` or `NODE_OPTIONS`. Every process the file started is stopped by its PID (the hub's
children by PID and start time); nothing is stopped by name or port. Messages replace the temp folder with `<tmp>` and
the home with `~`.

## Readings where the issue leaves a choice

1. **"Twice while the grant is open"**: the first call, then the retry after the client gave up on it, both before
   the answer, as in the issue's report (a timeout, then a retry held on the same ask).
2. **The client's timeout** is Claude Code's 30 s named in the issue, set as `MCP_TOOL_TIMEOUT` for the hub and
   followed by the client itself.
3. **"One grant answer starts one run of a check"**: exactly one `run.started` for that check and claim once the
   record settles after the answer.

## Doubts

- The 5 s given the retry before the answer stands for "the retry reached the hub and is held", which the base doesn't
  record. On a loaded machine a retry slower than that to reach the hub would make the base start one run and then a
  second one after the grant is already given; the base still fails (2), but a joining fix could then see its retry
  arrive after the waiting start launched.
- The base raises the grant ask after a facts read over `ssh`; with a real unreachable host that read retries for up to
  three minutes. The stand-in exits 1 at once, so the ask comes in seconds. No VM is needed.
