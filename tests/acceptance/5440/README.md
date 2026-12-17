# Acceptance tests for #5440: a speed stated as an absolute duration is judged against its limit

Issue #5440. Written first, blind, by a job that never saw an implementation. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Read: the issue's body (Scope, three criteria, Proof, Depends on); `AGENTS.md`; the design's How runs become one of five
verdicts (Speed claims name their baseline), Numbers version 0 has to hold, and How we know version 0 works (Criteria in
a checked shape, Wrong programs, Dogfooding). The base is `b1666359ca`, where these were read for surfaces and
conventions only: `packages/checks-numbers` (`checkSpeed`, `Side`, `SpeedResult`, its own `test/speed.test.ts` for how a
clock is controlled), `packages/hub/src/speed.ts` (`STATED`, `runSpeed`, the timing check file's fields),
`packages/verdicts/src/engine.ts` (how a timing report becomes INVALID or INCONCLUSIVE), and the suites of #1863 (its
world and `claimed`, reused here), #87 (`numbers/speed.test.ts`) and #1832 (the twin line form).

## How to run

```sh
export PATH="$HOME/.nvm/versions/node/v24.22.0/bin:$PATH"
npx vitest run tests/acceptance/5440/limit.test.ts tests/acceptance/5440/units.test.ts
npx vitest run tests/acceptance/5440/hub --no-file-parallelism
npx tsc -p tests/acceptance/5440/tsconfig.json
```

`limit.test.ts` and `units.test.ts` are pure Node on a controlled clock: no build, no wait, well under a second.
`hub/hub.test.ts` needs `npm run build --workspaces` and `target/debug/deep-hook`; it reuses #1863's helpers (#322's
world and hub under `/tmp/dh322-*`, #965's session with its own `deep mcp`, #1537's readers), starts one hub per test and
stops every process by PID. `hub/lane.json` runs that folder alone and timed (it judges durations by the wall clock); it
sets its own test deadline with `vi.setConfig`, since the proof lanes keep vitest's 5 s default.

## The surface under test

- **`checkSpeed` of `@deepbuild/checks-numbers`**, through its public entry (`packages/checks-numbers/src/index.ts`),
  on a stated speed `"<limit> at batch 8"` with a timing check naming a pinned library release as baseline, the same
  toolchain and machine on both sides, caches flushed, five repeats a side. The clock is `performance.now`, controlled
  (helpers.ts `judge`): a side's `work` sets the next reading to that repeat's sample, and each reading after it reads
  0 again, so every repeat measures exactly its sample. Samples are given in µs.
