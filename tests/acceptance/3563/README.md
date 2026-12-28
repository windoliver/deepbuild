# Acceptance tests for #3563: a person's places start first

Written first, blind, by a job that saw only issue #3563, the design and the base commit `aa160e751`; no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

What was read: the issue (its opening, the table of #3539's readings, Scope, the six criteria, Proof, Depends on);
`AGENTS.md`; `docs/technical-design.md` (An agent says it's done, Fast and slow lanes, Dogfooding); at the base
`packages/gate/src/scheduler.ts` (`simulate`, `dispatch`), `packages/hub/src/gate-runner.ts` (`turnEnded`, `queueSlow`,
`place`, `pump`), `answer-delivery.ts` (`note`, `appNotes`, `waitAnswer`, `offer`), `core.ts` (how a prompt's `from` is
set), `adapters/claude-code.facts.json` (the prompt origins), `packages/readings/src/record.ts` and `types.ts`,
`packages/contracts/schemas/check.held@1.json` and `user.ask@*.json`; `docs/spikes/3539/` (scripts, kept outputs,
`package.mjs`, `person-first.patch`, `load.mjs`); the suites `tests/acceptance/3539/`, `3562/`, `965/`, `29/`, `3309/`,
`1881/`, `27/` and `45/` for their helpers and format.

## Run them

```sh
npm ci && npm run build --workspaces      # the hub tests start `deep hub run` from packages/cli/dist
cargo build --locked -p deep-hook        # their sessions are played through target/debug/deep-hook
node --test tests/acceptance/3563/kept-rows.test.mjs
node --test tests/acceptance/3563/never-stops.test.mjs
node --test tests/acceptance/3563/no-stop.test.mjs
node node_modules/vitest/vitest.mjs run tests/acceptance/3563/readings.test.ts
node node_modules/vitest/vitest.mjs run tests/acceptance/3563/hub.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/3563/tsconfig.json
```

Node 24.22.0, from the checkout's root. The `.mjs` files load the gate package from its TypeScript sources (through
`../3539/from-source.mjs`) and build nothing; `never-stops.test.mjs` also exports the merge base's `packages/` with
`git archive` (`../3539/base.mjs`). `hub.test.ts` starts real hubs and real processes, so the folder runs alone
(`lane.json`, reason `binary`). A setup that can't say anything about a criterion throws `BLOCKED: …`, never a pass or
that criterion's failure. Folders are under `/tmp/dh29-*` (made by `../29/h-d.ts`) and removed after each test; every
process is stopped by its PID.

## Criteria to tests

| ID | File | Test name (after the ID) |
|---|---|---|
| `#3563.01e2a8e7` | `kept-rows.test.mjs` | simulate on each of the twelve scripts … gives the rows of its kept person-first output, place for place |
| `#3563.be819a58` | `never-stops.test.mjs` | simulate on docs/spikes/3539/scripts/never-stops.json gives the trace the merge base gives |
| `#3563.cbdfa4f5` | `no-stop.test.mjs` | a person's place queued while every slot runs a check nobody waits for starts when the first of them ends, and none of them is stopped |
| `#3563.b5236aa9` | `hub.test.ts` | a session nobody types in has a slow check queued behind a running journey, and a person's session then stops green with one: the person's starts first |
| `#3563.75d6b485` | `hub.test.ts` | a turn opened from the app and one opened by a delivered answer are taken before a turn a scheduled prompt opened, though that one queued first |
| `#3563.dc050322` | `readings.test.ts` | the readings give a slow check's wait for a slot at p50 and p95, one pair for the turns a person opened and one for those nobody typed, never one number for both |

### `#3563.01e2a8e7`, `kept-rows.test.mjs`

For each of the twelve scripts (`alone-pool-{2,4,9}`, `beside-{1,3,6}-pool-{2,4,9}` in `docs/spikes/3539/scripts/`;
`never-stops.json` and `orders.json` are not among them), the gate package's own `simulate`, loaded from its public
entry `packages/gate/src/index.ts`, runs the script (each check passing in its `took_ms`, as #3539's `scenarioOf`), and
its `Trace` is read as rows by #3539's `rowsOf` (`../3539/validate.mjs`): every slow-lane place with when it queued,
started and ended, and every green stop with when its verdict landed. Those rows must equal the kept
`docs/spikes/3539/out/<script>.person-first.json`, place for place and stop for stop. A kept output whose
`script_sha256` isn't its script's is BLOCKED. A failure names, per script, the first place that starts at another
time (the earliest of the two start times), then the first other row that differs.

On the base (today's order) it fails at its `assert.deepEqual`: eight problems in four scripts. The first:
`beside-1-pool-2.json: the first place that starts at another time is other-1's check check-20m on snapshot other-1-09:
the kept person-first output starts it at 24669000, simulate at 24309000`; also `beside-3-pool-2`, `beside-6-pool-2`
and `beside-6-pool-4`. The other eight scripts read the same under both orders, as the issue's table says.

### `#3563.be819a58`, `never-stops.test.mjs`

`simulate` here and `simulate` at the merge base (`git merge-base HEAD origin/main`, exported and loaded by
`../3539/base.mjs`'s `simulateAt`) run `never-stops.json`, and the two whole `Trace`s must be equal. A failure names
the script and the first path at which the traces differ.

On the base this test **passes**: the base is its own merge base. It can't fail there, so it needs a planted wrong
program: **a twin**, `tests/acceptance/3563/twins/<name>/packages/gate/src/scheduler.ts` named under `#3563.be819a58`
in `twins.json`, in which a session counts as a person's whoever opened its turns (every place a person's, or the
first session that stops taken for the person's). The implementing agent adds it once the change exists: it replaces
the change's own scheduler, which this job hasn't seen. This job adds no twin.

### `#3563.cbdfa4f5`, `no-stop.test.mjs`

A scenario of its own, through `simulate`: two slots; three sessions whose turns a `scheduled` prompt opened stop green
at 1 s, 2 s and 3 s with one slow check each (20, 5 and 1 minutes; past the 10 s budget, so all slow); a session whose
turn a person opened (`human`) stops at 4 s with a 1-minute check. When the person's place is queued, both slots run the
first two sessions' checks (BLOCKED otherwise), and the third's waits in the queue before it. Asserted: no run of the
others is `stopped` or ends before its `took_ms` (naming the run), and the person's check starts when the first of the
two running ends, at 302,000 ms.

On the base it fails at `assert.equal`: the person's check starts at 362,000 ms, after the third session's 1-minute
check, which took the slot freed at 302,000.

### `#3563.b5236aa9`, `hub.test.ts`

The hub, sessions and record readers are #3562's suite's (`../3562/helpers.ts`, itself on #965's and #29's): `deep hub
run` with `DEEP_HUB_TEST_CORES=4` (two check slots, of which slow runs hold at most one, #907) and
`DEEP_HUB_TEST_CLOCK_STEPS=1`; each session played through the real deep-hook binary, in its own copy of the repo, its
own ask typed at the start, a 2 s unit check (fast lane) and a 300 s journey (slow lane) that runs until the test ends
it. Three sessions:

1. `first` changes the cart and stops green; its journey starts and keeps running.
2. `second`, the session nobody types in: its ask's turn ends with no change (the hub sends that stop back once for
   unmet requirements; the second Stop, `stop_hook_active`, goes through); its next turn is opened by a `scheduled`
   prompt (recorded `from: scheduled`, else BLOCKED), changes the cart and stops green. Its journey takes a place
   waiting for a slot (`check.held`, reason `a check slot`).
3. `third`, the person's: its typed ask's turn changes the cart and stops green; its journey waits for a slot too.

Then the test ends `first`'s journey, and each journey that starts, one at a time. Asserted: the first to start is
the person's (`third`), then `second`'s. A failure names the check that started first and whose turn opened it.

On the base it fails at its first `expect`: `.deepbuild/checks/journey-second.sh` (the scheduled prompt's) starts
first. About 6 s here.

### `#3563.75d6b485`, `hub.test.ts`

The same hub world with four sessions. `first`'s journey runs. Then:

- `third`, opened **from the app**: its ask's turn ends with no change; a waiter (`session.wait`) waits for it; your
  note is sent from an app connection (`session.note`, as `../3309/helpers.ts` sends it); the waiter wakes with it,
  and its text is the next prompt (the transcript entry a wake writes: `isMeta`, no origin). The hub records that
  prompt `from: app` (else BLOCKED).
- `fourth`, opened **by a delivered answer**: in its ask's turn the agent asks a choice with `deep_ask` through its own
  `deep mcp` (filed as `ask.created`, else BLOCKED); its turn ends. The hub takes that call for work, so the stop
  makes a claim whose journey starts on the free slot; the test ends that run before going on. A waiter waits; you
  answer (`ask.answer`); the waiter wakes with the answer, and its text is the next prompt.
- `second`, opened by a `scheduled` prompt, as above.

Then `second`, `third` and `fourth`, in that order, change the cart and stop green, each journey waiting for a slot.
The test ends `first`'s journey and each that starts. Asserted: neither of the first two to start is `second`'s, and the
order is `third`, `fourth`, `second` (yours in the order they queued, then the scheduled prompt's).

On the base it fails at its first `expect`: `second`'s journey, queued first, starts first. About 7 s here.

### `#3563.dc050322`, `readings.test.ts`

The readings package's public entry (`recompute`, `readingsOf`) over a record of one session with 42 turns, alternating
a prompt you typed (`user.ask` `from: person`) and a `scheduled` one. In each, the stop's journey waits for a slot as the
hub records it at the base: a `check.held` with reason `a check slot` when it is queued, the same place again with
`started_at` and `started_by: slot` when it starts, and its slow `run.started` and `run.finished`. Your turns' waits
are 1,007 to 21,007 ms (p50 11,007, p95 20,007); the scheduled turns' 60,013 to 1,260,013 ms (p50 660,013, p95
1,200,013). One number for both would be p50 21,007 and p95 1,140,013, none of the four. Asserted: a reading in `ms`
whose id names `p50` or `p95` gives each of the four, and your p50 and the others' p50 (and both p95s) are two
readings (id or subject differ).

On the base it fails at its first `expect`: no reading gives any of the four.

## Open points (choices the issue and design leave open; the tests assert the least they can)

1. **The percentiles' method.** Each group has 21 waits, so nearest-rank and linear interpolation give the same p50
   and p95. The unit is `ms`, as every held-time reading of the package's is; the ids are only required to name `p50`
   or `p95`, as `held.p50` and `held.p95` do. Whether the split is by `person` and `app` together or by each `from`,
   the record here has only `person` and `scheduled`, so either reads the same; one session holds both kinds of turn,
   so a per-session reading and one across the record read the same too.
2. **"A session nobody types in."** Its task's definition comes from an ask typed at the start (a scheduled prompt
   opens no task); the turn whose check is queued is opened by the `scheduled` prompt, which is what the order reads.
3. **A delivered answer, in the hub.** The issue says the hub's person origins are `person` and `app`. A waiter's wake
   that carries your answer is recorded `from: unknown` at the base (the facts give a wake's entry no origin), and the
   hub marks the answer delivered to the session. The test asserts only the order, not how the hub knows the turn is
   yours.
4. **Expected order among yours.** "Then as today": your two places start in the order they queued.
5. **The base's own `simulate` loads from source** (`../3539/from-source.mjs`), so no build of the gate package is read.
