# #3237's budget criterion, blind redraft for #4688: the keys run and the fast lane, judged on each run's idle cores

Written blind at the base `8bb1ff2e8` (main) for one criterion of issue #3237:

> `#3237.fa012bec` Budgets, on the reference Mac in the local preflight, compared with the merge base: the fast lane's
> time is unchanged, and the keys run of the fixture journey takes under twice the journey's own time. The twice is a
> target, to be measured

#3237's own suite folder was not in the export and was not read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- issue #3237's body and issue #4609's body (the timing rule a judge follows now);
- `docs/technical-design.md`: How we know version 0 works (Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), the fast-lane budget and slow lane lines; `docs/parallel-proof.md` 12a; `AGENTS.md`, `GLOSSARY.md`;
- for surfaces: `packages/checks-journey` (`README.md`, `src/index.ts`'s `runJourney` and `readKeys`, `src/keys.ts`,
  `src/run.ts`'s engine lookup), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`),
  `benchmarks/journeys.mjs` (how a journey is run from `dist/`);
- for shape: `tests/acceptance/3424/` (the fixture shop, the world), `tests/acceptance/37/redraft-ac16-4373-2/`,
  `tests/acceptance/4291-redraft2-merge-base/` and `191/helpers.ts` (the merge base read at run time and exported by
  `git archive`), `tests/acceptance/262-redraft-1830/` (INCONCLUSIVE skips), `tests/acceptance/3551/helpers.mjs` (the
  planted load), `tests/acceptance/1832/README.md` (the line form of a twin), `scripts/wait-ratchet.mjs`.

## How to run

On a reference Mac, with the checkout's `node_modules` (`npm ci`), Playwright's Chromium, git with `origin/main`, cargo
and network or a warm npm cache for the merge base's `npm ci`:

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3237-redraft-4688 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/3237-redraft-4688/tsconfig.json
```

(`npx vitest run tests/acceptance/3237-redraft-4688/` runs the same file.) It runs alone (`lane.json`). Expected wall
time on a reference Mac: about 4 minutes with the merge base's export already prepared, about 10 with a cold one; the
two test timeouts together are 19 minutes.

## What it does

`budget.test.ts` holds two tests, both tagged `#3237.fa012bec`.

1. **The keys run under twice the journey's own time.** It builds this checkout's journey kind and the packages it
   runs with (`npm run build -w …`, the dependency closure of `checks-journey`, `asks`, `env-local`, `evidence`,
   `record` and `supervisor`) and the release `deep-journey-cdp` and `deep-evidence` (`cargo build --locked --release
   -p deep-journey-cdp -p deep-evidence` into the tree's own `target/`, each binary's mtime then set to now so
   `run.ts`'s engine lookup and `evidence`'s `helperPath`, which take the newest of `target/release` and
   `target/debug`, take the release builds; the evidence store's scrubber needs `deep-evidence` when a journey's
   record closes). The merge base's prepared export reruns this cargo step each time, so an export prepared without
   the scrubber gets it. A child process (`rounds.mjs`) opens a
   record, the supervisor and an evidence store and, on each `go` line, runs the fixture journey through `runJourney`
   and then `readKeys` on its run, timing each call's wall, and prints one line. One warm-up round, then five runs of
   one round each; a run's value is the keys run's wall over the journey's wall in that round. Limit 2.
   Every round, warm-up included, must pass the journey by pointer and read every step `reached` by keys.
2. **The fast lane's time unchanged.** The merge base is `git merge-base HEAD origin/main`, exported by `git archive`
   into `target/acceptance-3237-redraft-4688-base/<sha12>/`, installed with `npm ci`, and built as above in its own
   target folder; a `.prepared` mark keeps it for the next run. Two child runners, one per tree, each with its own copy
   of the shop, run the journey alone through `runJourney`. One warm-up round each, then five runs, each three pairs
   alternated (which side goes first flips every pair); a run's value is the checkout's summed wall over the merge
   base's. Limit 1.05.

## The timing rule (#4609)

- Every verdict is `judgeLimit`'s from `scripts/benchmark.mjs`, imported, with `limit`, the five `runs`, the machine's
  `fingerprint()`, `loads` (one `{ start, end }` per run) and `idle` (`idleMark()` before each run, `idleSince(mark)`
  after it).
- **Over 100 ms.** Each run is at least one full browser journey on a stack env-local starts (the keys test: a journey
  and its keys run; the fast-lane test: six journeys), seconds each, never a sub-100 ms call.
- **The load is pinned.** `helpers.ts` replaces `os.loadavg` with one that reads the core count plus 8, and calls
  `module.syncBuiltinESMExports()`, before `scripts/benchmark.mjs` is imported, in the vitest worker whose `judgeLimit`
  decides. `os.cpus()` stays real, so `idleSince` reads the kernel's counters. Every `loads` entry is that planted value.
- **Verdicts.** FAIL fails the test. PASS passes. BLOCKED fails it `BLOCKED`. For INCONCLUSIVE the test asks the judge
  once more with the same runs, the same idle readings and a load of 0 at each run's start and end: where every run
  left a core or more idle and that call reads PASS or FAIL (so the machine is a fit reference Mac and the runs are not
  straddling the limit), the INCONCLUSIVE came from the load alone, and the test fails on `expect(verdict.status)
  .toBe(calm.status)`. Any other INCONCLUSIVE (off a fit reference Mac, a run with under one core idle or unread, or
  five runs straddling the limit) skips with a message starting `INCONCLUSIVE`.
- **Before any work.** Each test asks `judgeLimit` whether this machine can judge now: five runs of 0 against 1, a load
  of 0 and every core idle, with this machine's fingerprint. Anything but PASS skips `INCONCLUSIVE` with its reason. The
  keys test asks it after its warm-up round, so its functional checks run on every machine.

## Wrong program

`twins/decides-by-load/lines.json` (named in `twins.json` for `#3237.fa012bec`) edits `judgeLimit` in
`scripts/benchmark.mjs`: the three lines that read `idle` become four that read `loads`, so a run whose load at its
start or end is at or above `cpus().length` is loaded, and `idle` decides nothing. Its `find` matches once at the base,
and the edited file passes `node --check`. Under it, on a fit reference Mac with every run leaving a core idle, the
planted load makes the verdict INCONCLUSIVE while the calm call reads PASS (or FAIL), so both tests fail at their own
`expect` on the verdict. Off a fit reference Mac both tests skip under the twin as they do on the change.

At a merge base with no keys run, the keys test fails at its warm-up round on `the checkout records a keys run of its
passed fixture journey`, with the runner's error `no keys run is recorded for the journey .deepbuild/journeys/checkout.yaml: the
journey kind … has no readKeys`, on any machine.

## Expected values

| Test | Value per run | Limit | Expected |
|---|---|---|---|
| keys run | keys run wall / journey wall, one round | 2 | PASS on a fit reference Mac; every step of the button shop `reached` |
| fast lane | checkout journey walls / merge-base journey walls, three alternated pairs | 1.05 | PASS on a fit reference Mac |

## Readings where the issue leaves a choice

- **"The journey's own time"** is the wall of `runJourney` for the fixture journey, from the call to its return, stack
  start and teardown included; the keys run's time is the wall of `readKeys` on that run, which starts its own stack
  from the same checkout. Both sides count the same parts. `KeysReading` carries no timing of its own, so nothing
  finer is read.
- **"The fixture journey"** is a shop whose Pay is a `button` (the issue's second criterion), with three steps: open
  the cart, click Pay in the Actions region, expect the order status. It lives in `fixtures/shop/`.
- **"The fast lane's time"**: the design's fast lane runs the checks a stop waits for; the issue puts the keys run in
  the slow lane. So the fast lane's part of a journey check is `runJourney` alone, and "unchanged" is read as within 5%
  of the merge base's (1.05, the judge's own smallest margin). A change that ran the keys walk inside `runJourney`
  would read about 2 and FAIL.
- **"Compared with the merge base"**: as `tests/acceptance/4291-redraft2-merge-base/`, `git merge-base HEAD
  origin/main` at run time, built the same way as the checkout, both run in one test after one warm-up. On main itself
  the merge base is HEAD, and the fast-lane test then times a tree against itself.
- **Both sides run from `dist/`** in a child Node process, as `benchmarks/journeys.mjs` does, so the checkout and the
  merge base run the same way; that is why the test builds the checkout's packages too, so its `dist/` is its source.

## What this suite does not prove

- **"In the local preflight" and the budget window.** Section 12a says a reference-Mac budget is proven by the budget
  window's task in `benchmarks/budgets.json`. This folder adds no task there (it may not edit outside itself); it is a
  timed test only, and the window's record would list this criterion as unmeasured until a task names it.
- **The fast lane as the gate runs it.** The journey kind isn't in the hub's kind table at the base
  (`packages/checks-journey/README.md`), so no gate lane runs a journey. The test times `runJourney`, the call a
  fast-lane journey check would make, not a gate's lane.
- **"The twice is a target, to be measured."** The test judges the ratio against 2; it records the five ratios in its
  output line, but nothing writes them to a budget file.
