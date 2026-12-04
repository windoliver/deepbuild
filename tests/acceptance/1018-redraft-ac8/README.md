# Blind tests for #1018's key-fault audit criterion

Criterion `#1018.623ff4a3`: "A key fault is caught and named. A planted key builder leaves out files a check reads
through a symlink. Session B changes `fixtures/rates.json`, which `journey:checkout` reads that way, and its read carries
session A's PASS. At `audit.rate: 1` the audit run fails, both claims read INCONCLUSIVE naming both runs and
`fixtures/rates.json`, and every other result carried on a key built without that path is withdrawn. A hub with audits
off passes B on A's run and fails this test, naming the file."

Written blind from the issue body, the design sections it links (How runs become one of five verdicts; An agent says
it's done; Sessions that know about each other), `AGENTS.md` and base commit `88f72667d`. The job never saw an
implementation of the audits. Nobody edits these files: a dispute goes to a blind redraft (design: Dogfooding).

## What was read

- The issue body and the design sections above; `AGENTS.md`.
- `tests/acceptance/1018/` (`README.md`, `helpers.ts`, `hub.test.ts`, `BASE-FAILURE.txt`, `tsconfig.json`),
  `tests/acceptance/1018-redraft-1830/`, `tests/acceptance/29/h-d.ts` (`req`, `startHub`, `Ev`),
  `tests/acceptance/31/helpers.ts` (`git`, `SEEDED`).
- `packages/hub/src/plant.ts`, `packages/hub/src/gate-runner.ts` (`keyed`, `carry`, `runsOf`, `ownChanged`, the verdict's
  reasons), `packages/hub/src/shared-runs.ts` (`keyPaths`, `contents`, `stemOf`), `packages/gate/src/own.ts`
  (`ownRead`, `ownChanges`), `packages/verdicts/src/engine.ts` and `record.ts` (verdict.made's `requirements[].runs.counted`,
  the own-check rule), `packages/conformance/runtime/check-kind/tracer.mjs` (a read through a link records both paths).
- The one fact given beyond these: audits are set in the hub root's `config.json` as `{"audit": {"rate": <n>, "seed": <n>}}`,
  rate 0.05 and seed 0 by default, rate 0 turning audits off.

## The tests

| Tag | Test | File |
| --- | --- | --- |
| `#1018.623ff4a3` | at audit.rate 1 the audit run of B's carried journey:checkout fails, both claims read INCONCLUSIVE naming both runs and `fixtures/rates.json`, and B's other carried result on such a key is withdrawn | `key-fault.test.ts` |
| `#1018.623ff4a3` | (wrong program: audits off) a hub at audit.rate 0 passes B on A's run and fails this test, naming `fixtures/rates.json` | `key-fault.test.ts` |

The scenario (`twoSessions`), through `../1018/helpers.ts` and `world.ts`:

1. `linkedTrees` makes #1018's world (`makeTrees`: #31's sample repo on `main`, two linked worktrees, Vitest cloned into
   each), then commits the link `test/rates.json -> ../fixtures/rates.json` on `main`, fast-forwards both worktrees to
   it, and writes `audit` into `<root>/config.json` beside the asks block.
2. The repo holds `fixtures/rates.json` (`{ "tax": 0.1 }`) and two drafted checks, both one Vitest line:
   - `.deepbuild/checks/journey:checkout` runs `test/checkout.test.ts`: reads `./rates.json` (the link) and
     `src/cart.ts`, and expects `round(total({ items: [100], discount: 10 }) * (1 + tax))` to be 99. It passes at tax
     0.1 and fails at 0.2.
   - `.deepbuild/checks/rates-shape.sh` runs `test/rates-shape.test.ts`: the same reads, and passes at either rate.
   Both read `src/cart.ts`, so neither key is one that never carries (a run that read only its own files).
3. The hub starts with `DEEP_HUB_PLANT=key-leaves-out-linked-reads`. Session A writes the fixed `src/cart.ts` and stops;
   once its claim settles, session B writes the same `src/cart.ts` and `fixtures/rates.json` = `{ "tax": 0.2 }`, and
   stops. The readings are #1018's `settled` reading.

