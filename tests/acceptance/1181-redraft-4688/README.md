# #1181's budget, redrafted blind for #4609: a circuit@1 step judged on each run's idle cores

Written blind at base `8bb1ff2e8` from issue #1181's body, its criterion `#1181.c7d086b8`, issue #4609's body (the
timing rule) and the design. The issue's own test folders were not read.

## What was read

- The issue's body and the criterion; #4609's body.
- `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), `docs/parallel-proof.md` (12a), `AGENTS.md`, `GLOSSARY.md`.
- `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`; imported, never copied),
  `scripts/loads-lint.mjs`, `benchmarks/logic-budgets.mjs` (how the base times logic steps: a long-lived release
  `deep-logic`, `open` then `step`, a busy program less an idle twin), `vitest.config.ts`, `tsconfig.json`.
- `packs/circuit-1.0.0/` (`LAYOUT.md`, `pack.json`, `src/kettle.wat`, `fixtures/kettle.json`): circuit@1's built
  table, `circuit.state@1`, the exports and the memory plan its programs use.
- `crates/deep-logic/src/` (`main.rs`, `lib.rs` `open`/`step`, `first_party.rs`, `circuit.rs` `build`,
  `piece/checks.rs` the link and circuit check, `bake.rs` the step reply) and
  `crates/deep-canvas-sandbox/src/link.rs` (what a relocatable object must hold).
- Other suites' conventions only: `tests/acceptance/190/wat/src/main.rs` (the relocatable object layout),
  `tests/acceptance/3604/` (how a circuit budget was read before), `4291-redraft-4609/`, `1830-redraft-4609/`,
  `262-redraft-1830/`, `4609/plants/counters.mjs`, `1832/README.md` (the line form). Nothing is imported from them.

## Run

```
npx vitest run tests/acceptance/1181-redraft-4688
npx tsc -p tests/acceptance/1181-redraft-4688 --noEmit
```

The file builds `cargo build --locked --release -p deep-logic` itself (honoring `CARGO_TARGET_DIR`) and copies
`target/release/deep-logic` to a temporary folder before it times anything. It runs alone (`lane.json`).

## Files

- `budget.test.ts`: the one tagged test.
- `object.ts`: writes the test's logic programs as relocatable WebAssembly objects (WebAssembly tool conventions'
  Linking.md, as `link.rs` reads them: a `linking` section with a symbol table and segment info, and `reloc.CODE` for
  each call into `lib:circuit@1`). Each program imports its memory as `env.__linear_memory` (32 pages), reads at 0,
  writes at 4096, data at 49,152, assets at 262,144 and keeps circuit@1's state at 1 MiB, the plan the pack's own
  fixture programs use. `init` adds node 0 to 63 and then part 0 to 127 with each part's own builder.
- `grid.ts`: the circuit and an independent nodal solve of it.
- `twins/decides-by-load/lines.json`, `twins.json`, `lane.json`, `tsconfig.json`.

## The circuit

64 nodes (`n`, `s`, `l0` to `l61`) and 128 parts: a 230 V rms, 50 Hz source behind 0.05 ohm (`mains`, n to s), a 63 A
slow fuse (s to l0), 61 feed resistors of 0.02 ohm along the rungs (l0 to l61), a 100 W, 230 V lamp from each rung to
`n` (62), a 2,000 W heater at the far rung, a meter on the source and a 10 m, 2.5 mm² copper wire on the fuse. No
control closes or opens anything, so the closed set is fixed and the fuse, at about 35.6 A, never opens.

## Expected values

- `#1181.c7d086b8`: on a fit reference Mac (the judge's own fingerprint: one of `references`, mains power, Low Power
  Mode off, thermal state nominal) a step of circuit@1's reference library solving this circuit takes under 0.1 ms.
  `judgeLimit({limit: 0.1, runs, fingerprint, loads, idle})` reads PASS.
