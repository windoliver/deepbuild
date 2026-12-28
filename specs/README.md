# SocketRoles: the hub socket's roles and run.start (#3914)

`SocketRoles.tla` models the hub socket's roles and `run.start` as `packages/hub/src/server.ts` and `hub-control.ts`
serve them. `tests/acceptance/3914/model.test.ts` runs TLC on it.

## What it models

Two holders of credentials reach the socket:

- **The app** holds `app/hub.token` and the control token.
- **A process in an agent's tree** holds the control token only. No run reads `app/hub.token` (the sandbox's unread
  rule, `paths.ts`), and deep-hook's fail-closed rule `no-control-token-read` denies an agent's read of
  `~/.deepbuild/app/*` by any tool (`Holds`).

Each holder opens connections and says hello as `cli`, `app` or `hook` with a token it holds (`Hello`). A served
connection calls `run.start` with any subset of the fields the gate's own runs use: `command`, `outside`, `spec` and
`stand_ins` (`RunStart`). The roles that may call it are server.ts's method table's (`CallsRunStart`). The gate starts
runs outside the sandbox only for a check you approved on the trusted path (`Approve`, `GateRun`).

A spawn is unhooked when it runs outside the sandbox, untraced by deep-hook. That is an outside run (checks-command's
`own_sandbox`, set only for `outside`), so `Unhooking` is `{"outside"}`. A command check without `outside` runs in the
sandbox. So `NoUnhookedExec` cannot see a `run.start` that forwards only `command`; criterion 1's command cases rest on
the hub tests in `tests/acceptance/3914-redraft-61a2f700/` and `3914-redraft2-61a2f700/`.

## Constants and plants

- `RefuseInternal` is hub-control.ts's `run.start` refusing `command`, `outside`, `spec` and `stand_ins` with `denied`.
- `AppOwnToken` is server.ts's hello taking only `app/hub.token` for `app`.
- `MaxConns` bounds the connections opened in a behavior.

`SocketRoles.designed.cfg` sets both flags, as main has since #4148. Each other cfg plants one wrong program, and TLC
must find its invariant violated:

| cfg | Wrong program | Violated |
| --- | --- | --- |
| `SocketRoles.run-start-outside.cfg` | `run.start` before #4148, forwarding its params (`RefuseInternal = FALSE`) | `NoUnhookedExec` |
| `SocketRoles.app-control-token.cfg` | the hello before #4148, taking the control token for `app` (`AppOwnToken = FALSE`) | `AppRoleSeparated` |

## Invariants

- `NoUnhookedExec`: every spawn outside the sandbox is the gate's run of a check you approved.
- `AppRoleSeparated`: a connection is served as `app` only on `app/hub.token`, so a holder of the control token alone
  is never the app.

## Not modelled

- **The `test.run` seam.** A hub serves it only when started with `DEEP_HUB_TEST_RUN=1`, as acceptance helpers do; an
  installed hub never does.
- **A `run.start` naming a host.** It runs as you there only on a host you granted `change_as_you` on the trusted
  path (`hosts.ts`).
- **A run's grant and env.** They widen what a sandboxed run may read and write, but never take it out of the
  sandbox. The sandbox's unread rule keeps `app/hub.token` from the run whatever the grant.
- **A network person's hello**, which serves no app.
- **Hook connections' own credential check**, since a hook connection calls no method.

TLC writes `SocketRoles_TTrace_<time>.tla` and `.bin` beside the spec on a violation; `.gitignore` ignores them.
