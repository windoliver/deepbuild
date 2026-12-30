# Acceptance tests for #3915.a386e3e8: deep land once the hub's deep-hook is gone

Written blind for one criterion of issue #3915: "When the hub's deep-hook goes missing while the hub runs (removed after
it started, as cargo clean does), `deep land` from your own terminal is refused with `role`, and the refusal names
`cargo build --locked -p deep-hook`, not "Run it again from your own terminal"." The issue's other criteria are tested
elsewhere. The implementing agent doesn't edit these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

## What was read

- Issue #3915's body as it stood for this job, its four acceptance criteria included.
- `node scripts/design-section.mjs --issue 3915`: Socket roles and contract versions.
- AGENTS.md.
- The base commit `2782e3da98`, for surfaces only: `packages/hub/src/session-state.ts` (`cliPeer`, `readAgentAbove`,
  `notAnAgent`), `packages/hub/src/children.ts` (`peerOf`), `packages/hub/src/paths.ts` (`deepHook`, `builtProgram`),
  `packages/hub/src/server.ts` (the `cli` hello), `packages/hub/src/hub-control.ts` (`land.round`),
  `packages/hub/src/land-command.ts` (`deep land`), `packages/hub/src/client.ts` (`UNDECIDED_CODES`),
  `scripts/wait-ratchet.mjs`, `tests/acceptance/1832/README.md` (the line form of a twin),
  `tests/acceptance/3914/` (its hub start and socket client, copied here) and `tests/acceptance/880/helpers.ts`
  (its copy of the hub, adapted here).

## How the state is made

The hub finds deep-hook by its path in the checkout it runs from (`paths.ts`, `builtProgram`: `target/release` or
`target/debug`, the newer one). So each test runs the hub from a copy of this checkout in `/tmp/d3915a-*/c`: every
top-level entry a link, `packages/hub/dist` and `packages/cli/dist` copied, `node_modules/@deepbuild` pointing into the
copy, and the copy's own `target/` a folder of links with the newest built deep-hook copied into `target/debug/`. The
hub starts with it there; the test then removes the copy's whole `target/` folder, as `cargo clean` does, while the hub
runs. This checkout's own `target/` and build are never touched. `HOME` is `/tmp/d3915a-*/h` for the hub and every
`deep` command, so the real `~/.deepbuild` is never read. Processes are stopped by PID only.

## Tests

Both are in `missing-hook.test.ts`, each titled with `#3915.a386e3e8`.

| Test | What it asserts | Twin it fails on |
|---|---|---|
| `land.round from your own process ... is refused with role naming cargo build --locked -p deep-hook` | A control first: with deep-hook there, `land.round` on a `cli` connection holding the control token and naming this process as its peer, as `deep land` does, is not refused with `role`. Then, deep-hook removed: the reply has no result, its `error.code` is `role`, and the error names `cargo build --locked -p deep-hook` and not "Run it again from your own terminal". | `land-unchecked` |
| `deep land from your own terminal ... exits refused and prints cargo build --locked -p deep-hook` | deep-hook removed: the copy's `deep land --repo <checkout>` exits 3 (`role` is in `UNDECIDED_CODES`), prints nothing to stdout, and its stderr names `cargo build --locked -p deep-hook` and not "Run it again from your own terminal". | `land-unchecked`, `cli-generic-remediation` |

On the base both fail at the `cargo build --locked -p deep-hook` assertion: `cliPeer` reads deep-hook as gone, the peer
as unproved, and `notAnAgent` refuses with "Run it again from your own terminal" (expected, not run).

## Twins

- `land-unchecked` (`packages/hub/src/hub-control.ts`): `land.round` without its `notAnAgent` check, so it is served
  with deep-hook gone.
- `cli-generic-remediation` (`packages/hub/src/land-command.ts`): `deep land` prints a fixed "Run it again from your own
  terminal" line in place of the hub's remediation.

## Run

```sh
npm ci && npm run build --workspaces
cargo build --locked -p deep-hook
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run tests/acceptance/3915-a386 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/3915-a386/tsconfig.json
```

macOS or Linux, with `git` and `ps` on the `PATH`. It throws `BLOCKED:` when the CLI, the hub or deep-hook isn't built,
never passes. Nothing here was run: this job may not run tests, builds or the hub.
