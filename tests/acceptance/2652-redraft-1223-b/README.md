# Blind redraft of three of #2652's criteria

| ID | Criterion | File |
| --- | --- | --- |
| `#2652.8e8af2a5` | A check that prints 8 MB leaves the hub's heap where it was | `kept-output.test.ts` |
| `#2652.71abd7a1` | A failed run shows the last 2,000 characters it printed | `shown-output.test.ts` |
| `#2652.a3e2a15d` | 3,000 kept runs of 500 paths each retain under 20 MB | `kept-runs.test.ts` |

## What I read

Issue #2652's text; of the design, How runs become one of five verdicts, Numbers version 0 has to hold, How it installs
and Dogfooding, as far as these criteria need them; `AGENTS.md` and `GLOSSARY.md`; and the base commit `0f880034dd`,
as an export with no history. At the base, in parts: `packages/hub/src/` (`gate-runner.ts`, `shown-output.ts`,
`shared-runs.ts`, `plant.ts`, `settle.ts`, `stop-judging.ts`, `stop-reply.ts`, `late-failures.ts`, `approved-spec.ts`,
`hook-replies.ts`, `hookmap.ts`, `runs.ts`, `core.ts`, `server.ts`, `expected-ms.ts`, `parser.ts`),
`packages/supervisor/src/supervisor.ts`, `packages/evidence/src/scrub.ts` and `scrub-worker.ts`,
`packages/checks-command/src/index.ts`, `packages/verdicts/src/engine.ts`, `packages/gate/src/` (`claim.ts`,
`checkouts.ts`, `silencers.ts`), `packages/hub/test/approve-checks.ts` and `hub.ts`, `benchmarks/hub-churn.mjs` and
`scripts/` (`lanes.mjs`, `proof-runs.mjs`, the lints). For conventions: `tests/acceptance/2652/helpers.ts` and its
`tsconfig.json`, `322/helpers.ts`, `322-redraft-a/`, `3466/helpers.ts` and `1832/README.md`. Not `323/helpers.ts`. Two
searches of `docs/` for a send-back's words printed single lines outside those sections; nothing here rests on them.

My session's context already showed commit titles of another checkout of this repository, and titles from its user's
notes. I used none of them.

## The world

`kept-output` and `kept-runs` use `tests/acceptance/2652/helpers.ts`, imported and unchanged: a temp home, the real hub
(`deep hub run`) with Node's inspector, and command checks started through its socket. The hub starts itself again in
place, so `openInspected` connects to the last address it prints, the running hub's.

`shown-output` uses `322/helpers.ts` and `322-redraft-a/world.ts`: a trusted git repository, the real hub, and a Claude
Code session whose hooks go through the real deep-hook. `world.ts` adds the repo's spec: `lint` and four checks that
print. "stop checking lint in repo", said to the box and applied, is your approval, so the stop is held and sent back
(design: How it installs). Each check prints nothing and passes on the base commit, and prints its text and exits 1 once
the session has edited `src/auth.js`, so its failure is the claim's own and never inherited (design: At the claim). The
stop comes after the task's definition has locked and the edit is on the record.

A missing program fails `BLOCKED:`, naming it. A step that didn't happen in its wait fails `BLOCKED:`, or
`INCONCLUSIVE:` with the load when the load is past the cores. Neither passes.

## What each test drives and reads

| ID | Drives | Reads |
| --- | --- | --- |
| `8e8af2a5` | On one hub, 70 command checks that print nothing, three more, then three that print 8 MB each. One test's checks pass, the other's fail | The hub's retained heap before and after the last three: under 64 KB more for each |
| `71abd7a1` | One claim whose four checks fail after printing 100 characters, 2,000, 2,001 and 8 MB. The first and the last print on both streams | The Stop reply: for each run the last 2,000 characters it printed, standard error first, and not the one before them |
| `a3e2a15d` | A hub started on a record of 3,000 kept runs of one check, each with the same 500 paths | A heap snapshot of the core's thread: the retained size of the gate runner's map of records, which must hold all 3,000 runs |

## Wrong programs

The hub's own plant, in a test that requires the scenario to fail with this message:

| Plant | Fails with |
| --- | --- |
| `keeps-output-head` | `prints-2001: the send-back must show the last 2000 characters its run printed, …` |

The planted twins, kept as lines (`twins.json`, `twins/<twin>/lines.json`). This job type-checked them and did not run
them. Where the criterion's main test, its first, should fail on each:

| Twin | What it does | Should fail at |
| --- | --- | --- |
| `keeps-whole-output` | The gate runner keeps a run's whole record and cuts the tail when it is read | `… grew the hub's retained heap by 8.0… MB …: it must grow by under 64.0 KB` |
| `keeps-first-characters` | The gate runner keeps a run's first 2,000 characters | `prints-2001: the send-back must show the last 2000 characters …` |
| `paths-parsed-for-each-run` | Every kept run keeps the paths of its own parse | `the gate runner's map of 3000 kept runs … retains 13… MB, and must retain under 20.00 MB`, over 100 MB |

## Readings I chose

- 1 KB is 10^3 bytes and 1 MB 10^6, as the issue's own sums have them (3,000 runs of 45 KB are 135 MB).
- The hub's retained heap is what V8 holds in every thread after full collections, the least of three readings: the heap
  in use and the memory outside it that heap objects hold, where a text past about 1 MB sits. `settledHeap` in
  `2652/helpers.ts` also takes `arrayBuffers` off. Node counts shared buffers there and nowhere else, and the scrubber's
  two grow by as much as a check prints, so that reading fell by 5.8 MB while the hub still held the 8 MB text.
- Those two buffers grow once to the longest text and serve the next one. V8 counts them in no thread's heap, and this
  test doesn't judge them: about 14 MB after the first 8 MB text.
- The hub keeps its newest 64 runs at hand, and each leaves records of its own: 40 to 110 KB for a check that prints
  nothing on a hub that has run a few. After 70, a new run's records take an old one's place and such a check grows the
  heap by under 6 KB, so the growth read is the output's.
- The growth is the mean of three checks, since the hub now and then runs a piece of itself for the first time: 75 KB,
  once in 28 silent checks. The limit stays 64 KB a check, and text kept by any of the three is over it.
- `outputOf` is read where it is shown: the send-back of a check that failed on its command's exit alone. White space
  between standard error and standard output isn't asserted, since the issue fixes only their order.

## On the base

Both tests of `#2652.8e8af2a5` fail on `0f880034dd`: the hub holds the whole output of its newest 64 runs, once for a
check that passes and twice for one that fails. The holders, read from a heap snapshot of the core's thread:

- The supervisor keeps its newest 64 cleaned runs with their child process, and with it the check's two output
  callbacks. They were made in the scope that holds the run's output (`packages/checks-command/src/index.ts`), and
  keep it.
- The gate runner's record of a failed command keeps the output again as its failure's `stack`.

A right program can meet the criterion as worded: on a copy of the built hub with those two holders let go of, both
tests pass, and a check that prints 8 MB grows the heap by 3 to 7 KB.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/2652-redraft-1223-b/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2652-redraft-1223-b --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

`BASE-RUN.txt` holds each test's last result on the base.
