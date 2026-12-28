# #29: the slow lane's queue, latest snapshot wins

Blind acceptance tests for six of #29's criteria (AC23, AC27, AC28, AC29, AC30, AC31), written from the issue, the
design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** issue #29 as saved for this job (Scope, the bullets "Slow runs start when the turn ends" and "Latest
  snapshot wins" above all); `AGENTS.md`; `docs/technical-design.md` (An agent says it's done, How runs become one of
  five verdicts); `tests/acceptance/1832/README.md` (twin format) and `tests/acceptance/28-ids-runs/` (folder shape);
  the harness files `tests/acceptance/29/h-a.ts`, `h-c.ts`, `h-d.ts`, `helpers.ts`, `fixtures/` (h-d is imported).
  Product code at the base: `packages/hub/src/gate-runner.ts`, `gate-options.ts`, `slow-queue.ts`, `claim-types.ts`,
  `expected-ms.ts`, `stop-reply.ts`, `stop-judging.ts` (stop, slowStop, runClaim, judgeEnded), `core.ts`
  (`wireGateServices`, `testClock`), `runs.ts` (run.started, recorded/keyed order), `ask-tasks.ts` (a requirement's
  check), `holds.ts` (the planted sorter), `shared-runs.ts`, `carry-readings.ts`, `unsilenced.ts`;
  `packages/gate/src/checkouts.ts` and `claim.ts`; `packages/verdicts/src/runs.ts` and `engine.ts` (check state);
  `packages/leases/src/index.ts` (`slowSlots`). No other suite's tests, no PR, branch, comment or log message.

## The surface

Two surfaces, both the hub's own:

1. **The hub's gate runner on a controlled clock** (`queue.test.ts`, through `bench.ts`), for AC23, AC27, AC29, AC30,
   AC31 and AC28's gate-runner half. `GateRunner` (`packages/hub/src/gate-runner.ts`) is built as `core.ts`
   `wireGateServices` builds it, with the options a controlled clock needs injected: `now` (the bench's clock),
   `start`/`ended` (a runner whose runs end when the clock reaches their time; each run's outcome is read, when it ends,
   from the files in the folder the gate runner started it in, and its record goes through `gate.recorded` and
   `gate.keyed` as `runs.ts` does), `slots` (the hub's own rule: a pool, here 2, less the runs going, and
   `slowSlots(pool)` for slow runs), `judged` (keeps the claim's verdict and standing as `stop-judging`'s verdict write
   reads them), and the real base-commit service, `openCheckouts` from `@deepbuild/gate`'s public entry, on a real git
   repository. **Production caller:** `core.ts` constructs it; `stop-judging.ts` `runClaim` calls `gate.stop`;
   `stop-reply.ts` `turnEnd` calls `gate.turnEnded`; `core.ts` calls `gate.prompted` at each prompt.
   *Deviation:* `GateRunner` is not exported from `@deepbuild/hub`'s public entry; the brief names this construction
   for criteria on a controlled clock, so it is imported by path. The hub's own stepped clock (`test.clock`,
   DEEP_HUB_TEST_CLOCK_STEPS) moves the clock but a run there takes its real time, so a 300 s journey can't be put on it
   with runs that end on the clock.
   *The one rule the bench plays:* StopReply's. `gate.turnEnded` is called after `gate.stop` resolves, and only for a
   reply that ends the turn (`stop-reply.ts`: `if (!block && !proceeded) await turnEnds()`); a "proceed" or a
   send-back calls only `gate.stop`. That rule itself is proven through the running hub below.
2. **A running hub** (`hub.test.ts`, through `hub.ts`), for AC28: `deep hub run` with the world of `29/h-d.ts`, a
   Claude Code session fired through the real `deep-hook`, its definition handed by DEEP_HUB_TEST_DRAFTS (a 1 s
   typecheck, a journey whose expected time is 300 s, and for one test a reproduction check, `on_base: fails`), the
   planted sorter DEEP_HUB_TEST_SORTER for a stop answered "proceed", and the runs read from the record
   (`run.started`, `run.finished`). Needs `packages/cli/dist` and `target/debug/deep-hook` built.

## Criteria

