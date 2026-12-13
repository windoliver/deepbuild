# Acceptance tests for #142's budget criterion, redrafted blind under #4609's rule

Written blind for one criterion of issue #142 ("Film recipes: explainer grammars that turn a cue list into shots"),
from the issue's body, #4609's body, the design and the base export (main at `98d8c9d0e`, where #142 is implemented).
The job never saw #142's own suites. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding).

The criterion, `#142.3a4bcf6d`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: expanding the largest example
> takes under 20 ms at check, and each example plays within the canvas frame budget

#4609's rule: `judgeLimit` in `scripts/benchmark.mjs` decides whether a timing run was loaded by `idle`, the cores the
machine left idle over the run (thousandths of a core, `idleMark()` before it and `idleSince(mark)` after), never by
the one-minute load, which stays beside it as a reading.

## What was read

- Issue #142 (Scope, Fields, criteria) and #4609 (Scope, criteria).
- `docs/technical-design.md`: How we know version 0 works (Wrong programs, the twin's line form, the comment and wait
  ratchets with `// deadline:`), How runs become one of five verdicts (Fail before, pass after; Failing on an
  assertion), Every task carries its own budgets as the five-run rule; `docs/parallel-proof.md` 12a (budget windows and
  the reading rule for "in the local preflight"); `docs/canvas-primitives.md`: Pack: explain@1 film recipes (its Cost
  line: "Expands at check, never per frame: under 20 ms for the largest example"), Frame budget; `AGENTS.md`;
  `GLOSSARY.md`.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`'s
  `run.idle`; `scripts/throttle.mjs` (`build`).
- `tests/acceptance/1832/README.md` (the line form of a twin).
- The surfaces the issue leads to: `packs/explain-1.0.0` (its `pack.json`, the ten recipes, `examples/`);
  `crates/deep-show/src/packs.rs` (`timings`: `timing.expand_ms.<instance>`, a film recipe instance's whole expansion
  with its cue lists' lowering, timed at check under `include: ["timing"]`); `crates/deep-show/src/hub/call.rs`
  (`Scenario.packs`); `crates/deep-gpu-layer/src/budget.rs` (`frame_budget`, its `packs` field for #142, its Result's
  `limits.gpu` and `limits.cpu`); `crates/deep-canvas-marks/looks/clean.json`. For conventions only, nothing imported:
  `tests/acceptance/222` (the `deep show` scenario and `timing.expand_ms`), `239` and `1899` (the `frame_budget`
  call), `262-redraft-1830` and `1015-redraft-4644a` (skips, `lane.json`, `twins.json`).

## Run it

```sh
npm ci
node node_modules/vitest/vitest.mjs run tests/acceptance/142-redraft-4688/ --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/142-redraft-4688/tsconfig.json
```

Both files are timed and run alone (`lane.json`). Each builds its one binary in release through `node
scripts/throttle.mjs build -- cargo build --locked --release ...` (cargo on `PATH`), lazily, only once the machine is
found to be a fit reference Mac: `deep-show` with `--no-default-features --features full` for `expand.test.ts`,
`deep-gpu` for `frames.test.ts`. The binary is copied out of `target/release` (or `$CARGO_TARGET_DIR/release`) into a
temporary folder that is removed after the file. Off a fit reference Mac every test skips within a second, before any
build. On one: a release build, then about a minute for the expansion, and for the frames six `frame_budget` calls per
example and stage (19 of them), each a 60-frame warm-up and five runs of the film's whole span at 60 fps; allow an hour
or more for the folder. `frames.test.ts` needs a GPU device.

## Tests

| File | Test |
|---|---|
| `expand.test.ts` | `#142.3a4bcf6d the largest explain@1 example expands in under 20 ms at check on a fit reference Mac, judged by judgeLimit on each run's idle cores beside a planted load above the cores` |
| `frames.test.ts` | `#142.3a4bcf6d explain.<recipe>'s example on the <stage> stage plays within the canvas frame budget on a fit reference Mac, its GPU and CPU frame limits judged by judgeLimit on each run's idle cores beside a planted load above the cores`, once for each of the nine recipes on `2d` and `3d` and for `linear_map` on `2d` only: 19 tests, each written out with a literal name so the proof lanes read its tag, each calling one shared `played(ctx, recipe, stage)` |

Expected values: 20 ms for the expansion (the issue's number); the frame limits are the canvas's own, the GPU and CPU
`limit_ms` that `frame_budget` reports for the example's budget class, read from the reply (a run whose limits move
between calls is BLOCKED). The ten recipes and their example files (`packs/explain-1.0.0/examples/<recipe>.json`) are
the issue's list.

## How each test runs

1. **The load is pinned.** In the Vitest process, the one that reads the loads, `os.loadavg` is replaced by a kernel
   stand-in answering four times the core count, and `module.syncBuiltinESMExports()` carries it to `node:os`'s
   named export; `os.cpus()` stays real, so `idleSince` reads the real cores. It is put back after the file. Each test
   first checks that the load reads above the cores, or it is BLOCKED. So every load judgeLimit is given is above the
   cores, and a judge that decides by the load can't pass.
2. **The machine.** `fingerprint()`; off a fit reference Mac (model, chip and memory of one of `references`, on mains
   power, Low Power Mode off, thermal state nominal, a macOS build) the test skips with a reason starting
   `INCONCLUSIVE`, before building.
3. **The runs.** One untimed warm-up run, then five timed runs. Around each: the one-minute load at its start,
   `idleMark()`, the run, `idleSince(mark)`, the load at its end. Each run's reading, idle and loads are printed.
4. **The judge.** `judgeLimit({ limit, runs, fingerprint, loads, idle })`, imported from `scripts/benchmark.mjs`, once
   per limit, on the fingerprint read after the runs. PASS (every limit) passes. FAIL fails at `expect.fail` with a
   message starting `FAIL`. BLOCKED throws `BLOCKED: ...`. INCONCLUSIVE skips with a reason starting `INCONCLUSIVE`
   when the machine is off a fit reference Mac or a run's idle is under 1000 or wasn't read; on a fit reference Mac
   with every run's idle at 1000 or more it fails at `expect.fail('FAIL judgeLimit read INCONCLUSIVE ...')`.

Before any timing counts, each run checks what it times: every `deep show` reply is `presented` with no error issue and
carries `timing.expand_ms.<instance>`; every `frame_budget` reply is a Result, not refused, with five runs per limit.
A failure there fails with a message starting `FAIL`; no GPU device, a GPU limit missing its timestamps, or a run's p95
on an invalid frame is BLOCKED.

## Readings where the criterion leaves a choice

- **The largest example** is the example with the most bytes as compact JSON (`JSON.stringify` of the file), the size
  the issue's "each under 1.2 KB" measures, chosen at run time from the ten files and printed with all ten sizes. At
  the base that is `explain.dark_math` (955 bytes).
- **"Takes ... at check"** is `timing.expand_ms.<instance>` on a `deep show` call with `include: ["issues",
  "timing"]`: the recipe instance's whole expansion with its cue lists' lowering, as the check makes it. A release
  build is timed, since a budget times the shipped program.
- **One expansion run (enlarged).** One expansion takes a few milliseconds, far under the 100 ms the cores' counters
  resolve, so a run is one fresh `deep-show run` process given the largest example in 20 `deep show` calls, each a
  separate document; the run's reading is the largest of its 20 `expand_ms`, the worst expansion it saw. The packs
  `deepbuild/explain` (`packs/explain-1.0.0`) and `deepbuild/verbs` (`packs/verbs-1.0.0`, which explain@1 requires) are
  offered to the store.
- **"Plays within the canvas frame budget"** is the document check's frame-budget run, `deep-gpu run`'s
  `frame_budget`: the example as a writer sends it (`agent:alpha`), with the same packs, its whole span
  (`transport.span`) at its own size at 60 fps (the call's default; the examples name no rate), under the clean look
  (`crates/deep-canvas-marks/looks/clean.json`, the default look the examples are drawn in), on the 2D stage and, but
  for `linear_map`, on the 3D stage (the instance's `params.stage` set to `3d`, nothing else changed). Each of the
  GPU and CPU frame limits is judged.
- **One frame-budget run.** One `frame_budget` call in a fresh `deep-gpu` process, itself a warm-up and five runs of
  the span; the run's reading for a limit is the largest of the call's five p95s. That is far over 100 ms. Five such
  calls after one untimed call are judgeLimit's five runs. The check's own verdict is printed beside them.
- **"Compared with the merge base."** The merge base #142 was written against holds no explain@1, so no example
  expands or plays there and there is no merge-base reading to compare. The issue's two numbers are absolute and are
  judged on this tree; the comparison of later commits with their merge bases is the budget window's (parallel proof
  12a), which these tests don't stand in for.
- **"On the reference Mac in the local preflight."** Any of `references` in `scripts/benchmark.mjs`, in its
  conditions, through `fingerprint()`.

## Wrong program

`twins/judge-reads-load/lines.json` replaces the three lines of `judgeLimit` that read `idle` (the check that it was
read, and the run under one core idle) with three that read `loads` instead: a run that began or ended at a one-minute
load at or above `cpus().length` makes the result INCONCLUSIVE, and `idle` is ignored. With the load pinned above the
cores, it reads every limit INCONCLUSIVE; on a fit reference Mac with every run's idle at 1000 or more, each tagged
test fails at its `FAIL judgeLimit read INCONCLUSIVE ...` assertion. Off one, the test skips as INCONCLUSIVE either way,
never passing.
