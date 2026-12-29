# Acceptance tests for #3915, criterion `#3915.33253a49` (blind peer redraft B)

Written blind for one criterion of issue #3915: "A process calling `lease.wait`, `lease.gpu`, `work.approve`,
`start.approve`, `env.up`, or `env.down` when the hub can't prove its peer is refused with `role`." The issue's other
criteria are proven elsewhere and are not tested here. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job.

## Inputs

- Issue #3915's body, saved verbatim for this job.
- The design section the issue links, as `node scripts/design-section.mjs --issue 3915` prints it: Socket roles and
  contract versions.
- `AGENTS.md`.
- The base commit `2782e3da98`. At the base I read `packages/hub/src/server.ts` (the `cli` hello),
  `packages/hub/src/connection.ts` (`learnPeer`), `packages/hub/src/session-state.ts` (`cliPeer`, `startOf`,
  `readAgentAbove`, `agentAbove`, `notAnAgent`), `packages/hub/src/children.ts` (`startOf`, `peerOf`),
  `packages/hub/src/paths.ts` (`deepHook`), `packages/hub/src/hub-control.ts` (the six cases),
  `packages/hub/src/heavy.ts` (`wait`, `gpu`, and what `deep lease` sends), `packages/hub/src/work.ts` and
  `work-bounds.ts` (`work.approve`), `packages/hub/src/starts.ts` (`yours`, `approve`, `repoOf`),
  `packages/hub/src/workspace-actions.ts` and `stacks.ts` (`env.up`, `env.down`), and the suites
  `tests/acceptance/3914` (its hub and socket client, imported), `3915` and `3915-redraft-b` (the failing `ps` and the
  folder files) and `1832` (the line form of a twin).

## How the hub comes to be unable to prove a peer

At the base a `cli` hello's peer is read by `cliPeer`: deep-hook asks the OS for the socket's peer PID, and the hub
reads that process's start with `ps -o lstart=`. When that read fails, the peer is kept marked unproved (or kept as
none, when the hello named none). `ps` is found on the hub's `PATH`, so `helpers.ts` puts a stub `ps` first there that
fails, and logs each refused read, while a flag file exists. Every read of a start then fails, so the hub can prove
no caller's peer. A test whose calls met no refused read is BLOCKED.

## What runs

- A real hub (`deep hub run` from `packages/cli/dist`) in a temporary home under `/tmp/d3915pb-*`, one per test, with
  the stub `ps` first on its `PATH` and the OS confirmation stub answering `cancelled`.
- A socket client (`tests/acceptance/3914/helpers.ts`'s `Conn`) in the test process, saying `hello: "cli"` with the
  hub's control token, then making the six calls with params `deep` would send.

| Test | Asserts |
| --- | --- |
| `#3915.33253a49 a cli connection naming its own process, whose start the hub can't read, is refused all six calls with role, while the same connection from a peer the hub proves is refused none with role` | with `ps` failing, each of the six replies is an error with code `role`; then, with `ps` restored, none of the six is refused with `role` |
| `#3915.33253a49 a cli connection naming no process, whose peer's start the hub can't read, is refused all six calls with role` | with `ps` failing and no `peer` in the hello, each of the six replies is an error with code `role` |

On the base both tests fail: `lease.wait`, `lease.gpu`, `work.approve`, `start.approve` and `env.up`/`env.down` read
the peer through the lenient `agentAbove`, which takes a failed read as "no agent above", so they are served or
refused with another code (`type`, `unavailable`).

## Twins

`twins.json` names both under `#3915.33253a49`. Each edits `packages/hub/src/session-state.ts`:

- `twins/unproved-peer-served`: `cliPeer` no longer marks a named peer unproved, `readAgentAbove` drops its refusal of
  an unproved peer, and a start it can't read reads as "no agent above". The first test fails on it: the six calls
  from a peer whose start can't be read are served.
- `twins/no-peer-served`: `readAgentAbove` drops its refusal of a call with no peer. The second test fails on it.

## Run

Node 24, macOS or Linux, the workspaces built (`npm ci && npm run build --workspaces`) and deep-hook built under
`target/` (`cargo build --locked -p deep-hook`); without it the test is BLOCKED, since the hub could then prove no
peer at all and the control in the first test would mean nothing. The folder runs alone (`lane.json`).

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3915-peer-redraft-b --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3915-peer-redraft-b
```

Nothing here was run by this job beyond `tsc --noEmit` on this folder and the comment, wait and twins lints. Hubs are
stopped by PID only.
