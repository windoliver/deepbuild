# Blind redraft of #154's budgets criterion for #4609: judged on each run's idle cores, the load pinned

Written blind, from the issue, the design and the export of `main` at `af1cb047c`, for one criterion of issue #154
("score@1: notes as data, rendered by a pinned job into stems kept by hash"). The issue's own test folders were not
read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

The criterion, `#154.d6804da4`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a 60 s, six-stem score renders in
> under 60 s on the reference Mac's CPU, a cached stem costs nothing, and the job never runs on the UI thread

## What was read

The bodies of #154 and #4609 and the criterion; AGENTS.md and GLOSSARY.md; `docs/technical-design.md` (How we know
version 0 works, Dogfooding, Wrong programs, Failing on an assertion, Criteria to tests); `docs/parallel-proof.md` (12a);
`docs/canvas-primitives.md`'s Score section (its Cost line: "a cache hit costs nothing"); `scripts/benchmark.mjs`
(`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`); `scripts/loads-lint.mjs`, `scripts/wait-ratchet.mjs`
and `scripts/twins-lint.mjs` (headers); `packages/jobs/score/` (`deepbuild.json`, `index.ts`, `tool/render.mjs`,
`tool/stem.mjs`, `tool/voices.mjs`, `tool/pitch.mjs`) for the params a stem takes; `packages/hub/src/jobs.ts` (the key, the
cache hit that starts no process), `packages/hub/src/tools.ts` (`deep_job`'s arguments),
`packages/extension-host/src/jobs.ts` (`runTool`: each run a supervisor process in the tool's folder) and the supervisor's
`process.starting` event; `benchmarks/score.mjs` and `benchmarks/tasks/0140-score-render.json`; and, for shape only,
`tests/acceptance/155/` (its world: a real hub, `deep mcp`, `deep install`), `311-redraft-4609/`, `1015-redraft-4609/`,
`3827/` and "The line form" in `1832/README.md`. Nothing is imported from another suite.

## How to run

macOS on a reference Mac, mains power, Low Power Mode off, thermal state nominal; Node 24 first on `PATH`; `npm ci` and
`npm run build --workspaces` once, and whatever `deep hub run` needs built in this checkout, as for
`tests/acceptance/155`.

```sh
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/154-redraft-4688 --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/154-redraft-4688/tsconfig.json
```

`lane.json` runs the folder alone and marks `budgets.test.ts` timed. Every folder is under `/tmp/dh154r-*`, removed after
the file; the hub and `deep mcp` run with `HOME` there and without the caller's `DEEP_*`, `CLAUDE*`, `CODEX*` or
`NODE_OPTIONS`; nothing leaves 127.0.0.1; each process this file started is stopped by its PID. A `--root` run leaves
Vitest's cache in this folder's `node_modules/.vite`; delete it.

Expected wall time on a reference Mac: the hub's start and `deep install` (its tool qualifies once) under a minute; six
renders of the six stems (a warm-up and five), each a few seconds to a few tens of seconds; one more render and five
runs of cache hits of about a third of a second each. About 3 to 8 minutes in all, under the caps of 4 + 10 + 4 minutes.

## The world

A real hub (`deep hub run`) in a temp home, `DEEP_HUB_TEST_CONFIRM` standing in for the OS confirming you; `deep install
packages/jobs/score` installs `deepbuild/score`; every job is a `deep_job {op: "run", kind: "score.render", tool:
"score-render@1.0.0", params, inputs}` call over `deep mcp`, as an agent's MCP client makes it. The record is read on
the hub's socket as the cli role (`events.read`).

The score is this suite's own: 60 s at 120 BPM, six stems, each its own job, as the plan gives them (one stem's events in
samples, its instruments, the seed, no loop):

| Stem | Source | Notes |
|---|---|---|
| piano | sampled, root 60, four takes | one a beat, 0.25 s, MIDI 60 64 67 62 |
| bells | sampled, the same takes | one every two beats, 0.25 s, MIDI 67 69 71 64 |
| harp | pluck `harp` | one a beat, 0.2 s, MIDI 55 59 62 67 |
| guitar | pluck `nylon` | one a beat, 0.3 s, MIDI 48 52 55 50 |
| pad | synth `pad` | one every eight beats, 2 s, MIDI 57 60 64 62 |
| lead | synth `saw` | one a beat, 0.25 s, MIDI 67 69 72 74 |

The takes are 0.25 s 16-bit mono WAVs at 261.63 Hz with one harmonic each, written by the test and given by absolute
path as the `samples` inputs. No note rings into the next on its stem, so `score.pitch`, the kind's output check, reads
each note alone.

## Expected values, per part of the criterion

| Part | Test | Value |
|---|---|---|
| A 60 s, six-stem score renders in under 60 s on the reference Mac's CPU | first | the six `deep_job` calls made at once, timed from the first call to the last reply; one warm-up, then five runs, each a new seed so each stem is a cache miss; each reply `done`, `receipt.cache` `miss`, a stem by hash; `judgeLimit({ limit: 60000, runs, fingerprint, loads, idle })` reads PASS |
| The job never runs on the UI thread | first, every run | each of the six stems starts exactly one process in the tool's folder (`process.starting` whose `cwd` ends in `/tool`), and the hub answers `events.read` on its socket, listing those six starts, before the six replies come back |
| A cached stem costs nothing | second | the six stems asked again with the same params and takes: every reply `done`, `receipt.cache` `hit`, the stem the first render made; no `process.starting` at all from the first hit to the last; and six hits at once take under 600 ms per round, judged by `judgeLimit` over five runs after a warm-up round |
| Compared with the merge base | none here | the perf lane's (`benchmarks/tasks/0140-score-render.json` runs `benchmarks/score.mjs` against the merge base); not proven by this folder |

## The timing rule (#4609)

- Every verdict is `judgeLimit`'s, imported from `scripts/benchmark.mjs`, given five `runs`, the `fingerprint` read after
  them, `loads` (the one-minute load at each run's start and end) and `idle` (`idleMark()` before each run and
  `idleSince(mark)` after it).
- Over 100 ms: a render run is six 60 s stems, seconds long. A cached run repeats rounds of six hits until it has lasted
  300 ms and at least three rounds, and its value is the mean round.
- The load is pinned: `pin.ts`, imported first, sets `os.loadavg` to `2 × cores + 1` and calls
  `module.syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported, so in the process that judges every load
  the judge could read is above the cores, while `os.cpus()` stays real. A judge that decides by the load reads
  INCONCLUSIVE; one that decides by `idle` does not.
- Verdicts: PASS passes; FAIL fails; BLOCKED fails. INCONCLUSIVE fails when the machine is a fit reference Mac and every
  run's `idle` is 1000 or more; otherwise it is a skip whose message starts `INCONCLUSIVE`. "A fit reference Mac" is read
  from `fingerprint()` against the exported `references` (model, chip and memory) with mains power, Low Power Mode off,
  thermal state nominal and a macOS build, the conditions `judgeLimit` names; it is not asked of `judgeLimit`, so that a
  judge planted to read the load can't make the test skip.

## The wrong program

`twins/decides-by-load/lines.json` replaces the three lines of `judgeLimit` that read `idle` with three that read
`loads`: a run whose one-minute load at its start or end is at or above `cpus().length` is loaded, and `idle` is not
read. Under it, on a fit reference Mac, both tests' runs read INCONCLUSIVE beside pinned loads with cores idle, and each
test fails at its `expect(...).not.toBe('INCONCLUSIVE')`. Off a reference Mac both skip, as they do on the change.

## Readings where the issue leaves a choice

- "Costs nothing" is read as: no process starts and no tool runs for a hit, and six hits at once take under 600 ms, 1%
  of the render's 60 s limit. The 600 ms is this draft's choice; the design gives no number.
- "Never runs on the UI thread" is read through the hub, the process the app's window talks to: every stem renders in a
  process of its own that the supervisor starts, and the hub keeps answering while they render. The app's own window is
  not opened; no app build is made here.
- The six stems are rendered at once, as six `deep_job` calls an agent makes together, as `benchmarks/score.mjs` does.
- The params are built here as the plan gives them, not by `deep-show run`'s `score_plan`, which needs a cargo build.
