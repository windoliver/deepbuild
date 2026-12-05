# #3604 budget, blind redraft under #4609's timing rule

One criterion of #3604 (`circuit@2`), redrafted blind so its budget is judged by each run's idle cores (#4609):

- **`#3604.8683c04d`**: "Budget, a proposal until measured on the reference Mac in the local preflight: a circuit of 64
  nodes and 128 parts with 8 breakers, 2 RCDs, 4 changeovers and a transformer solves in under 0.1 ms a step."

## What was read

The issue bodies of #3604, #4609 and #1181; `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong
programs, Failing on an assertion, Criteria to tests), `docs/parallel-proof.md` (12a), `AGENTS.md`, `GLOSSARY.md`;
`packs/circuit-2.0.0/LAYOUT.md` and `pack.json`, `scripts/circuit2-pack.mjs` (the program memory map the pack's own
fixtures use), `crates/deep-logic` (`main.rs`, `lib.rs`'s `view` and `frame`, `live.rs`, `links.rs`, `budget.rs`,
`piece/checks.rs`), `crates/deep-canvas-sandbox/src/link.rs` (what a relocatable program object must hold),
`scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `benchmarks/logic-budgets.mjs`,
`benchmarks/canvas.mjs`'s `release`, and other suites' conventions (`1181`, `190`, `416/interfaces`, `66`,
`4291-redraft-4609`, `1832`'s line form). Nothing is imported from another suite.

## Run

```
npx vitest run tests/acceptance/3604-redraft-4688/
```

It builds `cargo build --locked --release -p deep-logic --bin deep-logic` (release only: no timed debug build,
parallel proof 12a) and copies `target/release/deep-logic` to a temporary folder, so a rebuild during the run can't swap
it. Lane: `alone`, one timed file, `budget.test.ts`. Wall time: the release build (minutes when cold, seconds when
warm) plus well under a minute of frames; the test's bound is 16 minutes.

## The surface

- The board (`board.ts`, `BOARD`): 64 nodes and 128 parts on the 230 V, 50 Hz mains with no internal resistance, 1,000
  steps a second. Eight B16 breakers from `live` to `c0` … `c7`; two 30 mA RCDs on `c0` and `c1`, each feeding two
  60 W lamps; four changeovers on `c2` on one input (`stair`, a slider with no entries, so every way is at `a`) wired as
  a hall with three switches (top, two middles crossing the straps, bottom) feeding a 60 W lamp; a transformer with
  `turns: [115, 6]` on `c3` feeding a 6 W, 12 V bell; and on `c4` … `c7` four ladders of 11, 11, 11 and 10 nodes, each
  rung a 0.05 Ω resistor and a 100 W load, with 50 W heaters on the first 20 ladder nodes. 22 + 86 + 20 = 128 parts;
  2 + 8 + 4 + 5 + 2 + 43 = 64 nodes.
- Two programs (`board.ts`, `program`), each a relocatable WebAssembly object written byte by byte (the layout
  `crates/deep-canvas-sandbox/src/link.rs` links: an `env.__linear_memory` import, `lib:circuit@2` function imports, a
  `linking` section with an undefined function symbol per import, and `reloc.CODE` with an R_WASM_FUNCTION_INDEX_LEB per
  call), in `scripts/circuit2-pack.mjs`'s memory map: reads at 0, writes at 4096, 8 bytes of data at 49152, assets at
  262144, the state at 1 MiB, 32 pages. `init` adds every node, then every part with its kind's builder. The **solving**
  program's `step` calls `solve(s, 0, k, 1000)` and copies the state's 13,312-byte head over the write region; its
  **idle** twin has the same imports, `init`, writes and copy, and no `solve`. Each links the first-party pack's one
  library that implements `circuit@2`, as `first_party` lists it.
- Before anything is timed, the solving board is shown to be solved (`playback` of 3 steps, steps 0 and 2): the stair
  lamp and the RCD lamps carry 60 ÷ 230 = 0.26087 A, `rcd0`'s live pole 0.52174 A, the bell and the transformer's
  secondary 0.5 A, its primary 0.5 × 6 ÷ 115 = 0.026087 A (each within 1e-9 relative), both residuals 0 within 1e-9 A,
  the source's current the sum of the eight breakers' (1e-9 relative), each breaker under 16 A, the source's power the
  sum of every other part's (1e-6 relative, over 1,000 W), every breaker and RCD closed and every changeover at `a`;
  and `judge` passes `circuit.kcl`, `circuit.power`, `circuit.breaker` and `circuit.rcd`. A program that skips the solve
  fails here, so what is timed is a solve.

## How a step is timed

Two release `deep-logic` processes each open a live `view` (span 600 s) of one board. A round is one `frame` of each,
seeking 10 steps further; a frame's `eval_ns` is the CPU time the logic module spent stepping, so a frame gives
`eval_ns ÷ steps` ms a step. After 100 warm-up rounds, each of five runs takes rounds until it has at least 50 and has
lasted 500 ms (at most 600). A run's reading is the median solving frame's ms a step less the median idle frame's, so
the module's own per-step work (the head copy, recording the arrays, the kind-rule bookkeeping) is left out and the
library's `solve` is what remains. **Each run lasts over 100 ms**: at least 500 ms of frames by construction, so
`idleSince` reads it.

## How it is judged (#4609)

- Each run's `idle` is `idleMark()` before it and `idleSince(mark)` after it (real `os.cpus()` ticks); its `loads` entry
  is the one-minute load read at its start and end.
- **The load is pinned above the cores.** Before `scripts/benchmark.mjs` is imported, the test sets `os.loadavg` (the
  CommonJS `node:os` object) to return 2 × cores + 1 and calls `module.syncBuiltinESMExports()`, so the judge's module,
  and the test's own load readings, read that planted load; `os.cpus()` stays real. It is put back after the file.
- `judgeLimit({ limit: 0.1, runs, fingerprint: fingerprint(), loads, idle })` decides. PASS passes; FAIL fails.
- Whether the machine can judge is asked of the judge itself: `judgeLimit` on five runs of 0 against a limit of 1, the
  same fingerprint, `idle` of 1,000 each and loads of 0 at start and end. PASS there is a fit reference Mac.
- INCONCLUSIVE on a fit reference Mac with every run's `idle` at 1,000 or more is a failure (only a judge that read the
  load gives it). INCONCLUSIVE otherwise (not a reference Mac, a run with under a core idle, unread cores) is a skip
  whose message starts `INCONCLUSIVE`. Any other verdict fails.

## Expected values

| Criterion | Expected |
|---|---|
| `#3604.8683c04d` | five runs of a 64-node, 128-part step (8 breakers, 2 RCDs, 4 changeovers, a transformer), each under 0.1 ms: PASS on a fit reference Mac |

