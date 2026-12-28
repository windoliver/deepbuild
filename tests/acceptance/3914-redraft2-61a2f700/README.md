# #3914.61a2f700, second blind redraft

A blind redraft of #3914's first criterion, `#3914.61a2f700`, written from the issue's body, the design and the base
commit 3fdeb94de5 only:

> Calling `run.start` over the hub socket with `outside: true` or arbitrary `command` from a `cli` or `app` connection
> is refused, and no process spawns outside the sandbox.

## What was read

- The issue's body (`gh issue view 3914 --json body`), not its comments.
- `node scripts/design-section.mjs --issue 3914 --all`: Socket roles and contract versions; Threats, and what stops
  each one (the row "A control token's holder": over the socket, `run.start` never starts a command check, a spec's
  kind or a run outside the sandbox, and a call that asks for one is refused).
- AGENTS.md and GLOSSARY.md.
- The base's files for surfaces only: `packages/hub/src/server.ts` (the hello, `ALLOWED`, `stream.subscribe`),
  `packages/hub/src/hub-control.ts` (`run.start`), `packages/hub/src/runs.ts` (`start`'s params, `run.started`,
  `run.finished`), `packages/hub/src/paths.ts` (`app/hub.token`), and other acceptance folders for how a hub is started
  and reached (tests/acceptance/996, tests/acceptance/3389-redraft-63db82fc) and for the twin form
  (tests/acceptance/5367-redraft-5365).

Nothing under tests/acceptance/3914*, specs/, any branch, PR or later commit was read.

## How it runs

`run-start.test.ts` starts the real hub, `deep hub run --root <root>`, from this checkout's `packages/cli/dist`, with a
temporary HOME under `/tmp/d3914b-*`. A `cli` connection says hello with `<root>/control.token`; an `app` connection
says hello with `<root>/app/hub.token`, the app's own token. Every wait is for an event on the hub's own stream
(`stream.subscribe` on an app connection); timers only bound those waits.

```
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run tests/acceptance/3914-redraft2-61a2f700
```

It needs `npm ci` and `npm run build --workspaces` (and deep-hook built, as the hub uses it). With no CLI built, or a
hub that won't start, or a hello the hub refuses on its own token, the test throws `BLOCKED: …`; nothing missing passes.

Each test, on one connection of its role:

1. calls `run.start` with a check, claim, commit, an absolute `cwd` and `argv` `/bin/sh -c "echo ran > <cwd>/argv-ran"`,
   plus the field under test: `outside: true`; or `command: "echo ran > <outside>/command-ran"`, a folder outside the
   run's `cwd`; or both;
2. calls `run.start` again with the same params without that field: it must start (or the test is `BLOCKED`), the
   test waits for its `run.finished`, and its own mark must be on disk (or `BLOCKED`), so the absence of the probe's marks
   proves something;
3. if the first call was served after all, waits for that run's `run.finished` too, then judges.

## Criterion → test → expected at base

| Criterion | Test (in `run-start.test.ts`) | Asserts | Expected at base |
|---|---|---|---|
| `#3914.61a2f700` | `run.start with outside: true from a cli connection is refused and spawns nothing, …` | the reply is an error and has no result; no `run.started` names the probe's check; neither mark exists | PASS |
| | `run.start with an arbitrary command from a cli connection …` | same | PASS |
| | `run.start with a command and outside: true from a cli connection …` | same | PASS |
| | `run.start with outside: true from an app connection …` | same | PASS |
| | `run.start with an arbitrary command from an app connection …` | same | PASS |
| | `run.start with a command and outside: true from an app connection …` | same | PASS |

Expected PASS at base because the base's `hub-control.ts` already refuses `run.start` naming `command`, `outside`,
`spec` or `stand_ins` with `denied`, for every role. Not run here: this job was told to run no vitest, hub or build on
this machine, so these expectations are read from the code, not observed.

## Planted twins

The base meets the criterion, so `twins.json` maps `#3914.61a2f700` to five planted wrong programs, each a line twin
of `packages/hub/src/hub-control.ts`'s `run.start` refusal (`twins/<name>/lines.json`):

| Twin | What it breaks | Tests that must fail |
|---|---|---|
| `run-start-forwards-every-field` | drops the refusal: `run.start` forwards its params to `runs.start` as the issue found | all six |
| `run-start-keeps-outside` | refuses `command`, `spec` and `stand_ins` but lets `outside` through | cli outside, app outside |
| `run-start-keeps-command` | refuses `outside`, `spec` and `stand_ins` but lets `command` through | cli command, app command |
| `run-start-checks-cli-only` | refuses only on a `cli` connection | the three app tests |
| `run-start-checks-app-only` | refuses only on an `app` connection | the three cli tests |

On each twin the failing tests fail on the reply (it carries a `run` and no error), on `run.started` naming the probe's
check, and where the run gets to execute, on the mark its `argv` or `command` wrote.
