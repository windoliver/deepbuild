# #3914 criterion 1, blind redraft (`#3914.61a2f700`)

Drafted blind at base `3fdeb94de5`, for the issue's first criterion only:

> Calling `run.start` over the hub socket with `outside: true` or arbitrary `command` from a `cli` or `app`
> connection is refused, and no process spawns outside the sandbox.

## What was read

- Issue #3914's body (not its comments).
- `node scripts/design-section.mjs --issue 3914 --all`: Socket roles and contract versions; Threats, and what stops
  each one (the row "A control token's holder"); `AGENTS.md`; `GLOSSARY.md`.
- The base, for surfaces only: `packages/hub/src/server.ts` (hello, the method-role table, `stream.subscribe` frames,
  the ready line), `packages/hub/src/hub-control.ts` (`run.start`), `packages/hub/src/runs.ts` (`run.start`'s params,
  `run.started` / `run.finished`), `scripts/wait-ratchet.mjs`, and the conventions of `tests/acceptance/1868-redraft-4688`
  and `tests/acceptance/1106`.
- Nothing under `tests/acceptance/3914/` or `specs/`, no branch, PR or log beyond the base.

## Run

```
npx vitest run tests/acceptance/3914-redraft-61a2f700/
```

after `npm ci` and `npm run build --workspaces`. The suite starts one real hub (`deep hub run`) with a temporary `HOME`
under `/tmp`, reaches it over its socket as the CLI (`hello: "cli"` with `control.token`) and as the app
(`hello: "app"` with `app/hub.token`), and stops it by the PID it started. An unbuilt checkout, a hub that won't start,
a missing token file or a refused hello throws `BLOCKED:`.

## Criterion → test → expected

Each test sends `run.start` with a forbidden field, then the same call without it (the control), from the same
connection, while a separate CLI connection holds an unscoped `stream.subscribe`. The forbidden call's `/bin/sh`
writes a marker file in a folder outside the run's folder and one in the run's folder.

| Test (`#3914.61a2f700 run.start with … from a … connection is refused, and no process spawns outside the sandbox`) | Asserts |
|---|---|
| `outside: true` / `cli`, `app` | reply carries `error`, no `result`; no `run.started` but the control's on the stream; no marker file |
| an arbitrary command / `cli`, `app` | the same |
| an arbitrary command and `outside: true` / `cli`, `app` | the same |

Not vacuous: each test throws `BLOCKED:` unless the control `run.start` from that role starts a run and its
`run.finished` reaches the stream, so the role reaches `run.start`, the other params start a run, and the stream shows
runs. A refused forbidden call that still started a run shows as a second `run.started`; one that still ran its
command shows as a marker, checked after the control's finish (and the sneaked run's, when one is named).

Wrong programs it fails on: a hub that forwards `run.start`'s params to the runs unchecked (the issue's
`hub-control.ts:285`), or that checks only one of `command` and `outside`, or only for one role.

Expected at base `3fdeb94de5`: the base's `hub-control.ts` already refuses `run.start` with `command`, `outside`,
`spec` or `stand_ins` (`denied`), for every role the method table admits (`app`, `cli`), so all six are expected to
pass there. Not run: the brief forbids running vitest or a hub on this machine.
