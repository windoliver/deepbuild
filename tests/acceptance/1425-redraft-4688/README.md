# #1425's budget criterion, redrafted blind for #4688: judged on each run's idle cores

Written blind at base `8bb1ff2e8`, from the issue, #4609's rule and the design only. No earlier draft of #1425's tests was read.

## What was read

- Issue #1425's body and the criterion `#1425.30ab78a9`; issue #4609's body.
- `AGENTS.md`, `docs/technical-design.md` (the 4 ms per-update budget of a shipped panel, "How we know version 0 works").
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, imported, not copied).
- `benchmarks/panel-module.mjs` and `benchmarks/tasks/0134-panel-module-load.json` (the perf lane's task for this load path: each panel in `crates/deep-app/panels` through `deep-panel-host run`, its slowest update).
- `crates/deep-panel-host` (README, `main.rs`, `lib.rs`'s `run`: `--panel DIR --renders N --out FILE` writes `renderNs`, one time per update).
- Conventions: `tests/acceptance/4291-redraft-4609` (shape, tsconfig, lane.json), `tests/acceptance/191/helpers.ts` (merge base by `git archive`), `tests/acceptance/1492/helpers.ts` (release build of deep-panel-host), `tests/acceptance/262-redraft-1830` and `66` (INCONCLUSIVE skips), `tests/acceptance/4609/plants/counters.mjs` (load planted with `syncBuiltinESMExports`), `tests/acceptance/1832/README.md` (line twins).

## Run

```
npx vitest run tests/acceptance/1425-redraft-4688
```

Alone, under the timed grant. Needs cargo and the repository's git history (the merge base is built from it).

## The criterion and its expected values

`#1425.30ab78a9`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a panel's update stays within its budget, with no new time on the load path above 1 ms".

| Test | Reading per run | Limit |
|---|---|---|
| `#1425.30ab78a9 every update of each panel in crates/deep-app/panels stays within the 4 ms per-update budget` | the slowest of 20 updates (`renderNs`) of any panel, over two loads of each panel | 4 ms (the design's per-update budget of a shipped panel) |
| `#1425.30ab78a9 a panel's load path takes no more than 1 ms over the merge base's load of the same panel` | this build's load minus the merge base's, mean over 5 alternated pairs for each panel present in both trees, clamped at 0 | 1 ms |

A load is one `deep-panel-host run --renders 1` process: its wall time less the time of its one update, so the update's own time is not counted as load time. Each side runs its own tree's panel from its own checkout (at the merge base the panels still import the toolkit; the issue's first criterion holds their trees equal).

Both are the RELEASE `deep-panel-host` (`cargo build --locked --release -p deep-panel-host`, path from cargo's JSON messages). The merge base's is built from `git archive` of it, extracted to `$TMPDIR/deep-1425-4688-base/<sha12>/` (outside the repository, so the repository's `.cargo/config.toml` does not apply to it) with its own `CARGO_TARGET_DIR` there, kept between runs.

## Timing rule (#4609)

- Each budget: one warm-up run, then five runs; `idleMark()` before each, `idleSince(mark)` after, the one-minute load read at its start and end. `judgeLimit({ limit, runs, fingerprint, loads, idle })` decides.
- Each run is well over 100 ms: the update run starts 24 host processes (12 panels, twice, 20 updates each), the load run 120 (5 pairs for each of 12 panels).
- The load is pinned: the test file replaces `os.loadavg` with `4 × cores + 1` and calls `syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported. `os.cpus()` stays real, so `idle` is the machine's.
- Verdicts: FAIL fails. PASS passes. INCONCLUSIVE fails when this machine is fit (`judgeLimit` on five empty runs with a zero load and every core idle reads PASS) and every run left at least one core idle; otherwise it skips with a message that starts `INCONCLUSIVE`. An unfit machine skips before any build.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` so a run is loaded when its load at start or end is at or above `cpus().length`, and `idle` is ignored. With the planted load, both tests read INCONCLUSIVE on a fit reference Mac with cores idle, and fail at the `expect(...).not.toBe('INCONCLUSIVE')` on the verdict.

## Readings where the issue leaves a choice

- "Its budget": the design's 4 ms per update for a shipped panel. Every update counts, the first one included, as the perf task's "slowest update" does.
- "The load path": opening a panel in the host (the module check and the module written for gpui-shell), measured as process wall time less the update. It includes the process's start, on both sides.
- "No new time above 1 ms": the mean extra per load over all panels both trees hold, not each panel alone, so process-start jitter does not decide.
- "The merge base": the parent of the oldest first-parent commit that adds `crates/deep-app/src/panel_module.rs`, the file #1425 adds. On main after the merge that is main just before it; on the issue's branch it is the commit before the module was added. A clone with no history makes the load test BLOCKED (it fails, never passes).

## Left out

- Nothing in the criterion's measured part. The criterion names no planted wrong program and no cross-platform equality.
- Wall time: the first run on a machine builds the merge base's release host cold, which can take several minutes. Later runs reuse it. The change's release host is built with the repository's usual target directory.
