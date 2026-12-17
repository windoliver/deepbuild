# #2386, the budget sentence of `#2386.b3f6fe16`, blind redraft for #4609

Drafted blind at the export of `main` at `8bb1ff2e8`, from issue #2386, issue #4609 (the timing rule) and the design
only. #2386's own test folders were not read.

## What was read

- Issue #2386's body and the criterion `#2386.b3f6fe16`; issue #4609's body.
- `AGENTS.md`, `docs/technical-design.md` ("How we know version 0 works"), `docs/parallel-proof.md` (12a).
- `scripts/benchmark.mjs`: `judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`.
- `benchmarks/canvas.mjs` (`release`, `once`, `runs`) and `benchmarks/atlas-draw.mjs` for how a release `deep-show`
  is built and driven over `run`, and `crates/deep-show/src/frames.rs` and `main.rs` for the `frames` call and its
  `frame_ms`; `crates/deep-canvas-marks/src/atlas.rs` for the `draw` and `anchor` fields.
- For conventions: `tests/acceptance/1832/README.md` ("The line form"), `tests/acceptance/1830-redraft-4609/`,
  `tests/acceptance/4291-redraft2-merge-base/`, `tests/acceptance/262-redraft-1830/`, `tests/acceptance/1551/helpers.ts`,
  `tests/acceptance/4609/plants/counters.mjs`.

## Run

`npx vitest run tests/acceptance/2386-redraft-4688/` on a reference Mac, alone (`lane.json`), and
`npx tsc -p tests/acceptance/2386-redraft-4688 --noEmit`.

## Criterion and expected values

| ID | Sentence tested | Expected |
|---|---|---|
| `#2386.b3f6fe16` | "Budgets, on the reference Mac in the local preflight, compared with the merge base: the 10,000 rows add under 0.1 ms a frame over the same set without `draw`" | `judgeLimit` with `limit` 0.1 (ms a frame) on five runs after one warm-up reads PASS |

The criterion's first two sentences (one instanced draw; #1653's and #536's pixel hashes) are tested elsewhere, not
here.

## What one run is

`budget.test.ts` builds the release `deep-show` (`cargo build --locked --release -p deep-show --bin deep-show`, as
`benchmarks/canvas.mjs` builds it, `RUSTC_WRAPPER` empty), copies it out of `target/`, and runs it once per run with
`deep-show run`, one process holding both sides (`rows.ts`):

- 10,000 rows of one `marks@1` image set on a 100 × 100 square grid of 4 u cells, one 8 × 8 px atlas of two 4 × 8
  cells, `atlas.draw: [4, 8]`, `atlas.anchor: [0.5, 0.75]`;
- the same set without `draw` and `anchor`;
- each set slides 15 u a second along x by a keyed channel on its `at.pos`, so every frame places all its rows again;
- 300 frames of each, `pixels: false`, timed in ten `frames` calls of 30 a side that alternate between the two sides
  (the side first in a pair swaps pair to pair, and each pair's `from` is the same time), so a drift of the machine over
  the run falls on both sides alike; a side's reading is the median `frame_ms` of its frames with each call's first left
  out, and the run's value is the side with `draw` less the side without (0 when it is lower). The side shown first
  alternates run to run.

## The timing rule (#4609)

- **Idle per run.** `idleMark()` is taken just before each run's `deep-show` process starts and `idleSince(mark)`
  just after it exits. One run shows two 10,000-row documents and evaluates 600 frames in a fresh process: well over
  100 ms of wall time (seconds on a reference Mac), so each idle reading spans the whole run. A run under 100 ms reads
  null and the judge reads INCONCLUSIVE, which skips.
- **Load pinned.** At the top of the test file, before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced by
  one that reads `4 × cores + 8` and `syncBuiltinESMExports()` is called; `os.cpus()` stays real. The `loads` given
  to `judgeLimit` are read from that, so they are above the cores: a judge that decides by the load reads INCONCLUSIVE.
- **Verdicts.** FAIL fails at `expect(...).not.toBe('FAIL')`. PASS passes. Then the test asks the judge whether this
  machine is fit: `judgeLimit` on five zero runs with zero loads and the runs' own `idle` readings. When that reads PASS
  and every run's `idle` is 1,000 or more, the judge must decide five zero runs under the planted loads and the same
  `idle`: it must read PASS (`expect(within.status).toBe('PASS')`), or the judge decides by the load. A PASS of the
  real runs then passes; their INCONCLUSIVE (runs that straddle the limit within the margin) is a skip whose message
  starts `INCONCLUSIVE`, never a pass. The first return, on the reference Mac at `1eee682ca`, read INCONCLUSIVE
  from the spread of five runs whose two sides were timed one after the other, and the draft then failed it as a
  judge fault; the sides are now interleaved and a spread is a skip. Before the build,
  a machine whose model isn't one of `references`' models skips as INCONCLUSIVE without building.

## Wrong program

`twins/decides-by-load/lines.json` replaces `judgeLimit`'s three idle lines in `scripts/benchmark.mjs` with a check of
the load: a run whose load at start or end is at or above `cpus().length` is loaded (INCONCLUSIVE), and `idle` is
ignored. Under it the planted load makes the verdict INCONCLUSIVE while the fit question (zero loads) reads PASS on a
fit reference Mac; with every run's idle at 1,000 or more five zero runs under the planted loads read INCONCLUSIVE and
the test fails at `expect(within.status).toBe('PASS')`.

## Readings where the issue leaves a choice

- **"Compared with the merge base".** Read as the issue's own comparison: the set with `draw` against the same set
  without it, both in this checkout's release build. The merge base can't show a set with `draw` (the field is new),
  and the sentence says what is added "over the same set without `draw`". No merge-base build is made, which also keeps
  the folder inside the lane's time. A reader who wants the side without `draw` taken from the merge base's build
  would need a second release build of `deep-show` in a merge-base checkout.
- **"A frame".** The `frame_ms` that `frames` reports for each frame (the session's frame evaluation, where atlas rows
  are placed), as the repo's own `atlas-draw` workload reads it; the rows move every frame so their quads are placed
  again in each.
- **Time.** A warm release build takes about one to three minutes on a reference Mac, and the six runs well under a
  minute; the test's own bound is 15 minutes, the build's 10. A cold build that overruns is BLOCKED, never a pass.

## What isn't tested here

The criterion's other two sentences (one instanced draw for 10,000 rows; #1653's and #536's fixtures keep their pixel
hashes). Nothing was built or run for this draft: the export has no `node_modules` and the brief forbids builds, so
neither the typecheck nor a run on the base or on the twin has been seen.
