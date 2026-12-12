# #2390's budget criterion, blind redraft for #4609: judged on each run's idle cores, the load pinned

Drafted blind at base `8bb1ff2e8` for criterion `#2390.c523bc27`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a reply of 256 cells adds under
> 20 ms to a render-back snapshot of the same size (drafted, a target to be measured), and a render-back with no mode
> gains no work

## What was read

The issue #2390 body, #4609's body, the criterion text; in the export: `AGENTS.md`, `docs/technical-design.md` (How we
know version 0 works), `docs/parallel-proof.md` 12a, `tests/acceptance/1832/README.md` ("The line form"),
`scripts/benchmark.mjs` (`idleMark`, `idleSince`, `judgeLimit`, `fingerprint`), `benchmarks/canvas.mjs` (`release`,
`once`, `runs`), `benchmarks/atlas-cells.mjs` and `benchmarks/tasks/0209-canvas-atlas-cells.json` (the fixture shape
and the `deep-show run` line), `crates/deep-show/src/answer.rs`, `main.rs` (the `render_back` and `deep_show` call
fields), `modes.rs` and `modes/atlas_cells.rs` (reply fields `snapshots[0].w/h`, `cells`, `drawn`),
`crates/deep-canvas-marks/src/atlas.rs` (the atlas fields), and the merge-base and timing patterns of
`../1015-redraft-4644a/`, `../3229/budgets.test.ts`, `../4291-redraft2-merge-base/`. Nothing is imported from another
suite.

## How to run

`npx vitest run tests/acceptance/2390-redraft-4688/` (one file, `budget.test.ts`, run alone: see `lane.json`).
Type check: `npx tsc -p tests/acceptance/2390-redraft-4688 --noEmit`.

## The fixture and what is timed

An atlas of 160 x 120 px cut in cells of 8 px, 300 cells, each a color of its own, in a `marks@1` image tile set
`tiles` of a film document; every `deep-show run` process first presents that document, then makes its calls. The
binary is the RELEASE `deep-show` (`cargo build --locked --release -p deep-show --bin deep-show`, the binary in
`$CARGO_TARGET_DIR` or `target/`, release). Before any timing, on any machine:

- the first `atlas_cells` reply lists indices 0 to 255 in order, with `cells: 300`, and carries a snapshot of `w x h`;
- 20 render-backs with no mode at that `w x h` each give a snapshot, and list no atlas cell in `drawn` (0 in all).

## Expected values

| Test | Each run | Limit | Expected |
|---|---|---|---|
| `#2390.c523bc27 a reply of 256 cells adds under 20 ms to a render-back snapshot of the same size` | one process of 20 `atlas_cells` replies and one of 20 render-backs with no mode at the same `w x h`, this build, the order swapped each run; (cells wall - plain wall) / 20, at least 0 | 20 ms | PASS |
| `#2390.c523bc27 a render-back with no mode gains no work against the merge base` | one process of 100 render-backs with no mode on this build and one on the merge base's, the order swapped each run; this build's wall over the merge base's | 1.05 | PASS, and 0 cells drawn |

Each test takes one warm-up of each side, then five runs. Each verdict comes from `judgeLimit` in `scripts/benchmark.mjs`
(imported, never copied), given `limit`, the five `runs`, `fingerprint()`, `loads` (one `{start, end}` one-minute
load per run) and `idle` (`idleMark()` before each run, `idleSince(mark)` after it).

## Idle readings over 100 ms

Each run's single idle reading spans the whole run: two `deep-show run` processes, each starting the binary, presenting
the document and answering 20 (or 100) render-backs of a snapshot of several hundred pixels a side. That is well over 100 ms. A
run that came in under 100 ms reads a null `idle` and the test skips as INCONCLUSIVE; it never passes.

## The load, pinned