- Before the timing, as preconditions of the same test, that what is timed is a solve: at step 1 every source, fuse,
  feed, lamp and heater current (`i_rms`) equals `grid.ts`'s nodal solve within 1e-9 relative, the fuse is closed
  (`on` 1), a lamp's `r` is 529 ohm (230² ÷ 100) within 1e-12; the timed solving program's source current is the
  solve's at every call, and its idle twin's is not.

## How it is timed

- Two sessions in one release `deep-logic` process, as `benchmarks/logic-budgets.mjs` does: `busy`, whose step calls
  `solve(s, reads_at, k, 1000)` and copies the source's `i_rms` to its one write `seen`; and `idle`, which builds the
  same 64 nodes and 128 parts at init and copies the same 8 bytes but never calls `solve`. Each publishes one f64, so
  the step reply stays small and the same size for both.
- Warm-up: 2,000 steps of each. Then five runs. A run is five rounds of one `step` call of 10,000 steps on each
  session, the order swapped each round; its reading is (busy's wall time − idle's) ÷ 50,000, in ms a step.
- Each run lasts well over 100 ms: it holds 100,000 logic steps and ten calls whose replies carry 10,000 steps each.
  The 0.1 ms budget alone would be 5 s a run.
- Around each run: `idleMark()` before, `idleSince(mark)` after (the cores' worth left idle, thousandths), and the
  one-minute load at its start and end. Every `judgeLimit` call gives both `loads` and `idle`.

## How the load is pinned

At the top of the test file, before `scripts/benchmark.mjs` is imported (dynamically, inside the test), `os.loadavg`
is replaced by one that reads the core count plus 7.25 and `syncBuiltinESMExports()` is called; `os.cpus()` is left
real, so `idleMark`/`idleSince` read the kernel's per-core counters. The loads given to the judge are read through
that `loadavg`, and the test asserts they are above the cores. A judge that decides by the load reads every run
loaded; one that decides by `idle` does not.

## Verdicts

- FAIL fails the test. BLOCKED fails it.
- PASS passes.
- INCONCLUSIVE on a fit reference Mac with every run's `idle` at 1,000 or more fails the test at its assertion on the
  verdict: the judge read something other than the runs' idle cores (the planted load), or the runs straddle the
  limit.
- INCONCLUSIVE otherwise (a run with under one core idle, or unread) skips with a message starting `INCONCLUSIVE`.
- Off a fit reference Mac the test skips `INCONCLUSIVE` before it builds anything. Whether the machine is fit is asked
  of `judgeLimit` itself: five runs of 0 against the limit, with a load of 0 and a million thousandths of a core idle
  given for each, so only the fingerprint can make it anything but PASS.

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs` so `judgeLimit` takes a run as loaded when its load
at start or end is at or above `cpus().length` (and as unread when `loads` is missing) and never reads `idle`. Its
three `find` lines are the three lines of the idle check, each once in the file; the result passes `node --check`.
Under it the fitness probe still reads PASS (its loads are 0), the planted load makes the five runs INCONCLUSIVE, and
the test fails at `expect(verdict.status ...).toBe('PASS')` on a fit reference Mac with a core idle over every run.

## Readings where the issue leaves a choice

- "Solves ... a step" is read as a logic step whose program calls the library's `solve` once, against the same program
  without the call, as the base's logic budgets are read. circuit@1 eliminates its matrix again only when the closed
  set changes (`LAYOUT.md`, When it solves again); between, a step is its closed forms. This circuit's closed set never
  changes, so the timed step is the steady step. A step on which the closed set changes every time (a switch toggled
  each step) is not timed here; the issue does not ask for it and gives no workload for it.
- The issue gives only the counts; the shape (one source, a fuse, a ladder of feeds and lamps, a heater, a meter and a
  wire) is this draft's.
- The step rate is 1,000 a second, the issue's first fixture's step.

## Left out

The criterion is a measurement only; it has no other clause. Nothing of it is untested beyond the steady-step reading
above. The test reads nothing off a fit reference Mac.
