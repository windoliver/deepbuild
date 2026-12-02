# Blind redraft of #1788's criterion `#1788.175b982b`: a hub stop whose environment stop never settles

A blind acceptance test for one criterion of #1788, the ninth: "The same stop with `d`'s environment stop planted
never to settle returns within the environment call's deadline plus 1 s on the controlled clock, with the same tally,
events and `stopped` state, and reports `d` as overrun. A planted host that waits on the stop with no deadline never
returns and fails, naming `d`". "The same stop" is the eighth criterion's: `d`, `a`, `b` and `c` loaded in that order,
then a hub stop.

## What was read

- Issue #1788's body: Scope, the ten criteria and Proof.
- At the base `695faa60a`: `AGENTS.md`, `CONTRIBUTING.md`, the design sections the issue links, and for surfaces
  `packages/extension-host/src/{index,host,host-shared,lifecycle,tally,plants,kit,package-process}.ts`,
  `packages/extension-host/runtime/deep.mjs`, `packages/hub/src/{core,server,plant,paths,stacks,environment-select,
  trusted-actions,hub-control,log-reads,service,hub-command}.ts`, `packages/leases/src/index.ts`, and the
  `extension.manifest@1`, `lease.kind@1`, `process.tracked@1` and `process.ended@2` schemas.
- For conventions only: the suites `2315` (its dev hub, socket client, test repo and env-local-backed environment
  package), `331`, `350`, `365` and `1113-redraft-3296` (a `lines.json` twin). Nothing under `tests/acceptance/1788*`.

## How to run

On macOS (the supervisor's Seatbelt sandbox), with Node 24.22 first on `PATH`, from the repo root:

```sh
npm ci && npm run build --workspaces       # the hub runs packages/cli/dist; tests/d loads record, asks, supervisor and env-local from dist
cargo build -p deep-hook                   # a dev hub won't start without target/debug/deep-hook
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1788-redraft-175b982b --reporter=verbose
```

The one test takes about a minute: a dev hub start, four installs, a stack up, and a stop bounded at 60 s.

## The world

- **A dev hub** (`deep hub run --root`) on a folder under `/tmp/dh1788r-*`, with the hub's test clock
  (`DEEP_HUB_TEST_CLOCK`, `DEEP_HUB_TEST_CLOCK_STEPS=1`), the OS confirmation stood in for (`DEEP_HUB_TEST_CONFIRM`) and
  `tests/d` as DeepBuild's release (`DEEP_HUB_TEST_RELEASE`), so `d` is hub-bound. `HOME` and `XDG_CACHE_HOME` are inside
  a temp folder; `DEEP_*`, `CLAUDE*`, `CODEX*` and `AI_AGENT` are dropped. Nothing reaches the network.
- **`tests/d`** (`fixtures/d`): registers the environment `local` (environment@1, its fill env-local's own on a
  supervisor of its own, as #2315's suite does, so it passes the kit at install), declares the lease kind `dhold` and
  takes one lease on it at load: 1 row and 1 lease. Its `down` reads a plant file: once the test writes
  `never-settles` there, `down` writes a line to its log (with the wall-clock time) and returns a promise that never
  settles. The install kit's own calls run before the plant is written.
- **`tests/a`, `tests/b`, `tests/c`** (`fixtures/sandboxed`): sandboxed packages, each one `on` handler
  (`tool.before`), one schedule every minute and one action, so each runs one process under its run token.
- All four install and load through the hub's own `extension.install` on its socket, `d` first, then `a`, `b`, `c`.
  `deep env up --root <hub> --json` in a test repo's worktree then brings `d`'s environment up, with
  `environment.ready.within: 8`, so the environment call's deadline is 8,000 ms.
- **The stop:** `hub.stop` on the socket. The test reads when `d`'s `down` was asked and when the hub's process
  exited, and judges the difference against 8,000 + 1,000 ms. The hub's test clock is not stepped during the stop (its
  socket closes as the stop begins), so it runs at the wall clock's rate and the two readings are on it.

## The test and what it asserts

`stop.test.ts` › `#1788.175b982b with tests/d, a, b and c loaded …`:

1. Before the stop: one `up` through `d` for the worktree; 3 processes running (process.tracked with no
   process.ended, read with `events.read` on the socket); 1 lease held by `ext:tests/d`.
2. After the stop: `d`'s `down` was asked; the hub exited within 9,000 ms of it; `hub.state` reads `stopped`; the hub's
   stderr reports `tests/d didn't stop` exactly once, naming `local` and `overran`; on the record
   (`ledger.db`, read-only), each of the 3 processes has its process.ended, none runs, and `ext:tests/d` holds 0 leases.

Readings taken at the record and the state file, since the hub's process has exited by then: the tally's rows lived in
that process and the base gives no socket read of the tally, so "0 rows" is read as nothing left that outlives it
(leases and processes). "The record closed" is read through `stopped`, which the hub writes only after its record's
close.

Deviation from the issue's fixture: `a`, `b` and `c` leave out the polled source, the panel and the chord. A panel
needs the panel@1 kit's replica at install and a polled source a secret and a host grant; nothing this criterion
reads after the stop depends on them, and each package still runs its one process.

## The twin

`twins/stop-without-deadline` (`lines.json`) edits `packages/extension-host/src/host.ts` so an environment's stop is
always awaited with no deadline, the criterion's "host that waits on the stop with no deadline". The hub's stop then
hangs in `d`'s unload until the server's 20 s limit exits the process without writing `stopped`. The test fails at the
`took` expect, whose message names `tests/d`: over 9,000 ms (about 20 s, or never within the 60 s bound).
