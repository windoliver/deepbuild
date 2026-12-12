# #1255's forty-mover budget, drafted blind for #4609: `conflicts` timed on each run's idle cores

Drafted blind at base `8bb1ff2e8` for criterion `#1255.a22f4ff6`: "Forty movers over two hours: `conflicts` over the
whole span runs in under 20 ms on the reference Mac, and its result is equal on macOS, Linux and in headless Chrome by
state hash". Only the measured clause is tested here (the job's scope); see "Left out".

## What was read

The job's inputs: issue #1255's body, issue #4609's body (the rule a timing judge follows), the criterion text. In the
export: `AGENTS.md`; `docs/technical-design.md` and `docs/parallel-proof.md` (the sections the job names);
`scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`: imported, never copied);
`scripts/separation-pack.mjs` and `packs/separation-1.0.0/` (`LAYOUT.md`, `pack.json`: the state layout, the exports'
signatures, how the pack's fixture programs are written); `crates/deep-logic/src/` (`separation.rs`, `live.rs`'s
`view`/`frame` and `eval_ns`, `lib.rs`'s `playback`, `budget.rs`'s fuel cap and step ceilings, `piece/checks.rs`);
`benchmarks/logic.mjs`, `benchmarks/logic-budgets.mjs`; other suites' conventions (`190/helpers.ts`,
`416/interfaces/wat.ts`, `1181/ac09-budget.test.ts`, `4291-redraft-4609/`, `262-redraft-1830/`,
`1832/README.md` "The line form"). No suite of #1255 was read; nothing is imported from another suite.

## Run

```
npx vitest run tests/acceptance/1255-redraft-4688
npx tsc -p tests/acceptance/1255-redraft-4688 --noEmit
```

`lane.json` runs the one file alone, timed. The file builds, before its test:

- `cargo build --locked --release -p deep-logic --bin deep-logic`, copied out of `target/release/`: the release build the
  base's own logic benchmarks time (`benchmarks/logic.mjs`).
- The assembler `scripts/separation-pack.mjs` names for separation@1's programs, `tests/acceptance/416/interfaces/wat`
  (`--program` makes a relocatable object), built from the system temporary folder into
  `target/acceptance-1255-redraft-4688-wat`, as `416/interfaces/wat.ts` builds it. Only its binary is run; no file of
  that suite is imported. It is not timed.

## The surface and the workload

The scene (`scene.ts`), worked by hand from straight lines: 20 pairs, each the pack's own crossing (an east mover at
200 m/s and a north mover at 150 m/s, closest 1,200 m at 153.6 s of the pair's clock), pair k shifted 180 k s later and
flown at its own level, 3,000 + 1,000 k m, so pairs are 1,000 m apart vertically against the 300 m minimum. Forty movers,
each from t = 0 to 7,200 s (two hours) over a route of four fixes. Minima 5,556 m lateral, 300 m vertical, no rows.
`conflicts(0, 7200)` must find exactly 20 windows, window k pair (2k, 2k + 1), from 153.6 + 180 k − h to
153.6 + 180 k + h s, h = √(5,556² − 1,200²) ÷ 250 = 21.6997 s, the table's minimum, row −1.

Two logic items, each a program assembled from WebAssembly text in the pack's own program shape (state at 1 MiB, the
table as asset 0 at `assets_at + 4`, separation.state@1's head copied over the write region after each step), linking
the first-party pack's reference library (read from `deep-logic`'s `first_party`), budget fuel 10,000,000 (the cap):

- `busy`: init adds the forty movers; each step calls `conflicts(s, 0, 7200)`, then copies the head.
- `idle`: the same init; each step only copies the head.

First, untimed, `playback` of the busy piece's step 0 must show every mover flown over 4 fixes and the 20 analytic
windows (pairs, minimum and row exact; ends within 1e-3 s), so what is timed is the real solve.

Then the timing, as #1181's step budget does it: one long-lived `deep-logic` per piece, `view` opened with a 120 s
span, and one-step `frame`s (seek (k + 0.5) ÷ 60 s), whose `eval_ns` is that step's CPU time in the logic module. A
round is one busy frame then one idle frame; 100 rounds warm up; each of five runs is 400 rounds. A run's reading is
the median busy `eval_ns` less the median idle `eval_ns`, in ms: the time of one `conflicts` over the whole span, the
step's own entry, copy and frame work left out. A frame that trapped fails the test; a run with fewer than 200
one-step frames of either piece fails the test.

