# Blind redraft b of #5230's `#5230.e50c22f7`

`#5230.e50c22f7`: "The Proof case passes on main: the phone's "I did it" starts the task's check again, and the task
closes on its result". Written by the blind acceptance-test job (AGENTS.md, Proof; design, Dogfooding) at base
`d34176c8ec`, from the issue, the design and that commit only. It never saw an implementation, a diff or another draft.
It edits no test outside this folder.

## What it read

- Issue #5230: the Proof case `tests/acceptance/65/redraft-1579/proof.test.ts` times out waiting for `task-done` to
  run again after the phone's "I did it", with no refusal from the hub.
- AGENTS.md; docs/technical-design.md: the Channel block ("I did it" can come from any verified channel, "since a check
  or an undo backs them"; the paired phone signs), the Ask primitive, the done loop's "Unblock asks that close
  themselves" ("An unblock ask closes when its check passes ... all of them resume when it passes"), Dogfooding and
  Repo guards.
- `tests/acceptance/65/helpers.ts`, `65/fixtures/providers.ts`, `65/redraft-1579/{helpers.ts,fixtures/phone.ts,
  proof.test.ts,README.md}`, for the world, the stand-in phone and the Proof case's steps and expected values.
- The base's `scripts/wait-ratchet.mjs`, for what counts as a fixed wait. No hub source.

## The world

#65's world, imported as it is (`../65/README.md`, The worlds): a real hub under a `/tmp/dh16-*` home, the channel
plug-ins installed with `deep install`, their providers as stand-ins on 127.0.0.1, your chat account linked, a phone
paired and signing in the design's format (`../65/redraft-1579`), and a repo whose spec names one check, `task-done`,
which passes once `done.txt` is at its root. An agent paseo runs raises the task through its bound `deep mcp`
(`deep_ask`, kind `unblock`, check `task-done`), as the Proof case does. No network beyond 127.0.0.1, no model, no
real phone. Every process is stopped by PID.

## How to run

Node 24 first on `PATH`, the Rust toolchain:

```sh
npm ci && npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook
NO_COLOR=1 scripts/lease node node_modules/vitest/vitest.mjs run tests/acceptance/5230-redraft-b --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5230-redraft-b/tsconfig.json
```

Two tests, one hub world each; each is bounded at 8 minutes, the folder well under 20.

## Test → criterion

| Test (`proof.test.ts`) | Criterion | What a wrong program does |
|---|---|---|
| "the step done, the phone's "I did it" re-runs task-done, it passes, and the task closes on chat, in email and in Needs you, the agent getting "done"" | `#5230.e50c22f7` | The base: no `run.started` for `task-done` after the answer (the issue's timeout), so it fails at the re-run wait, printing the hub's refusals. |
| ""I did it" before the step is done re-runs task-done, it fails, and the task stays open; done and said again, it passes and closes" | `#5230.e50c22f7` | A hub that closes the task on the answer, not the check's result, fails where the task must still be open after the failed run; a hub that never re-runs fails at the first re-run wait. |

## Readings

1. "Starts the task's check again" is a `run.started` event for `task-done` after the answer's position in the record,
   as the Proof case reads it, followed by its `run.finished`.
2. "Closes on its result": a passing run closes the task on every channel that showed it and in Needs you, and the
   agent's `deep_ask` gets `done`; a failing run leaves it open in Needs you, with the phone still offering "I did it"
   and the agent still blocked (the design's "closes when its check passes", "resume when it passes"). A failing
   run's outcome is read as anything but `passed`.
3. The Proof case's last part, chat's refused approve of a push, belongs to #65's authority criteria, not to this one,
   and is left out.
4. The 10 s bound on closing is #65's AC1, not this criterion's; here each wait is a minute, a deadline only.

## Verified, and not

- Not run, and not type-checked: this job has no run slot and the checkout has no `node_modules`.
- Not run against the base or any implementation, so the base failure above is the issue's, not observed here.
