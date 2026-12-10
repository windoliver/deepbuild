# Acceptance tests for #4404: a departing hub never unlinks a replacement's socket, and a handover leaves no ENOENT gap

Written first, blind, by a job that saw only issue #4404 (open, as of December 2, 2026), the design sections it links
and base commit `b9f09a6bf` (`origin/main`), in a fresh clone. No implementation existed. The implementing agent
doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## Run them

```sh
npm ci
npm run build --workspaces
node node_modules/vitest/vitest.mjs run tests/acceptance/4404
cargo build --locked -p deep-hook
node --test tests/acceptance/4404/existing-hub-suites.test.mjs
node node_modules/typescript/bin/tsc -p tests/acceptance/4404/tsconfig.json
```

From the checkout's root with Node 24. The three vitest files need the build only so `vitest.config.ts` and
`@deepbuild/supervisor` resolve; they need no cargo build, hub, network or model, and take a few seconds.
`existing-hub-suites.test.mjs` starts real hubs: they run from `packages/hub/dist`, so the build must be of the
program under test, and no hub starts without `target/debug/deep-hook`. It took 107 s at a load of 116. `lane.json`
runs the folder alone and lists that file as slow. Every test makes its own directory under `/tmp` (`h4404-…`, short
enough for a Unix socket path) and removes it. None touches `~/.deepbuild` or a running hub. Unix sockets only, as the
issue's Runs on line says.

## The surface

`listenOnlyToYou(server, path)` from `packages/hub/src/local-socket.ts`, with real `net.Server`s on real Unix
sockets. Each server answers a connection with its own name and ends it. `probe.mjs` is the probe loop: a worker
thread that keeps 8 connections to `path` in flight and counts attempts, connections, `ENOENT` and other errors in
shared memory.

## Criteria to tests

| Tag | File | Test | On the base |
|---|---|---|---|
| `#4404.99973735` | `replacement-survives.test.ts` | after s2 replaces s1 at path, s1.close() leaves path on disk with s2's inode | fails: `path` is gone |
| `#4404.99973735` | `replacement-survives.test.ts` | … a new client connecting to path reaches s2 | fails: `ENOENT` |
| `#4404.2de2973e` | `handover-gap.test.ts` | across 500 rapid handovers of path, a concurrent probe loop connecting to path never observes ENOENT | fails: thousands of `ENOENT` |
| `#4404.e5e28dce` | `mode-and-scratch.test.ts` | path is mode 0o600 from the moment the server is listening, on a first start and on a replacement, and no .h* scratch entry is left | fails: mode `755` seen |
| `#4404.e5e28dce` | `mode-and-scratch.test.ts` | a start that fails, at bind in a directory that does not exist or at publishing over a directory, rejects and leaves no .h* scratch entry | passes |
| `#4404.3b191c86` | `existing-hub-suites.test.mjs` | the existing hub startup tests (#16's socket tests) and lock and lost-lock recovery tests (#909's lock tests) pass as the checkout has them | passes |

`BASE-FAILURE.txt` is the run on the base.

## The existing suites (`#4404.3b191c86`)

`existing-hub-suites.test.mjs` runs two files of the checkout as they are, with vitest, one file at a time:

- `tests/acceptance/16/socket.test.ts`, hub startup: an installed and a dev hub, started with `deep hub run` under
  umask 000, publish `hub.sock` with mode 0600 at every moment it is seen, serve 20 hooks, stop, and start again on
  the same path; a started hub holds no network port.
- `tests/acceptance/909/lock.test.ts`, the lock and its loss: with the lock file removed under a running hub every
  gate turns watch-only, `BLOCKED`, lock lost, within 60 s; a second start beside that hub leaves the first hub's
  socket in place, with its inode, and a new connection still reaches the first hub.

No test at the base names #1160, which is a checkpoint issue; #909's lock tests are the base's lost-lock tests.
`tests/acceptance/16/lock.test.ts` (two starts at once, kill -9, a second start on the lock) is left out: its EMFILE
burst test failed twice on the base's own build on this Mac (`hook 0 neither answered nor refused within 10 s`), so
that failure is main's. Every real hub start needs the deep-hook binary; no Node-only equivalent exists.

## Twins

Each is a `lines.json` against `packages/hub/src/local-socket.ts` as the change holds it, and compiles.

- `twins/rmsync-then-listen` (`#4404.2de2973e`): removes the canonical path, then listens on it, the planted
  `rmSync`-then-`listen` the issue names. The handover test must fail on it.
- `twins/scratch-left-after-failed-start` (`#4404.e5e28dce`): after a failed start it removes `.h` and not the
  scratch entry. The failed-start test must fail on it.
- `twins/scratch-never-published` (`#4404.3b191c86`): binds the scratch name and never renames it to the canonical
  path, so no hub finds its socket. The existing-suites test must fail on it.

## Readings where the issue leaves a choice

- **A handover** is: a new server publishes at `path` with `listenOnlyToYou`, then the server before it closes. The
  loop waits after each handover until the probe loop has made one more attempt, so at least 500 probes fall among
  the handovers at any load. Only `ENOENT` counts; a refused connection does not.
- **The narrow gap alone.** With no close between handovers, the base's `rmSync` then `listen` gave 928 to 2,935
  `ENOENT` in 500 handovers on this Mac in three runs, read with the same probe loop on a copy of those two calls
  outside the checkout. So the test doesn't depend on the departing server's unlink to fail.
- **"Mode 0o600 before becoming reachable"** is read at the server's `listening` event, the first moment it accepts:
  if `path` exists then, it is `0o600`; and it is `0o600` once `listenOnlyToYou` returns. A program that renames first
  and limits the mode after is not caught by this reading.
- **"Failed bind"** is tried twice: a bind in a directory that does not exist, and a start where `path` is a
  directory, which no socket can replace. The call must reject both times.

## Not asserted

- Windows named pipes, `takeLock`, and anything through a running hub.
- That the tests pass on a fixed program: this job wrote no fix.
