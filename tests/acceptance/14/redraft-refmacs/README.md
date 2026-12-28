# #14 budgets: blind redraft with the reference-Mac gate read from the checkout

`budgets.test.ts` runs in place of `../budgets.test.ts`. It carries every test of that first draft unchanged in
scenario, budget and message; the one change is its reference-Mac gate, which reads
`crates/deep-show/reference-macs.json` as the checkout holds it and matches `sysctl -n hw.model` against it (as
`tests/acceptance/2033/helpers.ts` `notReference()` does) instead of the first draft's hard-coded Mac15,7 / Mac15,12
list. Everything else comes from `../helpers.ts` (not edited).

Base: `8d10937f7d6f15f519e9014a5f61a39f418c4226` (origin/main).

## What I read

- Issue #14's body only: criteria `#14.2094ad3f` (5,000 events a second or more) and `#14.5cc639cf` (append p95
  under 2 ms; 1 million events replayed in under 60 s; working memory under 100 MB).
- `docs/technical-design.md`: the sections `node scripts/design-section.mjs --issue 14` names, "Every task carries its
  own budgets" (five runs after warm-up; PASS all within, FAIL all over by more than the margin, the larger of 5% and
  the runs' spread; else INCONCLUSIVE), "The reference Macs" (a timing budget counts only on one of those machines,
  on mains, Low Power Mode off, thermal state nominal; anywhere else INCONCLUSIVE), Dogfooding. `AGENTS.md`.
- At the base: `../budgets.test.ts`, `../helpers.ts`, `crates/deep-show/reference-macs.json`,
  `tests/acceptance/2033/helpers.ts`, `packages/record/src/index.ts` (for the twins), `scripts/lanes-lists.mjs`,
  `scripts/proof-runs.mjs` (twin lines).

## Run

```sh
npx vitest run tests/acceptance/14/redraft-refmacs/                     # 100,000-event replay under 6 s
DEEP_RECORD_FULL=1 npx vitest run tests/acceptance/14/redraft-refmacs/  # the issue's 1 million under 60 s
npx tsc -p tests/acceptance/14/redraft-refmacs --noEmit
```

It runs alone (`lane.json`, timed). Off a reference Mac, on battery, with Low Power Mode on or unknown, with a
thermal warning, or when the list can't be read, each test skips with `INCONCLUSIVE (reading only): <reason>`; it
never passes by skipping.

## Tests

- `#14.2094ad3f AC4 20,000 stream events, fired 200 at a time, append at 5,000/s or more on a reference Mac`: a
  4,000-event warm-up, then five runs of 4,000 `tool.after` appends 200 at a time; judged on events per second against
  5,000 (higher is better).
- `#14.5cc639cf AC17 an awaited stream append takes under 2 ms at p95`: a 2,000-append warm-up, then five runs of
  2,000 awaited appends; judged on each run's p95 against 2 ms.
- `#14.5cc639cf AC17 replaying 100,000 events rebuilds every projection in under 6 s, with working memory under
  100 MB (...)`: 50 sessions' events, then `rebuild()` timed once against 6 s (60 s with `DEEP_RECORD_FULL=1`);
  resident-set growth must stay under 100 MB.

## Wrong programs (`../twins.json`, folders under `../twins/`)

Kept at the suite's top, where `scripts/proof-runs.mjs` reads a suite's twins.

- `record-append-spins-3-ms`: every append spins 3 ms before it queues, at most about 333 appends a second and a p95
  of 3 ms or more. Fails the AC4 test and the append-p95 test.
- `record-replay-spins-per-event`: the replay spins 0.2 ms per event, about 20 s for 100,000. Fails the replay test.
