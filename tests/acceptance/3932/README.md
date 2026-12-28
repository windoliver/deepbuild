# Acceptance tests for #3932: a newer snapshot keeps its session's place in the slow lane's queue

Written first, blind, by a job that never saw an implementation of #3932; none existed. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

What was read:

- Issue #3932 as it stood when this job ran (open, no comments): its two opening paragraphs, the reproduction's two
  lines, the note on `packages/hub/test/gate-queue.test.ts`, Fix direction and the one acceptance criterion. Issue
  #3563, which it names, was not needed. `reports/tla-design-validation-2026-11-29/`, `out/F-2-repro.txt` and
  `specs/SlowLane.tla` are not in the repository and were not read.
- `docs/technical-design.md`: An agent says it's done (Fast and slow lanes; Slow runs start when the turn ends; Latest
  snapshot wins, in the queue), by `node scripts/design-section.mjs --issue 3932`. `AGENTS.md`.
- At the base (`af92a2df9`): `packages/hub/src/gate-runner.ts` (`stop`, `turnEnded`, `queueSlow`, `place`, `hold`,
  `release`, `pump`, `slowUnstarted`), `gate-options.ts` (`GateOptions`), `packages/hub/package.json` (its entries);
  `packages/hub/test/gate-queue.test.ts`, for how a `GateRunner` is driven in one process; `scripts/proof-change.mjs`
  (`criterionId`, `readIssue`), `wait-ratchet.mjs`, `comment-ratchet.mjs`, `twins-lint.mjs` and `lanes.mjs` (their
  headers); `vitest.config.ts`; and the blind suites `tests/acceptance/3562` (README, helpers, `order.test.ts`,
  `lane.json`, `twins.json`) and `3114` (`tsconfig.json`, `BASE-FAILURE.txt`) for format.

Nothing outside these was needed, and nothing was fetched.

What the base does: when a session with a queued slow check stops on a newer snapshot, `stop` deletes its entry from
the queue's `Map`, and at the turn's end `place` sets it again, which puts it last. So every session that queued in
between is now ahead of it, and a session that stops again before each slot frees is passed over each time.

## Run them

```sh
npm ci                            # once, if node_modules is missing
npm run build --workspaces        # the repo's vitest.config.ts needs the packages' dist to load
node node_modules/vitest/vitest.mjs run tests/acceptance/3932
node node_modules/typescript/bin/tsc -p tests/acceptance/3932/tsconfig.json
```

Use the repo's Node (`.node-version`, 24.22.0), from the checkout's root. Both tests together take under a second.
They start no hub, no process and no timer, write no file and need no cargo build, no network and no model: the folder
runs with the parallel suites and has no `lane.json`.

`place.test.ts` drives the hub's own `GateRunner` (`packages/hub/src/gate-runner.ts`, the file the issue names; the
hub's package entries export no gate runner, and other blind suites reach it the same way) in one process, as
`packages/hub/test/gate-queue.test.ts` does. `world.ts` gives it the host the hub would (`GateOptions`): two check
slots of which a slow run may hold one, as #907's lease table rules; a snapshot for each stop, named by the test; a
run that starts when the runner starts it and ends when the test ends it. What stands in is only what the runner is
handed: the record, the checkout service, the run launcher and the slot count. The queue, the places and their order
are the runner's.

- **A stop** is a session's green stop on a named snapshot and its turn's end: `gate.stop` with one check, `journey`
  (journey depth, `on_base: passes`, 300 s expected, so the budget leaves it to the slow lane), then
  `gate.turnEnded`. Each stop has a claim of its own, newer than every claim before it.
- **A start** is the runner's call to `GateOptions.start`; the snapshot is the `commit` it names. A test waits for
  the next start as an event, never for time.
- **A slot frees** when the test ends the run going: the host counts its slot free and its `ended` resolves `passed`.

## Criteria to tests

