# Blind redraft of #907's criterion 64d1cf68: a held stop's typecheck takes the slot slow work never takes

Written blind, from issue #907's text, the design (An agent says it's done: Fast and slow lanes; Lease) and the base
commit `96f6cf8c3`, by a job that never saw the issue's own suite. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to another blind redraft.

The criterion:

> With check slots at 2, two slow journeys running and an agent's e2e waiting for a `cpu.slot` lease, a stop whose
> typecheck takes 3 s admits it to the fast lane and it starts within 1 s of the stop; a pool that lets slow runs or
> agents' commands fill every slot sends the typecheck to the slow lane and fails this test, naming the check

## What it proves

`fast-slot.test.ts`, through a real `deep hub run`, the real deep-hook binary and the real `deep lease` CLI:

1. The hub runs with `DEEP_HUB_TEST_CORES=4`, so its check slots (its `cpu.slot` pool, half the cores) are 2. One
   task's handed definition names a typecheck (`.deepbuild/checks/typecheck.sh`, 3 s) and two journeys
   (`journey-checkout.sh` and `journey-receipt.sh`, each expected at 300 s and really an hour). The record is seeded
   with five clean runs of each, so the gate runner expects those times.
2. A first Claude Code session types the task's prompt, edits `src/cart.ts` and stops. Its typecheck passes and its reply ends
   the turn, so both journeys go to the slow lane. The test waits until both are there, each running or held for a
   check slot, with at least one running. Of a pool of 2, slow work may hold only 1 slot, so in a correct program
   one journey runs and the other waits for a slot. "Two slow journeys running" is read as both being under way in the
   slow lane, since a correct pool never runs both on 2 slots.
3. A third session's agent runs `deep lease -- <e2e>`, standing for its `npm run e2e`, as a child of that session's
   own process. The test waits until `deep lease` prints that it is waiting for a lease.
4. A second session, whose typed prompt opened its own task, edits `src/cart.ts` and stops. The test reads the record:
   the typecheck's `run.started` on that stop's claim must say `lane: fast`, and its time must be at most 1000 ms
   after the stop. The stop's time is the time in its `agent.stop` event's ULID, which is deep-hook's stamp and the
   moment the gate counts its budget from. The test also checks that the agent's e2e was still waiting at the stop.
5. The wrong program: the same scenario with `DEEP_HUB_PLANT=fills-every-slot`, the hub's planted pool that lets
   slow-key leases fill every slot. It must fail, and its failure must name `.deepbuild/checks/typecheck.sh`.

Every failure names the check. When the typecheck never started, the message names its held place, such as being
held in the slow lane for a check slot. The test's console line records both journeys, the e2e, the stop's line,
the typecheck's lane and start delay, and the machine's load.

## Twins (`twins.json`, each `twins/<name>/lines.json`)

- `slow-runs-fill-every-slot`: `slowSlots(n)` in `packages/leases/src/index.ts` returns `n`, so slow-lane runs and
  agents' commands can lease every slot, and the gate runner starts both journeys. With both slots taken, the fast
  lane computes no free slot. The typecheck goes to the slow lane and never starts, and the first assertion fails,
  naming the check.
- `commands-take-kept-slot`: `deep lease` asks for its `cpu.slot` under a key of its own in
  `packages/hub/src/heavy.ts`, outside the slow key's limit, so the agent's e2e takes the slot kept for a held stop.
  The typecheck is admitted but waits for a slot past 1 s, and the test fails, naming the check.

## Running it

Build first: `npm run build --workspaces` (the hub runs from `packages/cli/dist/main.js`) and
`cargo build --locked -p deep-hook` (`target/debug/deep-hook`, which the hub and every hook need). A twin needs the
workspace built again after its lines are laid. If either is missing, the test reports BLOCKED.

    npx vitest run tests/acceptance/907-redraft-64d1cf68/

It runs alone (`lane.json`, timing): the 1 s bound counts the stop's snapshot and checkout, and other lanes' hubs on
the machine can outrun it. Each test takes a few minutes, mostly for the two tasks' definitions to lock. Folders are
under `/tmp/dh29-*`. Nothing uses the network or a model. Every process is stopped by its PID or process group.

It imports `tests/acceptance/29/h-d.ts` (the world, the hub's socket, the record) and `tests/acceptance/965/helpers.ts`
(the hub with 2 check slots, Claude Code sessions played through deep-hook) and changes neither.