At the top of `budget.test.ts`, before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced in the vitest worker
(the process whose `judgeLimit` decides) by one that answers the machine's core count + 1 for all three averages, and
`module.syncBuiltinESMExports()` carries it into `node:os`'s named exports. `os.cpus()` (the ticks `idleSince` reads)
is untouched. Every load reading the test gives the judge is that planted one, so a judge that decides by the load
reads every run loaded.

## Verdicts

- FAIL fails at `expect(v.status).not.toBe('FAIL')`.
- Whether the machine is a fit reference Mac is asked of the judge itself: `judgeLimit` on five zero runs against a
  limit of 1, with this `fingerprint()`, a load of 0 and every core idle for each run. It reads PASS only for a fit
  reference Mac (model, chip, memory, mains, Low Power Mode off, thermal nominal, a macOS build). It is asked before
  timing (an unfit machine skips with `INCONCLUSIVE not timed: ...` before the merge base is built) and again after the
  runs, whose fingerprint the verdict uses.
- On a fit reference Mac with every run's `idle` >= 1000, a verdict whose reason reads a run loaded or off the reference Macs fails at
  `expect(v.reason).not.toMatch(/loaded|a reading, not a budget result/)`: the judge read the load.
- Any other INCONCLUSIVE (not a fit reference Mac, a run with `idle` under 1000 or unread) skips with a message starting
  `INCONCLUSIVE`.
- A build or git step that can't be done throws `BLOCKED: ...`, a failure, never a pass.

## The merge base

`git merge-base HEAD origin/main`; when that is HEAD itself (a run on main), `HEAD^1`, printed as
`#2390.c523bc27 the merge base: <sha> (<how>)`. Its tree is exported by `git archive` into
`$TARGET/acceptance-2390/<sha12>/src`, this checkout's `release` target is cloned beside it with `cp -cR` (APFS clone,
reached only on a fit reference Mac, so macOS) so registry crates are reused, and it is built with
`CARGO_TARGET_DIR` there. The folder is removed after the file.

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit` so a run is loaded when its one-minute
load at start or end is at or past the core count (`cpus().length`), and `idle` is ignored. With the load pinned above
the cores, both tests read INCONCLUSIVE on a fit reference Mac with every run's `idle` >= 1000 and fail at
`expect(v.reason).not.toMatch(/loaded|.../)`. The fitness question gives the judge a load of 0, so it still reads the machine fit
under the twin. `twins.json` maps `#2390.c523bc27` to it.

## Readings where the issue leaves a choice

- **"Adds under 20 ms"**: per reply, the difference of two processes' wall times over 20 calls each, both opening the
  same document first, so process start and the document cancel out. "The same size" is the `w x h` of the
  `atlas_cells` snapshot, given as `size` of the render-back.
- **"Gains no work", compared with the merge base**: two readings. A count, on every machine: a render-back with no
  mode lists no atlas cell. A time, on the reference Mac: 100 render-backs (enough that process start and a stray hiccup weigh little in the ratio) with no mode take no more than 1.05 times the
  merge base's, 1.05 being the judge's own smallest margin. A plain render-back of the same document and size is the
  same call at the merge base, so it compares like with like.
- **The judge's "neither all within nor all over" INCONCLUSIVE** on a fit, unloaded reference Mac skips as INCONCLUSIVE
  by the judge's own word (a run too close to its limit to call): never a pass, and not a failure of the product.
- **What is not tested**: whether the mode's work happens only when asked, beyond the count and the time (no planted
  product program that does mode work on a plain render-back is written, so the count's wrong program is only the
  judge twin through the shared test).

## Wall time

Estimated on a reference Mac: this checkout's release `deep-show` build (0 to 7 min, by how warm `target/release` is),
the clone (under 1 min), the merge base's release build of the workspace crates and path-patched vendor crates with
registry crates reused (4 to 7 min), and 24 timed processes (about 1 min). About 6 to 15 min, under the 18 minutes;
each build is bounded at 7 min, past which it is BLOCKED.
