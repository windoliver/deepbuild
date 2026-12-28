# Blind redraft a of #5230's first criterion: the phone's "I did it" re-runs the task's check

Criterion `#5230.e50c22f7`: "The Proof case passes on main: the phone's "I did it" starts the task's check again, and
the task closes on its result". Written by a blind acceptance-test job (AGENTS.md, Proof; design, Dogfooding) that saw
only issue #5230, the design and base commit `d34176c8ec`. It never saw the work, a diff or another draft for #5230.
The implementing agent doesn't edit these files; a dispute goes to a fresh redraft.

## What was read

- Issue #5230: the Proof case `tests/acceptance/65/redraft-1579/proof.test.ts` fails at `f982cff48a` with "timed out
  after 60000 ms waiting for task-done run again after the phone's "I did it"; the hub's refusals: none".
- AGENTS.md; docs/technical-design.md: Channel (an "I did it" can come from any verified channel, since a check backs
  it), Steps only you can take ("I did it" re-runs that check; a check that still fails sends the ask back with what's
  still missing), Tasks close themselves (a task closes when its check passes), Repo guards (the wait ratchet),
  Dogfooding.
- The Proof case and its suite: `tests/acceptance/65/helpers.ts`, `65/fixtures/providers.ts`,
  `65/redraft-1579/helpers.ts`, `65/redraft-1579/fixtures/phone.ts`, `65/redraft-1579/answers.test.ts`, their READMEs.
- `scripts/wait-ratchet.mjs` and `scripts/comment-ratchet.mjs`, for the lint rules.
- `packages/hub/src/human-answers.ts`, for the wire names only (`run.started` with `data.check`, `run.finished` with
  `data.outcome`, the "I did it" option `done`, a failed re-run raising the task again as an `ask.created` of kind
  `unblock`).

## The world

The Proof case's world, imported unchanged from #65's helpers: a real hub (`deep hub run`) in a temp home under
`/tmp/dh16-*`; the paseo, chat and email channel plug-ins installed with `deep install`, their providers as stand-ins on
127.0.0.1; your chat account linked and a test phone paired on the trusted path; the phone signing in #1579's format;
a repo whose spec names one check, `task-done`, which passes once `done.txt` exists at the repo's root. An agent paseo
runs starts a turn and, through its bound `deep mcp`, raises `deep_ask` kind `unblock` naming `task-done`. No network
beyond 127.0.0.1, no model, no real phone. Every process is stopped by PID.

## Tests

| Test | Criterion | What a user sees |
| --- | --- | --- |
| `did-it.test.ts`: "the step done, the phone's "I did it" runs task-done again, it passes, and the task closes on chat, in email and in Needs you" | `#5230.e50c22f7` | `done.txt` written, "I did it" on the phone; within a minute a `run.started` of `task-done` after the answer, its `run.finished` `passed`; the task's card closed on chat and email and its Needs you row `closed`; the agent's `deep_ask` returns `done`; no task raised again |
| `did-it.test.ts`: "the step not done, the phone's "I did it" runs task-done again, it fails, and the task comes back to you open on the phone and in Needs you" | `#5230.e50c22f7` | No `done.txt`, "I did it" on the phone; `task-done` runs again and doesn't pass; the task is raised again (`ask.created`, kind `unblock`, after the run finished), open in Needs you and answerable on the phone. This is the "closes on its result" half: a hub that closes the task on your word, or runs the check and ignores its outcome, fails here |

The first test is the Proof case's "I did it" half with the issue's expected values. The Proof case's last part, chat's
refused approve of a push, belongs to #65's other criteria and isn't repeated here.

## How to run

Node 24 first on `PATH`, macOS, the Rust toolchain:

```sh
npm ci && npm run build --workspaces
scripts/lease cargo build --locked -q -p deep-hook
NO_COLOR=1 scripts/lease node node_modules/vitest/vitest.mjs run tests/acceptance/5230-redraft-a --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5230-redraft-a/tsconfig.json
```

A hub that doesn't start, a channel that doesn't install, or a `deep_ask` that raises no task is BLOCKED (an error
starting `BLOCKED:` or thrown by the world), never a pass. Every wait is bounded by a marked deadline and waits for an
event; there is no fixed wait. Two worlds, each a few minutes at most; the folder runs in one vitest call well under
20 minutes, beside other suites (no `lane.json`).
