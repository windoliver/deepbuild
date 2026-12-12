# Blind redraft of #1634's budget and pipeline tests (#4688)

Written blind from issue #1634's body, issue #4609's body (the rule a timing judge follows now) and the two criteria
below, against an export of `main` at 8bb1ff2e8, by a job that never saw the implementation's own tests for #1634. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a fresh blind redraft.

## What was read

- The issue, #4609 and the criteria text.
- `docs/technical-design.md`: How we know version 0 works (Wrong programs, Dogfooding, Criteria to tests, the edit
  guard's budget rule); `docs/parallel-proof.md` 12a; `docs/canvas-primitives.md`: the budget class table and Light and
  the light policy; `AGENTS.md`; `GLOSSARY.md`.
- Source, for the surfaces only: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`,
  `references`), `scripts/budget-tasks.mjs`, `scripts/wait-ratchet.mjs`, `benchmarks/canvas.mjs` and
  `benchmarks/cities.mjs` (how the release `deep-gpu` is built and timed), `crates/deep-gpu-layer` (`deep-gpu run`,
  `--backend noop`, `view3d`'s `timings`, `counts`, `from`, `capture`), `crates/deep-scene3d-render/src/{lib,fill}.rs`
  and `crates/deep-canvas-scene3d` (the fill light's params and the pass's name), and `tests/acceptance/1832/README.md`
  (the line form), `1637/`, `1636/` and `4609/` for conventions.

## Run

```sh
node --test tests/acceptance/1634-redraft-4688/
```

Each file builds `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu` once (cargo reuses a fresh binary),
copies the binary out of the target folder and runs it as `deep-gpu run [--backend noop]` with one JSON line. Every
test writes into its own temporary folder and deletes it. Nothing here is timed on a debug build.

## Criteria and expected values

### `#1634.5a35384c`: the night city's budget

The night city (made in `helpers.mjs`): 2,048 lamps on a 64 × 32 lattice 12 m apart, 4 m up, a fill point lamp and a
fill spot lamp by turns (1,024 of each, checked), ranges from 6 to 12 m (both ends checked), 800 lm each, over a ground
slab and 128 blocks, budget class `showpiece`, drawn at 1920 × 1080 while its camera orbits once in 10 s.

`budgets.test.mjs`, first test (timed):

- `benchmarks/budgets.json` (with `benchmarks/tasks/`) holds a task that names `#1634.5a35384c`: that is how the budget
  window measures it against the merge base (parallel proof 12a).
- One warm-up process and five, each a fresh release `deep-gpu` playing 300 frames at 30 fps with `timings: true`.
- Per run: the frame's GPU time (`gpu_ms`), p95 over its frames, limit **10 ms**; the cluster pass's GPU time
  (`passes_ms["scene3d.light_clusters"]`), p95, limit **0.5 ms**; the CPU scoring (`lights.scoring_ms`), p95, limit
  **1 ms** (every frame is a change: the camera moves); the cost model's estimate against each measurement, as
  |median estimate − median measurement| ÷ median measurement, limit **0.25**, for the frame (`estimate.gpu_ms`), the
  pass (`declared_ms["scene3d.light_clusters"]`) and the scoring (`estimate.scoring_ms`). Each of these six is judged by
  `judgeLimit` on the five runs.
- Not timed, asserted on every run: the light lists' bytes (`lights.lists_bytes`) at most **4,000,000** in every frame,
  and the estimate of those bytes (`estimate.lists_bytes`) within **25%** of them.

Second test: the same city played for 300 frames, capturing frames 15, 45, …, 285 (t = 0.5 s to 9.5 s, 10 sampled
times), then sought ten times (`from: n`, one frame). Every sampled time's `pixel_hash` by playing equals the one by
seeking, and the 10 played hashes differ from each other, so no pair of blank frames matches.

### `#1634.919ee285`: no pipeline after the first frame

`pipelines.test.mjs`: the same city with a still camera, every lamp at 0 lm. Lamp n (lattice order) switches to 800 lm
at round(10,000 (n + 1) ÷ 2,048) ms and back to 0 at 10,000 + round(10,000 (2,048 − n) ÷ 2,048) ms, by `hold` keys on
its `power`: one at a time from none to 2,048 over 10 s, then off again in reverse order over the next 10 s. Drawn for
1,201 frames at 60 fps with `counts: true`; every frame after the first reports `compiled` empty. Once with
`--backend noop` (any machine), once on a reference Mac's GPU, where `timings: true` also shows the lamps really
switched: in each of the 20 seconds some frame ran the cluster pass (`declared_ms["scene3d.light_clusters"]`, present
only in a frame whose lit lamps or view changed), and its declared cost from 9 s to 10 s exceeds the one from 0 s to 1 s
(it grows with the lamps the cells walk). A single frame isn't asked for: the lamps switching at that frame may all be
outside the view, so the pass rightly doesn't run.

## The timing rule (#4609)

- `pin-load.mjs`, imported first by `budgets.test.mjs`, replaces `os.loadavg` with 2 × cores + 1 and calls
  `syncBuiltinESMExports()`, before `scripts/benchmark.mjs` loads; `os.cpus()` stays real. Every `{ start, end }` the
  judge is given is that reading, so a judge that decides by the load calls every run loaded.
- Each run's `idle` is `idleSince(idleMark())` around its own process, which plays 300 frames at 1080p: seconds, far
  past the 100 ms floor.
- `referenceVerdict` asks `judgeLimit` whether this machine can judge at all: five runs of 1 against a limit of 2, the
  real fingerprint, loads of 0 and every core idle. Before the runs it decides whether to time anything; after them it
  decides whether this machine was still fit.
- FAIL fails the test. On a fit reference Mac with every run's `idle` ≥ 1000, anything but PASS fails at the last
  assertion. INCONCLUSIVE because the machine isn't a fit reference Mac, or because a run's `idle` was under 1000 or
  unread, is a skip whose message starts `INCONCLUSIVE`.

## Wrong programs (`twins.json`)

| Twin | Edit | Fails |
|---|---|---|
| `decides-by-load` | `scripts/benchmark.mjs`: `judgeLimit` calls a run loaded when its load at start or end is at or above the cores, and ignores `idle` | the budget test, at its last assertion (every verdict INCONCLUSIVE beside a pinned load) |
| `lists-kept-from-first-view` | `crates/deep-scene3d-render/src/fill.rs`: the cluster pass runs only for a session's first view, so a played orbit shades from stale lists while a seek lists its own view | the seek-and-play test, at its hash assertion |
| `compiles-when-lit` | `crates/deep-scene3d-render/src/lib.rs`: the per-pixel pipelines compile once any fill light is listed | both pipeline tests, at their `compiled` assertion |

## Readings where the issue leaves a choice

- "10 ms of GPU a frame", "0.5 ms" and "1 ms a change" are read as each run's p95 over its frames, as the class table's
  frame budgets are judged elsewhere; "within 25% of each measurement" compares medians over a run's frames.
- "4 MB" is read as 4,000,000 bytes, the stricter of MB and MiB.
- The lamps' power (800 lm), the lattice, the blocks and the orbit are this job's; the issue fixes only the counts, the
  ranges, 1080p and the class.
- "Switching on" is a lamp's power going from 0 to 800 lm by its channel; at 60 fps about three lamps switch between
  frames. The pipelines counted are the renderer's `compiled` list per frame, the surface view3d gives; a compute
  pipeline made outside that list isn't seen.
- The reference-Mac pipeline test checks the model, chip and memory against `references`, not power or thermal state:
  a pipeline count doesn't depend on them.

## Not covered

- The "against the merge base" comparison itself is the budget window's; this suite checks only that a task names the
  criterion, and times the change side.
- Nothing here was built or run (the job was told not to): the release build time, the frames' wall time and whether
  `power` takes a channel on a light were not observed. Expected wall time on a reference Mac: the build (0 when fresh,
  else minutes), about 1 to 2 minutes for the six timed runs, under a minute for the seek test and about a minute for
  the two pipeline runs.
