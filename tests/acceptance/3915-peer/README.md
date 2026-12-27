# #3915: refusals when the hub can't prove a cli connection's peer (3915-peer)

Written blind from issue #3915's body, the design section it links and the base commit `50aa032115`, by a job that saw
no implementation and no other draft of #3915's tests. The implementing agent doesn't edit these files; a dispute goes
to this job's blind redraft (AGENTS.md, Proof).

## What was read

- Issue #3915's body, as saved for this job. Only two of its criteria are tested here; the other two are proven elsewhere.
- `node scripts/design-section.mjs --issue 3915`: Socket roles and contract versions.
- `AGENTS.md`.
- At the base, for surfaces only: `packages/hub/src/session-state.ts` (`cliPeer`, `readAgentAbove`, `agentAbove`,
  `notAnAgent`), `paths.ts` (`deepHook`, `builtProgram`), `children.ts` (`peerOf`), `connection.ts` (`learnPeer`),
  `server.ts` (the `cli` hello, the methods' roles), `hub-control.ts` (the six methods and `land.round`), `heavy.ts`
  (`wait`, `gpu`), `starts.ts` (`yours`, `approve`, `drafted`), `work.ts` (`approve`), `work-bounds.ts`,
  `workspace-actions.ts` (`envUp`, `envDown`, `workspaceCall`), `stacks.ts` (`worktreeOf`), `landing.ts` (`repoOf`),
  `land-command.ts`, `start-command.ts`, `client.ts` (`UNDECIDED_CODES`), `wire.ts` (`refusal`, `thisProcess`).
- `tests/acceptance/26/helpers.ts` (imported: `Conn`, `childEnv`, `makeHome`, `tempDir`, `run`, `cleanup`),
  `tests/acceptance/2070/` (README, helpers, tsconfig), `tests/acceptance/1832/README.md` (the line form of a twin),
  `scripts/wait-ratchet.mjs` and `scripts/twins-lint.mjs`.

## How a hub comes to have no deep-hook, and no provable peer

The hub asks the OS for a `cli` connection's peer only through `deep-hook peer` (`cliPeer`, `peerOf`), and finds
deep-hook only beside its own code: the `@deepbuild/deep-hook-<platform>` package, else `target/{release,debug}/deep-hook`
of the checkout its modules sit in (`builtProgram`). There is no setting for it. So `startHubWithNoDeepHook` copies this
checkout to `/tmp/dh26-*/checkout` without `.git`, `.claude`, `tests`, `docs`, `reports`, `target` and every
`node_modules`; links `node_modules` back to this checkout's entries, except that each `@deepbuild/*` workspace package
points at the copy's own `packages/` and no `@deepbuild/deep-hook-*` package is linked; links every build under `target/`
except the `deep-hook` program itself; and starts the copy's `deep hub run` with `HOME` in a temp folder. That hub has
everything this checkout built but deep-hook, so it can prove no cli connection's peer.

## Tests

All in `peer.test.ts`, one hub for the file.

| Criterion | Test | What it asserts |
|---|---|---|
| `#3915.33253a49` | `… on a hello that names no peer` | A `cli` hello with the control token and no `peer`, then `lease.wait`, `lease.gpu`, `work.approve`, `start.approve`, `env.up` and `env.down`, each with params that name a real git checkout: every reply is an error whose code is `role`. |
| `#3915.33253a49` | `… on a hello naming the caller process the OS never confirmed` | The same six calls on a `cli` hello whose `peer` is this test process's own PID and `ps -o lstart=` start, as `deep` names itself: every one refused with `role`. |
| `#3915.e51ffef7` | `deep land from your own terminal is refused as undecided …` | The copy's `deep land --repo <checkout>`, run by the test process (under no agent): exit 3, stderr contains `cargo build --locked -p deep-hook`, and not `Run it again from your own terminal`. |
| `#3915.e51ffef7` | `land.round as deep land sends it is refused with role …` | `land.round` on a `cli` hello naming the caller as `deep` does: error code `role`, its remediation names `cargo build --locked -p deep-hook` and not the old advice. |

## Twins

| Criterion | Twin | File | Wrong program |
|---|---|---|---|
| `#3915.33253a49` | `peer-taken-unproved` | `packages/hub/src/session-state.ts` | `readAgentAbove` drops its two `mustProve` lines, so a missing or unconfirmed peer counts as no agent above: the six calls are served. |
| `#3915.e51ffef7` | `land-round-unchecked` | `packages/hub/src/hub-control.ts` | `land.round` skips `notAnAgent`: `deep land` reaches the landing, which refuses the checkout (no origin) with `type`, exit 1, naming no cargo build. |

## Run

```sh
npm ci && npm run build --workspaces
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3915-peer --no-file-parallelism --testTimeout=600000
```

macOS or Linux, Node 24.22 or newer, `git` and `ps` on the `PATH`. No network, no model, no deep-hook needed. The copy
takes a few hundred MB under `/tmp` and is removed after the file, with the hub stopped by its PID.

## Not run

Nothing here was run: no vitest, no build, no `tsc` (this worktree has no `node_modules`). Not determined at the base:
whether `deep hub run` starts from a checkout with no deep-hook (the file throws `BLOCKED` if it doesn't), and whether
a fix routes the six calls through `readAgentAbove`'s `mustProve` lines, which the first twin needs to stay wrong.