## The wrong program (twin)

`twins/decides-by-load/lines.json` replaces `judgeLimit`'s three `idle` lines in `scripts/benchmark.mjs` with a check
of `loads`: a run whose one-minute load at its start or end is at or above `cpus().length` is loaded, and `idle` is
ignored. With the load planted above the cores, that judge reads the deciding call INCONCLUSIVE, while the fitness
question (loads of 0) still reads PASS on a fit reference Mac, so the test fails at its last `expect` on the verdict.

## Readings where the issue leaves a choice

- **"Solves a step"** is read as the library's `solve` call at each step of a steady board, as the library runs it:
  per `LAYOUT.md` it solves the network again only when the closed set or a set value changes, and otherwise brings
  each part's instantaneous values, each breaker's heat and each RCD's count on a step. No input changes during the
  timed runs, so the full nodal elimination runs at step 0 (inside the warm-up), not in every timed step.
- **The board's shape** (which parts, how many of each kind beyond the criterion's counts) is this suite's own.
- **The idle twin** subtracts the logic module's own per-step cost; the reading is the solve's cost, not the frame's.
- **The fitness question** passes loads of 0, not the planted load: asked with the planted load, a load-reading judge
  would read every machine unfit and the twin would skip instead of failing.

## What this suite does not prove

- A step at which the closed set changes (a breaker or RCD opening, a changeover moving), which re-solves the network,
  is not timed; the runs time steady steps.
- The twin fails only on a fit reference Mac with every run's `idle` at a core or more; elsewhere both the change and
  the twin skip as INCONCLUSIVE.
- The relocatable objects are written by this suite's own encoder (`board.ts`), not by an assembler; they were not run
  while drafting (the job builds and runs nothing).