**Each run lasts well over 100 ms**: it is 800 frame round trips through two processes' pipes, each with its step, its
array hashes and its JSON reply, and 400 `conflicts` calls. `idleMark()` is taken just before a run's first frame and
`idleSince(mark)` just after its last, so `idle` spans the whole run. If a run were under 100 ms its `idle` would be
null and the verdict INCONCLUSIVE (a skip), never a pass.

## Judged

`judgeLimit({ limit: 20, runs, fingerprint: fingerprint(), loads, idle })`, `loads` the one-minute load read at each
run's start and end, `idle` one reading per run.

**The load is pinned**: at the top of the test file, before `scripts/benchmark.mjs` is imported, `os.loadavg` (the
CommonJS object) is replaced by one answering this machine's core count + 8, and `syncBuiltinESMExports()` carries it to
every ES import of `loadavg`, the judge's module included. `os.cpus()` is untouched, so the cores' ticks `idleSince`
reads stay real. Every `loads` entry passed is the planted reading. Restored in `afterAll`.

Outcomes:

- FAIL or BLOCKED fails the test.
- PASS passes.
- When every run left one core or more idle (`idle >= 1000`), the same five runs are also given to `judgeLimit` with a
  fit reference Mac's fingerprint (`references[0]`, mains, Low Power Mode off, nominal heat) beside the planted loads.
  INCONCLUSIVE there fails the test: on these readings only a judge that reads the load can say INCONCLUSIVE. This is
  what makes the twin fail on any machine, not only a reference Mac.
- INCONCLUSIVE on this machine: a call `judgeLimit({ limit: 1, runs: [0 ×5], fingerprint: fingerprint(), loads, idle:
  [1000 ×5] })` asks whether this machine is a fit reference Mac (PASS). If it is and every run's `idle` was >= 1000,
  the test fails (the judge read the load). Otherwise it skips with a message starting `INCONCLUSIVE`.

Every `judgeLimit` call gives `loads` and `idle`.

## Expected values

| Criterion | Test | Expected |
|---|---|---|
| `#1255.a22f4ff6` | `budget.test.ts` › "#1255.a22f4ff6 forty movers over two hours: conflicts over the whole span runs in under 20 ms on the reference Mac" | 20 windows as above; five runs each ≤ 20 ms → PASS on a fit reference Mac |

## Wrong program

`twins/decides-by-load/lines.json` (line form), named for the criterion in `twins.json`: in `scripts/benchmark.mjs`'s
`judgeLimit` the three lines that read `idle` (unread → INCONCLUSIVE; a run under 1,000 thousandths → loaded) become
three that read `loads` instead (unread → INCONCLUSIVE; a run whose load at start or end is >= `cpus().length` →
loaded), `idle` ignored. The `find` matches one place in the export's file and the result passes `node --check`. Under
it the planted load makes every run "loaded", so the fit-Mac call reads INCONCLUSIVE and the test fails at that
`expect` on the verdict (when every run left a core idle; on a machine so busy that a run left under one core idle the
test skips under both judges).

## Readings where the issue leaves a choice

- **"Forty movers over two hours"** gives no route length, speeds or conflict count. Four fixes a route (the layout
  allows 2 to 8) and 20 windows (under the state's 64 written) are this draft's choice; no workload floor is invented.
  Four fixes keep one call well inside the 10,000,000 fuel cap a step may use; a call that ran past it would trap and
  fail the test, naming the trap.
- **"Runs in under 20 ms"** is read as the CPU time of one `conflicts` call inside a step on the app's engine
  (wasmtime, the release `deep-logic`), as `eval_ns` reports it, less the same step without the call. Not wall time of a
  process, which would count the check and compile.
- **The windows' ends to 1e-3 s**, not the 1e-6 s criterion 1 asks: here they only show that what is timed is the
  solve; criterion 1's precision is its own test's.

## Left out

- "its result is equal on macOS, Linux and in headless Chrome by state hash": an equality across platforms, not a
  measurement on the reference Mac, outside this job's scope. Not tested here.
- The other six criteria of #1255.
