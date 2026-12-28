# Acceptance test for #1520 AC2: two overlapping checks use one child, held until the later one ends

Criterion `#1520.2f9bf4f3`. Written blind from issue #1520 (Scope, the seven criteria, Proof: "A real hub on a real
Mac with real `caffeinate`, read through `pmset`"), `docs/technical-design.md` (Load, in "Numbers version 0 has to
hold"; Proof) and `AGENTS.md`, on the base `3a5cc26af` (which contains `307789637`), with no implementation of #1520.
The base was read only for its public surfaces: `deep hub run --root`, the hub's `run.start` and `events.read` socket
methods and the `run.started` / `run.finished` events. `tests/acceptance/1106/helpers.ts` was the model for the hub
helpers. The implementing agent doesn't edit these files; a dispute goes to a blind redraft.

## Run

```sh
source ~/.nvm/nvm.sh && nvm use 24        # Node 24
npm ci && npm run build --workspaces      # once: the hub and the deep CLI the test starts
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1520/ac2-redraft-2   # --silent=false prints the timeline
node node_modules/typescript/bin/tsc -p tests/acceptance/1520/ac2-redraft-2/tsconfig.json
```

macOS only (it throws `BLOCKED` elsewhere). About 70 s; it runs alone (`lane.json`), because `pmset -g assertions` is
the machine's one table and another suite's hub could show in it.

## The surface

- The hub as a process: `deep hub run --root <temp>/root`, with `HOME` a temp folder, as a person runs it.
- Two checks through the hub's `run.start` (cli role): `fixture-first`, a Node program that runs 45 s and writes a mark
  file 15 s in, then, once that file exists, `fixture-second`, one that runs 50 s. `run.start` is the supervisor's run of a named check for a claim (the same
  path the gate's check runs take), so both run under the hub as its own children.
- The record through `events.read`: each run's `run.started` and `run.finished`, which prove the overlap.
- The machine, read only, back to back (each read starts when the last ends) from the first check's start until the
  later one ends: `pmset -g assertions` (its "Listed by owning process" lines) and `ps`.

## What it asserts

1. Precondition, from the record: first started < second started < first finished < second finished. Otherwise the
   test fails `INCONCLUSIVE` and proves nothing. It also needs at least two reads while both ran and two after the
   first ended while the second still ran.
2. At every read from 10 s after the first check's start (time for the child to start on a loaded Mac) until 1 s
   before the later check's `run.finished`, the hub holds exactly one `PreventUserIdleSystemSleep` assertion, and at most
   one `caffeinate` is tied to it.
3. Across all those reads it is the same holder PID, and at most one `caffeinate` PID: one child for both checks, never
   a second for the second check or a new one after the first ended.

"Held by the hub" counts only an assertion whose owning PID is the hub's own process or a descendant of it, or a
`caffeinate` whose arguments wait on one of those PIDs (`-w <pid>`). Every other process's assertions, including other
sessions' own `caffeinate`, are never counted, touched or stopped. Release within 30 s after the last check ends is
AC1's, not asserted here.

## On the base

It fails at assertion 2 for the criterion's reason: the two checks overlapped in the record (+0.0 s to +45.2 s and
+15.3 s to +65.5 s, both passed), and no read shows any idle-sleep assertion held by the hub (`expected +0 to be 1`).
See `BASE-FAILURE.txt`.

## Safety

`pmset` runs only as `pmset -g assertions`; no setting changes, nothing sleeps the Mac, no root, no prompt. Folders are
under `/tmp/dl1520b-*` and removed afterwards. The hub is stopped by its PID; afterwards only its own leftover
descendants (a command line carrying this suite's marker or its root, or a `caffeinate` tied to it) are stopped, by
PID, after checking the PID still runs that same command.

## Waits

No fixed wait (the repo's wait and comment ratchets). Every wait ends on its event: the hub's ready line, a reply on
the socket, a record event, the first check's mark file, the hub's exit. Record and file waits re-read after each
machine read. The one timer, `within` in `helpers.ts`, only bounds such a wait (`// deadline:`); the 45 s and 50 s
runs are the fixture programs' own, inside the checks.
