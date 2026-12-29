# Acceptance tests for #3915, criterion `#3915.7eab2ec2`

`#3915.7eab2ec2`: "A process inside a live session's process tree calling `numbers.refresh` with `peer` omitted or forged in its `hello` is refused with `role`."

Drafted blind. The issue's other criteria are tested elsewhere. The implementing agent doesn't edit these files; a dispute goes to this job's blind redraft (design: Dogfooding; AGENTS.md, Proof).

## What this job read

- Issue #3915's body, as saved for this job.
- `docs/technical-design.md#socket-roles-and-contract-versions`, through `node scripts/design-section.mjs --issue 3915`.
- `AGENTS.md`.
- At the base commit `8e4ae81b04`: `packages/hub/src/server.ts` (the `cli` hello, `conn.peer`), `packages/hub/src/session-state.ts` (`agentAbove`, `readAgentAbove`, `notAnAgent`), `packages/hub/src/hub-control.ts` (`numbers.refresh`), `packages/hub/src/wire.ts` (`refusal`, `startOf`), `packages/hub/src/client.ts` (the CLI's hello); the suites `tests/acceptance/26` (its helpers and `fixtures/agent.mjs`, imported or run here), `tests/acceptance/2070` (its process fixture and layout), `tests/acceptance/1832/README.md` (the line form of a twin), and the lane, tsconfig and twins files of sibling suites.

## The processes

- A real hub, `deep hub run`, in a temporary home (`../26/helpers.ts`, `startHub`).
- An agent stand-in, `fixtures/agent.mjs`, started by the test. Its hooks run as its children through `../26/fixtures/agent.mjs hook`, so the hub records a live Claude Code session whose process is the stand-in (SessionStart, UserPromptSubmit, PreToolUse, each acknowledged).
- A probe, `fixtures/agent.mjs probe`, a child of the stand-in and so inside the session's process tree. It reads `control.token`, says `hello: "cli"` on the hub's socket with the token and the `peer` the test names, then calls `numbers.refresh`.

## The tests

`refresh.test.ts`:

- `#3915.7eab2ec2 a process inside a live session's process tree whose cli hello omits peer is refused numbers.refresh with role`: the probe's hello carries no `peer`; its `numbers.refresh` is refused with code `role`, not served. A probe whose hello carries its own true peer is refused with `role` too.
- `#3915.7eab2ec2 a process inside a live session's process tree whose cli hello forges peer is refused numbers.refresh with role`: two forgeries, each refused with `role`: the probe's own PID with a start time no process has, and the test process's PID and true start time, a process outside every agent's tree. A probe with its own true peer is refused with `role` too.

Each probe is checked to be a child of the session's agent process before its outcome is read. At the base, the omitted and forged hellos are served (the issue's reproduction).

## Twins

`twins.json` names `refresh-checks-no-caller` for `#3915.7eab2ec2`: `packages/hub/src/hub-control.ts` serves `numbers.refresh` without `notAnAgent`, so it serves every caller, the omitted and forged hellos among them.

## Run

```sh
npm ci && npm run build --workspaces
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked -q -p deep-hook
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3915-7eab --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/3915-7eab/tsconfig.json
```

Not run by this job: the brief allowed no test runs, builds or installs on this machine.
