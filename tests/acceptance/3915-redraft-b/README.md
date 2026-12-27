# Acceptance tests for #3915, criterion `#3915.d5894817` (blind redraft B)

Written blind for one criterion of issue #3915: "A process inside a live session's process tree calling `land.round`,
`land.judge`, `work.once`, `workspace.revert`, `record.backup`, or `acceptance.start` is refused with `role`, and no
merge lands." The first criterion (`numbers.refresh`) is proven elsewhere and is not tested here. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## Inputs

- Issue #3915's body, saved verbatim for this job.
- The design section the issue links, as `node scripts/design-section.mjs --issue 3915` prints it: Socket roles and
  contract versions.
- `AGENTS.md`.
- The base commit `3fdeb94de5a5ecce4e2c983143831645b7d37789`. At the base I read `packages/hub/src/hub-control.ts`
  (the six methods' cases), `packages/hub/src/session-state.ts` (`agentAbove`, `notAnAgent`),
  `packages/hub/src/server.ts` (the `cli` hello), `packages/hub/src/wire.ts` (a refusal's shape),
  `packages/hub/src/acceptance.ts` (`acceptance.start`'s params), `packages/hub/src/backup.ts` and
  `packages/hub/src/workspace-command.ts` (what `deep backup` and `deep workspace revert` send), and the suites
  `tests/acceptance/1331` (its `World`: the fixture forge, the real hub, `deep land judge`, `deep land`), `26` and
  `2070` (the agent stand-in whose hook processes establish a session), `19/authority` and `1832` (the line form of a
  twin).

## What runs

- `tests/acceptance/1331/helpers.ts`'s `World`, imported by path: a temporary home under `/tmp/dh1331-*`, the fixture
  forge on 127.0.0.1, a repo of small Vitest checks, and the real hub (`deep hub run`) with that forge as its GitHub.
- `fixtures/session.mjs`, a session's process: its hooks (SessionStart, UserPromptSubmit, PreToolUse) are its own
  children sending deep-hook's line with their PID and its PID, so the hub records a live session whose process is
  this one. Each call under test comes from another child of it, which says `hello: "cli"` with the hub's control token
  (read from `<home>/.deepbuild/control.token`) and no `peer`, then sends the method.
- From your own terminal (the test process, in no session's tree): one change with a PASS from `deep land judge`
  before the session calls, and `deep land` after them, as the control that the change lands.

| Test | Asserts |
| --- | --- |
| `#3915.d5894817 refuses land.round, land.judge, work.once, workspace.revert, record.backup and acceptance.start with role …` | each of the six replies is an error with code `role` |
| `#3915.d5894817 lands no merge from the session's land.round and work.once, while the same landing from your own terminal reaches main` | main's first-parent line and the forge's merges are empty after the session's calls; `deep land` from your own terminal then lands the change (one landing) |

## Twin

`twins/land-round-serves-agents/lines.json` (criterion `#3915.d5894817` in `twins.json`): in
`packages/hub/src/hub-control.ts`, `land.round` drops its `notAnAgent` check, so a session's child lands the change.
Both tests fail on it: `land.round` reads served, and main holds a landing from the session's call.

## Run

Node 24, macOS or Linux, `git` and `ps` on `PATH`, the workspaces built (`npm ci && npm run build --workspaces`) and
whatever `tests/acceptance/1331` needs to start its hub:

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3915-redraft-b --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3915-redraft-b/tsconfig.json
```

Nothing here was run by this job: it ran only `node --check` on `fixtures/session.mjs`. Processes are stopped by PID
only. With `--root` here Vitest writes `node_modules/.vite` in this folder; delete it.
