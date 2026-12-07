# Acceptance test for #1520 AC2 (redraft): two overlapping checks use one child, held until the later one ends

Written blind by a job that saw only issue #1520 (as of 2026-12-02), `AGENTS.md`, `docs/technical-design.md` (Numbers
version 0 has to hold, the Load paragraph; Proof: Criteria to tests, Wrong programs, Dogfooding) and the base commit
`307789637`. No implementation of #1520 existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job.

Criterion: `#1520.2f9bf4f3` "Two overlapping checks use one child, held until the later one ends". One top-level test
in `overlap.test.ts`, tagged `AC2 #1520.2f9bf4f3`.

## Run

```sh
npm ci; npm run build --workspaces        # the hub runs from packages/cli/dist
cargo build --locked -p deep-hook         # the session's hooks run through target/debug/deep-hook
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1520/ac2-redraft/
node node_modules/typescript/bin/tsc -p tests/acceptance/1520/ac2-redraft/tsconfig.json
```

Node 24.22 or newer, macOS with `/usr/bin/pmset` and `/usr/bin/caffeinate`. About 2 minutes (121 s on the base at load 44-77), longer under load. Keep the trailing slash: without it the
filter also matches sibling folders such as `ac2-redraft-2`.
`lane.json` runs it alone.

## The scenario

A real `deep hub run` in a temp home (the #29 suite's `makeWorld`, under `/tmp/dh29-*`), started as the #965 suite
starts it but with `DEEP_HUB_TEST_CORES=6`: three check slots, two of them for slow runs. The #965 suite's session and
record readers are imported, never copied. The ask `make the cart total round each
line to cents` is handed a definition with three checks: a 2 s unit check and two journey-depth checks, `journey.sh`
(really 20 s) and `soak.sh` (really 70 s). A Claude Code session, played through the real `deep-hook`, types the ask,
edits `src/cart.ts` and stops; the gate runner runs the unit check, then starts both journey checks on the slow lane
at once.

Why this surface: the issue names "a check ... under the hub" and its Proof a real hub on a real Mac. A stop's slow-lane
checks are checks the hub's gate runner itself starts and records (`run.started` / `run.finished` with the stop's
claim), and with two slow slots they run side by side, so the overlap the criterion needs happens on the base already
and is read from the record, not assumed. With 4 cores (one slow slot) the base runs them one after the other, and so it
does two unit checks of one stop (BASE-FAILURE.txt), which is why the hub gets 6 cores here.

## What it asserts

`pmset -g assertions` and `ps` are read back to back, each reading starting when the one before ends, from just before
the stop until the first reading taken 40 s or more after the later check ends; the test waits on that reading, not on a
timer. Identical readings in a row are shown once in the printed timeline, with their count. The only timer bounds the
hub's start (120 s, then BLOCKED).
Only assertions the hub's own process tree holds, or a `caffeinate` whose `-w` names the hub's PID (pmset's "on behalf
of Process ID <hub>") count; every other process's assertion is ignored. With the runs' times from the record:

1. Precondition (else BLOCKED): both checks started on the stop's claim, both ended, and they overlapped for more than
   7 s.
2. Every reading from 5 s after the later start to the earlier end: exactly one `PreventUserIdleSystemSleep` held by
   the hub, and its holder is the hub's one `caffeinate` child.
3. Every reading after the shorter check ended while the longer still ran: the same.
4. The same caffeinate PID across 2 and 3 (one child, not a second or a restarted one), and never two at once.
5. Every reading from 32 s after the later check ended: no hub assertion (held *until* the later one ends, released
   within the issue's 30 s).

Wrong programs it fails: no assertion at all (the base); a child per check; a child released when the first check
ends; a child restarted between checks; an assertion kept after the last check.

## Safety

Read-only: `pmset -g assertions` and `ps` only. No setting changes, nothing sleeps the Mac, no root, no prompt. Other
sessions' assertions are never counted, touched or stopped. Processes are stopped by PID (the #965/#29 cleanup); the
temp folders are removed.