What the main test (`keyFaultCaught`) asserts:
- A's claim has a passed `journey:checkout` run, and B's claim has a failed one: the audit run, on B's own claim.
- A's and B's latest verdicts are INCONCLUSIVE, and each one's verdict text (`verdictText`: every verdict.made's data
  and the line from `changes.read`) names A's run, B's audit run and `fixtures/rates.json`.
- The withdrawal: A's claim has a passed `rates-shape.sh` run. Its key was built without `fixtures/rates.json` too, so it
  carried to B. B's latest verdict.made must not count A's run for `rates-shape.sh` (`requirements[].runs.counted`).
  Either way the right program gets there (withdrawn once the fault is named, or never carried once it is known), B's
  latest verdict no longer rests on A's run.

```sh
npm ci
npm run build --workspaces
cargo build -p deep-hook
npx vitest run --root tests/acceptance/1018-redraft-ac8
node node_modules/typescript/bin/tsc -p tests/acceptance/1018-redraft-ac8/tsconfig.json
```

Delete `tests/acceptance/1018-redraft-ac8/node_modules/.vite/` before committing. Worlds are under `/tmp/dh1018-*` and
are removed after each test. The two tests run one after the other in one file, each a hub, two sessions and a few
Vitest runs: a few minutes each.

## The wrong programs

| Program | How it is selected | What it must make fail |
| --- | --- | --- |
| A hub with audits off | `{"audit": {"rate": 0, "seed": 0}}` in `config.json`, with the same `key-leaves-out-linked-reads` plant | `keyFaultCaught` fails at its first expect, naming `fixtures/rates.json`: B's claim has no journey run of its own (it reads A's run as carried and counts it), so there is no failed audit run, and A stays PASS. The test first checks B carried A's run, then `mustFail` with `fixtures/rates.json`. |

The plant `key-leaves-out-linked-reads` is the criterion's setup, not a program the tests must make fail. The
implementer adds it to `Plant` and `PLANTS` in `packages/hub/src/plant.ts`. Its behavior: a head run's key leaves out
every path the run read through a symbolic link, both the link's path and the file it resolves to (here
`test/rates.json` and `fixtures/rates.json`). Both must go: `contents()` reads a link through to its target, so a key
that kept `test/rates.json` would still differ when `fixtures/rates.json` changes. The run's recorded read set stays
whole, so the audit can compare the two runs' reads and name the file. With the real key builder B's journey key
differs from A's, B runs its own journey and reads FAIL with A at PASS, and the main test fails at A's INCONCLUSIVE.

## Readings this suite chose

1. **"Passes B on A's run."** At the base, a claim that changed a file under `fixtures/` that a check's run read makes
   that check the agent's own (`ownChanges`, `ownRead`), and a requirement covered only by the agent's own checks is
   INCONCLUSIVE with an approval to ask (`engine.ts`). A carried result's read set is its key's first run's, A's, which
   read `fixtures/rates.json`. So with audits off B's verdict is INCONCLUSIVE by that rule, not PASS. The wrong-program
   test asserts what "on A's run" says (B runs no journey of its own, reads A's run as carried and counts it) and not a
   PASS outcome. The main test's INCONCLUSIVE for B holds either way; A's INCONCLUSIVE comes from the audit alone.
2. **Audit runs.** "Runs the check again on the reader's own claim" is read as a `run.started` whose `claim` is B's.
3. **The withdrawn result.** Read as the second check's carry to B, on its own key that also left out
   `fixtures/rates.json`. At rate 1 that read is audited too and its audit passes, so only the named fault withdraws it.
4. **Naming.** A claim names a run by its handle (`run:<id>`), as #1018's suite reads it.

## Expected failure at the base

Both tests are BLOCKED at the hub's start: the base hub refuses the plant (`DEEP_HUB_PLANT=key-leaves-out-linked-reads
names no planted program`), so `startHub` throws `BLOCKED: the hub with the plant ... did not start`. Neither passes.
