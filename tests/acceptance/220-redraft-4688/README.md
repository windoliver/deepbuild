# Blind redraft for #4688 of #220's budget criterion

Written blind from issue #220's body, issue #4609's body (the timing rule), the criterion below, and, at main
`98d8c9d0e`: `docs/technical-design.md` (How we know version 0 works, Numbers version 0 has to hold),
`docs/parallel-proof.md` 12a, `AGENTS.md`, `GLOSSARY.md`, and source code for surfaces only:
`packages/jobs/typeset/` (the plug-in, its tool `tool/typeset.mjs`, its fixtures), `crates/deep-typeset/`,
`scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `scripts/loads-lint.mjs`,
`scripts/wait-ratchet.mjs`, `scripts/lanes.mjs`, and other suites' layout (`tests/acceptance/1832/README.md`, the line
form; `twins.json` and `lane.json` files; vitest suites' `tsconfig.json`). No other suite's tests for #220 were read.

## The criterion

`#220.e4f3b85e`: "Budgets, on the reference Mac in the local preflight: a 40-glyph formula typesets in under 50 ms
warm and 1 s cold, and its SVG is under 64 KB"

## Run

```sh
npx vitest run tests/acceptance/220-redraft-4688
```

macOS, with the checkout's `node_modules`. It uses the committed `packages/jobs/typeset/tool/typeset.wasm` and the
fonts beside it, as the job tool runs them; nothing is built. About 10 to 30 s on a reference Mac, most of it the cold
runs; off a reference Mac both timings skip as INCONCLUSIVE after a few seconds. The folder runs alone and its file is
timed (`lane.json`).

## Tests (both in `budgets.test.ts`)

| Test | What it proves | Expected |
|---|---|---|
| `#220.e4f3b85e a 40-glyph formula typesets in under 50 ms warm, and its SVG is under 64 KB` | The formula's SVG size (on every machine), then the warm time | probe `glyphs` 40, no issue; SVG under 64,000 bytes, no `<text>`, no `<use>`; `judgeLimit` PASS at 50 ms |
| `#220.e4f3b85e a 40-glyph formula typesets in under 1 s cold, as a fresh run of the job tool` | The cold time | each run's output is the same 40-glyph SVG; `judgeLimit` PASS at 1000 ms |

The formula is the quadratic formula's two roots and Vieta's sum, 40 glyphs as the tool's probe counts them (one per
glyph drawn; rules such as fraction bars are not glyphs):

`x_{1} = \frac{-b + \sqrt{b^{2} - 4 a c}}{2 a}, \quad x_{2} = \frac{-b - \sqrt{b^{2} - 4 a c}}{2 a}, \quad x_{1} + x_{2} = -\frac{b}{a}`

Every formula the tests set is checked to be exactly 40 glyphs with no issue, or the test fails.

## Readings where the issue leaves a choice

- **Warm**: the tool's module already loaded with its fonts in the process, and a formula that process has not set
  before. `tool/typeset.mjs` says that imported, `typeset(params)` answers in the same process, "so a second formula
  is set warm". Typst memoizes, so repeating one source would time a cache hit: each warm typeset is a variant of the
  formula with its letters `a`, `b`, `c` changed to three other letters (same 40 glyphs), never set before in the run.
  Timed in the vitest worker's process around each `typeset()` call.
- **Cold**: one job as the job API runs the tool: a fresh `node typeset.mjs` with the request `{params, inputs}` on
  stdin, from spawn to exit, Node's start, the WebAssembly compile and font load included. `NODE_OPTIONS` is unset for
  it.
- **64 KB**: read as under 64,000 bytes of the SVG's UTF-8, which holds under either reading of KB. The size is the
  same bytes on every machine, so it is asserted on every machine, before the warm timing.
- **Size and timing in one test**: the size is asserted in the warm test rather than a test of its own, because every
  tagged test here must fail on the wrong program, which only touches the timing judge.

## Timing rule (#4609)

- Each timing is five runs after a warm-up run, judged by `judgeLimit` from `scripts/benchmark.mjs` (imported, never
  copied) with `limit`, `runs`, `fingerprint`, `loads` and `idle`.
- **Runs over 100 ms**: a warm run is the mean of R fresh formulas, R chosen from five probe typesets so a run lasts
  about 400 ms (at least 5, at most 400 formulas). A cold run is the mean of K fresh processes, K chosen from one
  untimed process so a run lasts about 400 ms (at least 1, at most 10).
- **idle**: `idleMark()` just before each run and `idleSince(mark)` just after it, in the deciding process.
- **The load is pinned**: before `scripts/benchmark.mjs` is imported, the test process's `os.loadavg` is replaced to
  read four times this machine's core count and `module.syncBuiltinESMExports()` is called, so both the `loads` the
  test reads at each run's start and end and any load the judge could read itself are above the cores. `os.cpus()`
  stays real, so `idle` is the machine's own reading. Restored after the file.
- **Fit machine**: the judge's own fingerprint checks, asked with `judgeLimit` on five zero runs with five unloaded
  readings (`loads` of 0, every core idle), so the answer depends only on the machine. Not PASS: skip
  `INCONCLUSIVE ...` before timing. After the runs it is asked again with the fingerprint the verdict used.
- **Verdicts**: PASS passes; FAIL fails. INCONCLUSIVE on a fit reference Mac with every run's `idle` >= 1000 fails at
  the test's `expect` on the verdict (the judge read the load). INCONCLUSIVE otherwise (not fit, a run under one core
  idle or unread) skips with a message starting `INCONCLUSIVE`. On a fit Mac with cores to spare, a mixed result (some
  runs over 50 ms or 1 s, some within) also fails, as the rule says.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`: the three lines that read `idle`
become a reading of `loads`, a run counting as loaded when its load at start or end is at or above `cpus().length`,
with no `loads` read as INCONCLUSIVE, and `idle` ignored. Its `find` matches once at `98d8c9d0e` and the twinned file
passes `node --check`. With the load pinned above the cores, that judge reads INCONCLUSIVE on a fit reference Mac with
cores to spare, and each test fails at its verdict `expect`. `twins.json` maps `#220.e4f3b85e` to it.

## Not covered

- "In the local preflight": the tests run in whatever vitest call runs them; they do not check they were started by
  the preflight.
- The issue does not say which formula; any 40-glyph formula is read as meeting it, and this one has fractions and
  roots rather than a flat run of letters.
- Not run here: the drafting job may not run tests. Neither `tsc` nor vitest was run on these files (the export has no
  `node_modules`); only `node --check` on both `.ts` files and on the twinned `scripts/benchmark.mjs`.