| Criterion | Tests (`describe` / `it`) | Twins and what each breaks |
|---|---|---|
| `#29.c990cb51` (AC23) checks run on the snapshot; the next claim reruns the 30 s check and carries the rest | `queue.test.ts`: a 30 s journey on the first snapshot, the agent rewriting `src/cart.ts` to $18.01 at 10 s: the run is in the claim's checkout, PASS, the verdict names the snapshot; the next stop's claim runs the journey again (FAIL on $18.01); `docs`, which reads only `docs/guide.md`, runs no second time, PASS, its run named in the next claim's verdict | `runs-in-worktree`: a slow run's folder is the live worktree, so the first claim reports the rewrite's failure; `carries-across-change`: a claim carries the last claim's results whatever its tree, so the journey never runs again; `reruns-unchanged-inputs`: every stop changes every check's inputs, so docs runs again |
| `#29.f9217bc4` (AC27) the four-stop run | `queue.test.ts`: stops at 0 s (ends the turn), 60 s ("proceed"), 120 s (sent back, typecheck FAIL), 180 s (ends the turn); the first journey 10–310 s on its own snapshot, PASS, labelled with it; the 2nd and 3rd snapshots never queued (no `check.held`) and never run; the 4th queued at 190 s, started at 310 s | `stops-run-for-newer`: a newer stop drops the older claim's runs, so the first reports nothing; `queues-every-green-stop`: the fast lane's green end queues the slow checks whatever the reply, so the 2nd snapshot is queued at 70 s; `starts-beside-fast-lane`: slow checks take their places at the stop, so the first journey starts at 0 s and the 2nd and 3rd are queued |
| `#29.922912ad` (AC28) which stops start slow runs | `queue.test.ts`: "proceed", sent back on the typecheck, sent back on the reproduction check: no journey; green ending the turn: the journey starts at 3 s, when the typecheck ends. `hub.test.ts`: the same four stops through the hub (reply `deny` with the proceed or the failing check; `allow` for the green one, whose journey's `run.started` follows the typecheck's `run.finished`) | `queues-every-green-stop` and `starts-beside-fast-lane` as above; `proceed-ends-turn` (`stop-reply.ts`): a "proceed" lets the turn end for the gate, so the hub starts the journey after it |
| `#29.652fc1f7` (AC29) a stale result is never delivered as current | `queue.test.ts`: the four-stop run with the first journey failing at 310 s: FAIL on the first claim, labelled with its snapshot, which reads stale; the fourth claim is the newest on the ask, its journey still pending, its verdict not FAIL, nothing failed for a send-back | `stops-run-for-newer` (no FAIL recorded on the first claim); `stale-not-read`: a check's standing never reads stale; `stale-result-to-newest`: a stale run's end hands its run to the session's newest claim, which reads FAIL |
| `#29.6c04964a` (AC30) a check whose inputs didn't change is carried, not queued | `queue.test.ts`: a 90 s `docs` check running 3–93 s; the stop at 30 s changes only `src/cart.ts`: no `check.held` for docs on the new snapshot, one docs run in all, the new claim's docs PASS, its verdict naming it carried with the earlier run | `queues-carried`: the turn's end queues a check whose result its key carries; `reruns-unchanged-inputs` as above |
| `#29.27dd7706` (AC31) a 3-run check stops starting runs on the older snapshot | `queue.test.ts`: `e2e:checkout`, 20 s a run, 3 clean runs needed (a spec check, whose count the claim fills); its first run 3–23 s; a stop at 10 s changes `src/cart.ts` and ends its turn at 13 s: one run on the older snapshot, three on the newer, the first at 23 s, none before 13 s | `older-runs-finish`: a spec check's runs go on after a newer claim outdates it, so the older snapshot gets three |

Each twin is one line edit (`twins/<name>/lines.json`); every `find` was checked to occur exactly once at the base.

## Readings where the issue leaves a choice

- **A check's inputs** are the files its runs read, as its runner records them (`read`), which is what the hub keys a
  check's results by (#1018); the hub's checks declare no input globs. "A 90 s check declaring `docs/**`" is a check
  whose runs read `docs/guide.md`.
- **The four-stop run's fast-lane checks** are one 10 s typecheck. With two check slots, a second 10 s check could not
  start beside the running journey within the 10 s budget and would join the slow lane, which the issue's timeline
  (the fourth journey starting at 310 s) has no room for.
- **"Queued"** is read as the record shows it: a place the queue holds while no slot is free is recorded as
  `check.held` (#3562); one started at once has no such record, only its run. "Never queued" is no `check.held` and no
  run on that snapshot.
- **The journey** is a check of depth `journey` on the bench (no stack: the bench's runner starts none) and of depth
  `integration` in the hub test, so no environment is needed; it is the slow-lane check by its 300 s expected time.
- **A 3-run check** is a spec check (`source: 'spec'`, `runs: 3`), the kind whose count the claim fills itself (#2218);
  a definition's check gets one run a claim.
- **"The next stop's claim is stale"** (AC23) is read as the first claim being outdated: asserted by the journey
  running again on the next snapshot.

## Not proven here

- AC28's **observed Codex stops** (a "proceed" replied when its fast-lane checks end, its twin held until the journey
  lands): `h-d.ts` drives Claude Code only; nothing here plays a Codex stop.
- AC29's **delivery**: that the session is neither woken nor sent back by the stale FAIL, that the fourth claim's line
  names it with its snapshot ("journey:checkout running · FAIL on 3f2a1c0, 3 stops back"), and the unit FAIL queued for
  the next tool call that is checked when it goes out. These are the hub's delivery (`late.follow`, the verdict line);
  the bench reaches only the gate runner, and the four-stop run needs a 300 s journey a running hub can't time on its
  clock. Proven here only as far as the gate runner holds them: the FAIL stays on the first claim and the newest
  claim's standing and send-back list don't carry it.

## Expected on the base

Read from the code, not run (the parent runs the suite): the within-session carry of AC23's third test and AC30 is
likely missing at the base. `gate-runner.ts` carries a result to a later claim of the same session only when the whole
tree is unchanged (`carries`, line 753), and `knownOn` skips a key's runs from the claim's own session ("a later claim
of the session that ran a key runs its own"). So a stop that changes only `src/cart.ts` queues and reruns `docs`. Those
tests are expected to fail on main, which is a product gap, not a test to soften.