- **Through the hub** (AC3): a claim made through `deep_claim` whose final message states `<limit> at batch 8 (timing
  check .deepbuild/timing/speed.json)`, in plain words as #1863 cites one. The timing check is #1863's file shape:
  `repeats`, `machine`, `toolchain` `{baseline, change}`, an optional `baseline`, and the four commands, here
  `sh bench.sh warmup|flush|work|report`. `bench.sh` reads `bench.env`: `DELAY` (the work step's `sleep`), `FLUSH`
  (the flush step's exit code) and `MACHINE` (what `report` says it ran on). The verdict is read back with
  `events.read` as #1863 does; the last verdict of the task after the claim is the one judged.

## Criteria to tests

| ID | Criterion (short) | Test file | What the test does |
|---|---|---|---|
| AC1 `#5440.7f9370b2` | 40 µs limit: five 31.25 µs samples pass, five 62.5 µs fail naming the claim, a series at and above the limit stays uncounted | `limit.test.ts` | `40 µs at batch 8` over five change samples of 31.25 µs is `passed` (timing `counts`, no failure); over five of 62.5 µs is `failed` with the claim's words in the failure; four series mixing 31.25, 40 and 62.5 µs are each `uncounted`, not INVALID, with no failure. The baseline side runs the same samples, so a ratio would read 1× |
| AC2 `#5440.83cea847` | 40000 ns, 40 µs, 40 μs, 40 us, 0.04 ms, 0.00004 s give the same decision; a multiplier still compares both sides | `units.test.ts` | each spelling (micro sign U+00B5 and Greek mu U+03BC both) gives `passed` on 31.25 µs, `failed` naming itself on 62.5 µs, `uncounted` on four at 31.25 and one at 62.5, and the same result as `40000 ns` on five samples at exactly 40 µs; `2× faster` with the same 31.25 µs change side is `passed` against a 125 µs baseline and `failed` against a 31.25 µs one |
| AC3 `#5440.80318dd8` | through the hub a cited absolute duration reaches this decision; missing baseline, invalid cache state, other machine keep their outcomes | `hub/hub.test.ts` | five claims, one hub each: `20 s at batch 8` over a work step that only starts a process is PASS; `100 ms at batch 8` over a 2 s work step is FAIL naming `100 ms at batch 8`; with `20 s at batch 8`, a baseline library `fastspin` with no release is INVALID naming it, a flush step exiting 1 with no warm caches declared is INVALID naming the flush, and a change side reporting `fixture-machine-2` is INCONCLUSIVE naming it |

Each test name starts with its ID, `#5440.<first 8 hex of SHA-256 of the criterion text, trimmed, white space
collapsed>`, as `scripts/proof-change.mjs` computes it (checked against the issue's body).

## Fixtures and their numbers

- 31.25 µs and 62.5 µs are the issue's; both are exact in binary, and 40 µs, read as 0.04 ms, is the double every
  spelling converts to, so no sample sits a rounding error from the limit.
- The straddling series: `[40, 40, 40, 62.5, 62.5]`, `[40, 62.5, 62.5, 62.5, 62.5]`, `[31.25 ×4, 62.5]`,
  `[31.25, 62.5, 40, 62.5, 31.25]` µs. In each, a sample at or under the limit keeps a FAIL from being justified and one
  above it keeps a PASS from being justified.
- The multiplier: 125 / 31.25 is 4× (passes 2×); 31.25 / 31.25 is 1× (misses 2× by far more than any margin).
- The hub: "a limit suitable for process startup" is 20 s, over a work step of `sleep 0` started by the supervisor; the
  missed limit is 100 ms over `sleep 2`, a factor of 20 no load spread can close. Toolchain `sh-1`/`none-1`/`sleep-1`,
  machine `fixture-machine-1` on both sides unless the test changes `MACHINE` on the change side.

## Wrong programs

The base already holds f4f568a016, which reads a duration in `checkSpeed`, and the hub's `STATED` reads durations, so the
controlled-clock tests pass on the base (BASE-FAILURE.txt) and the hub tests are expected to. Each criterion is proven
by planted twins, kept as lines (`twins/<name>/lines.json`, tests/acceptance/1832/README.md), listed in `twins.json`:

| Twin | What it plants | Fails |
|---|---|---|
| `duration-unread` | `checkSpeed` reads the duration's number and unit from swapped groups, so its limit is NaN and the claim is INVALID for want of a speedup: the base the issue describes | AC1 pass, fail and straddling tests; AC2 spellings test; AC3 PASS and FAIL tests (INVALID), the cache test (INVALID naming the wrong reason), the machine test (INVALID, not INCONCLUSIVE) |
| `straddle-passes` | a duration passes when some repeat is within the limit, not every one | AC1 straddling test; AC2 spellings test |
| `micro-greek-unread` | the unit table drops `μs` (Greek mu), so `40 μs` is INVALID | AC2 spellings test |
| `factor-change-only` | a multiplier is compared with the change side's durations alone | AC2 multiplier test |
| `hub-skips-durations` | the hub's `STATED` reads only `<n>× faster`, so an absolute duration is never judged | AC3 FAIL test (PASS) |
| `duration-skips-sides` | for a duration, `checkSpeed` skips the unresolved baseline, the unflushed caches and the toolchain and machine check | AC3 baseline, cache and machine tests (PASS) |

Each twin was type-checked under its package's tsconfig. The four `checkSpeed` twins were run against the two
controlled-clock files in a scratch copy on this Mac, with the failures above, each at an `expect`. The two hub twins and
`duration-unread` on the hub file were not run here.

## Readings where the issue leaves a choice

- **"Uncounted"** is `checkSpeed`'s `uncounted` outcome whose timing report isn't INVALID: the series is valid, only
  undecided.
- **"Naming the claim"** is the stated words, `40 µs at batch 8` (or the spelling under test), in the failure.
- **"The same decision"** for samples exactly at 40 µs: the issue doesn't say whether those pass, so the test asks only
  that every spelling decides them as `40000 ns` does.
- **The baseline side** of a duration claim still runs (the timing check has two sides); its samples equal the change
  side's in AC1 and AC2, so they can't decide a duration.
- **Missing baseline** is #87's library with no pinned release, since the hub's default baseline is the merge base.
  **Invalid cache state** is a flush step that fails on every repeat with no warm caches declared. **A different
  machine** is a change side whose report names another machine than the check. Their outcomes are the ones the base
  gives (INVALID, INVALID, INCONCLUSIVE), each naming its reason.
- **The measurement boundary** is the work step as the hub runs it, process start included, which the 20 s limit leaves
  room for.

## Not tested (no criterion asks)

The INVALID paths for non-finite or zero samples and too few repeats (#5439's), a library baseline with a release
through the hub, and the budget of the speed check.

## Files

`helpers.ts`, `limit.test.ts` (AC1), `units.test.ts` (AC2), `hub/hub.test.ts` and `hub/lane.json` (AC3), `twins.json`,
`twins/*/lines.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