The issue has one criterion. Each test's name starts with its tag, `#3932.1bedaf51`: the first 8 hex of the SHA-256 of
the criterion's text, trimmed and with white space collapsed, as `scripts/proof-change.mjs` (`criterionId`) computes
it from the issue's body. #3932 is a fix, so the wrong program is the merge base (design: Wrong programs): both tests
fail there at an assertion (`BASE-FAILURE.txt`). No `twins.json` is needed.

| Tag | File | Test |
|---|---|---|
| `#3932.1bedaf51` | `place.test.ts` | b's newer snapshot starts ahead of c's, whose session queued after b and before b stopped again |
| `#3932.1bedaf51` | `place.test.ts` | a session that stops again each time another session queues is not passed over: its run starts at the first slot to free |

### Keeps its place

Session a stops on `a1` and its run starts, holding the one slot a slow run may. b stops on `b1`, then c on `c1`: both
are queued, b first. b stops again on `b2`. Then the test ends a's run, and the run that starts ends in turn.
Asserted:

1. Before b stops again, only `a1` has started, and b's and c's checks are unstarted (`slowUnstarted`).
2. After b stops again, still only `a1` has started, and `b2`'s check is unstarted.
3. The run that starts once a's run ends is on `b2`.
4. The run that starts once that run ends is on `c1`.
5. The runs that started, in order, are `a1`, `b2`, `c1`: none on `b1`.

On the base it fails at 3: `c1` starts.

### Cannot starve

The issue's reproduction. a stops on `a1` and its run starts; b stops on `b1` and is queued. Then, for at most 8
rounds, until a run starts on a snapshot of b: the session of a and c that has no run going stops on a new snapshot
and is queued; b stops again on a newer one; the test ends the run going and waits for the next start. Asserted:

1. The runs started on a snapshot of b are exactly `b2`: b's place was first in the queue, so the first slot to free
   is its newest snapshot's.
2. The runs that started, in order, are `a1`, `b2`.

On the base it fails at 1 after 8 rounds with no run on b: `started, in order: a1 c1 a2 c3 a4 c5 a6 c7 a8`, the
issue's trace.

## Open points (choices the issue and the design leave open; the tests assert the least they can)

1. **Where the place is kept between the newer stop and its turn's end.** The design says the newer claim "takes the
   queued place when its snapshot may start a slow run, and otherwise empties it". The tests make each stop and its
   turn's end one step, with no other session's stop between them, so they hold whether the place is kept through the
   stop or given back at the turn's end.
2. **"Its existing place"** is read as its order among the sessions queued: ahead of every session that queued after
   it. Nothing is asserted of a timestamp, of `check.held` records or of the queue's own shape.
3. **8 rounds** is the length of the issue's trace. With the place kept, the first round ends it.
4. **`packages/hub/test/gate-queue.test.ts`** asserts the base's order (`b2` after `c1`), as the issue notes. It is
   not this suite's; changing it is the implementer's, with the fix.

## Not asserted

- A place held for a loop or for background work (`hold`, `release`) that a newer snapshot takes; a place the pump
  has already taken; a newer stop whose reply keeps the agent working, which empties the place.
- A newer claim that changes none of the check's inputs; base runs of an `on_base: fails` check; `on_base: fails`
  checks taking slots first; a pool of other than two slots.
- The record (`check.held`, `replaced_by`), the verdict line, held time, and anything through a running hub: #3562's
  suite holds those.
- What #3563 asks.

## What this job could not do

The checkout had no workspace build, so the repo's `vitest.config.ts` did not load, and the command above was not run
as written. The suite was run on the base through a config kept outside the checkout that holds the same `include`
and `setupFiles` and nothing else, after building `packages/evidence` alone (`BASE-FAILURE.txt` gives the command).
That a kept place passes both tests was checked the same way, with the gate runner's source changed in memory by that
config, never on disk: the stale entry was left in the queue's `Map` until the newer snapshot's `place` set it, and
the pump passed over it. Both tests passed, three times of three.
