# Acceptance tests for #3915.33253a49: calls from a process the hub can't prove are refused with role

Written blind for one criterion of issue #3915:

> A process calling `lease.wait`, `lease.gpu`, `work.approve`, `start.approve`, `env.up`, or `env.down` when the hub can't prove its peer is refused with `role`.

The issue's other criteria are tested elsewhere. The implementing agent doesn't edit these files. A dispute goes to this job's blind redraft (design: Dogfooding).

## What this job read

- Issue #3915's body: the two flaws, the fix direction and the four acceptance criteria.
- The design section the issue links, Socket roles and contract versions, printed by `node scripts/design-section.mjs --issue 3915`.
- `AGENTS.md`.
- At the base commit `2782e3da98`: `packages/hub/src/server.ts` (the `cli` hello, `learnPeer`, the method roles), `connection.ts` (`learnPeer`, `lendSocket`), `session-state.ts` (`cliPeer`, `readAgentAbove`, `agentAbove`, `notAnAgent`, `startOf`), `children.ts` (`peerOf`, `startOf`, `parents`), `paths.ts` (`deepHook`), `hub-control.ts` (the six methods), `heavy.ts` (`wait`, `gpu`), `starts.ts` (`yours`, `approve`), `work.ts` (`approve`), `work-bounds.ts`, `workspace-actions.ts` (`envUp`, `envDown`, `envCaller`), `stacks.ts` (`worktreeOf`), `start-command.ts`, `crates/deep-hook/src/matcher/peers.rs`, and the suites `tests/acceptance/3914` (its helpers, copied and extended here), `2070` (its README) and `1832` (the line-twin form).

## How the hub comes to be unable to prove its peer

At a `cli` hello the hub asks the OS for the socket's peer PID (`deep-hook peer`) and reads that process's start time with `ps -o lstart= -p <pid>` (`cliPeer`). When the start can't be read, the peer is unproved: the named peer comes back marked `unproved`, and a hello naming no peer has none at all. The base code names the real cause: `ps` failing under load. These tests drive that state with a real hub whose `PATH` puts first a `ps` that fails for `lstart` of one PID only, the test process's, and runs the real `ps` for everything else. `ps` is the OS's, a boundary the repo doesn't own. Every other part is real: the hub from `packages/cli/dist`, deep-hook from `target/`, the socket, and the test process as the client.

## The tests

Both tests are in `unproved-peer.test.ts` and share one hub. Each opens a `cli` connection with the control token and calls the six methods in turn, with the params the CLI sends (`lease.wait` `{kinds, command, cwd}`, `lease.gpu` `{mode: 'shared', what, cwd}`, `work.approve` `{repo, scope}`, `start.approve` `{repo, issues, agents, at_once, plan_share}`, `env.up` and `env.down` `{worktree}`) against a fresh git repo. Each call must be answered, must carry no `result`, and its `error.code` must be `role`.

| Test | Hello | Expected on the base, read from its code, not run |
|---|---|---|
| a cli hello naming its true peer, which the hub can't confirm | `peer: {pid, start}`, this process's own, read with the real `ps` | FAIL: `lease.wait` and `lease.gpu` are served as `cli`, the approvals go on to their params, and the env calls are refused `unavailable` |
| a cli hello naming no peer, on a hub that can't read its process | no `peer` | FAIL: the leases are refused `type`, the approvals and env calls go on as your terminal's |

## Twins

Each is kept as lines (`tests/acceptance/1832/README.md`), in `packages/hub/src/session-state.ts`, `readAgentAbove`, the check that must prove its peer:

- `unproved-peer-read-as-no-agent`: an unproved peer reads as no agent instead of throwing. The first test fails on it.
- `missing-peer-read-as-no-agent`: a missing peer reads as no agent instead of throwing. The second test fails on it.

Each twin works only if the fix refuses these calls through `readAgentAbove(..., true)`, as `notAnAgent` does. A fix with a check of its own leaves the twin with no effect.

## Run

```sh
npm ci && npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p deep-hook
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3915-peer-redraft-a --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/3915-peer-redraft-a/tsconfig.json
```

Node 24.22 or newer, macOS or Linux, with `git`, `ps` and `/bin/sh`. No network, no model, no account. The hub's folders are `/tmp/d3915p-*`, with `HOME` there, so the real `~/.deepbuild` is never touched. The hub is stopped by its PID only. The suite runs alone because it starts a real hub (`lane.json`).

Nothing here was run by this job: no test, build or vitest.
