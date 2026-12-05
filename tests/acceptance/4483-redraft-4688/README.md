# #4483 blind redraft (after #4609): read latencies of the supervisor's native reads

A blind redraft of the latency part of criterion `#4483.0b77cdca`, written from the issue (#4483), the timing rule
of #4609, #1017's body (what open-files-under-dir means), the design ("How we know version 0 works") and the base
export. The zero-spawns, retired-helpers and OS-error parts of the criterion are proved by another suite and are not
tested here.

## What was read

- The issue bodies of #4483, #4609 and #1017.
- `docs/technical-design.md` (How we know version 0 works, Wrong programs, Dogfooding), `docs/parallel-proof.md`
  (12a), `AGENTS.md`, `GLOSSARY.md`.
- `crates/deep-supervisor` (its README, `src/lib.rs`'s `serve` line protocol, `src/cli.rs`, the macOS and Linux
  reads), `packages/supervisor/src/procs.ts` and `packages/supervisor/build-helper.mjs` (how the TypeScript side starts
  the helper once and asks it), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`),
  `benchmarks/canvas.mjs` (how a budget builds its release binary), and other suites' `lane.json`, `twins.json`,
  `tsconfig.json` and budget tests for conventions; `tests/acceptance/1832/README.md` for the line form of a twin.

## How to run

```
npx vitest run tests/acceptance/4483-redraft-4688/
```

The file builds `cargo build --locked --release -p deep-supervisor` (no timed debug build) and times
`target/release/deep-supervisor serve`, the binary `build-helper.mjs` copies to `packages/supervisor/dist/helper`.

## What is timed, and the expected values

One long-lived `deep-supervisor serve` is started, as the hub starts it once, and each read is asked over its
stdin/stdout line protocol. A call's latency is from writing its line to having its whole answer, as the hub sees it.

| Test (all `#4483.0b77cdca`) | Line | p95 limit |
|---|---|---|
| process table | `table` (the whole table) | < 1 ms |
| group members | `members <pgid>` | < 1 ms |
| group CPU | `cpu <pgid>` | < 1 ms |
| open-files-under-dir | `open <this pid> <hex of a folder>` | < 20 ms on macOS, < 1 ms on Linux |
| run-token read | `token <pid>` | < 1 ms |
| memory pressure | `pressure` | < 1 ms |

The process group is one the test starts: a node leader with its working folder in a temporary folder, holding a file
there open and started with a `DEEP_RUN_TOKEN`, and two `/bin/sleep` children. Each answer is checked to be a real
read of it (the table holds the leader as its group's leader, the members hold the leader and both sleepers, the CPU
reading has digits, the folder read finds the leader, the token read is the token's SHA-256, pressure is one level),
so a read that answers nothing can't pass on its speed.

## The timing rule (#4609)

- Five runs after a warm-up run, each judged by `judgeLimit` from `scripts/benchmark.mjs`, imported. A run's reading is
  the p95 of its calls' latencies.
- Each run repeats its read until it has at least 300 calls and 300 ms (open-files-under-dir: 30 calls and 400 ms), so
  every run lasts well over the 100 ms under which `idleSince` reads null.
- Each run's `idle` is `idleSince(idleMark())` around it; its `loads` are the one-minute load read at its start and end.
- The load is pinned: before `scripts/benchmark.mjs` is imported, the test process's `os.loadavg` answers
  `2 x cores + 1` and `syncBuiltinESMExports()` carries it to every importer; `os.cpus()` stays real. A judge that
  decides by the load reads every run as loaded; one that decides by `idle` does not.
- Whether this machine can judge now is asked of `judgeLimit` itself: five runs of 0.5 ms against 1 ms, each with two
  cores idle and a load of 0. It reads PASS only on a fit reference Mac (the judge's own fingerprint checks).
- Verdicts: PASS passes; FAIL fails. INCONCLUSIVE fails when the machine is fit and every run left a core or more
  idle (the judge read something other than the runs); otherwise it skips with a message starting `INCONCLUSIVE`.

## Readings where the issue leaves a choice

- Latency is the round trip through the long-lived helper's line protocol from Node, the path the hub's
  `packages/supervisor` reads take, not an in-process call of the Rust library.
- "Process table" is the whole table (`table` with no PIDs), the costliest form.
- "This user's processes hold at most 15,000 open files" is counted, on macOS only, as the numbered file descriptors
  `lsof -nP -w -u <uid> -F f` lists for this user's processes, read before the warm-up and after the fifth run. Over
  15,000 at either reading, or not countable, the open-files-under-dir test skips as INCONCLUSIVE, whatever the
  verdict: it is machine state, like load. Linux has no such condition and its limit is 1 ms.
- Linux runs every test, but `judgeLimit` reads INCONCLUSIVE off a reference Mac, so on Linux the tests skip as
  INCONCLUSIVE after checking each read's answer.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` so it decides "loaded" by the one-minute load (a run whose
load at start or end is at or above `cpus().length` is loaded) and ignores `idle`. With the load pinned above the
cores, every test reads INCONCLUSIVE under it on a fit reference Mac with idle cores to spare, and fails at its
`expect(...).toBe('PASS')` on the verdict. On a Mac whose user holds over 15,000 open files, the open-files-under-dir
test skips under the twin as it does on the real judge.

## Time

A cold release build of `deep-supervisor` (a minute or two), then six tests of six runs of 0.3 to 1 s each, a
fingerprint each and two `lsof` counts: a few minutes in all.
