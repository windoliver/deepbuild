# Blind redraft of #224's criterion `#224.e2f417bd`: the helicoid-to-catenoid family, judged with each run's cores idle at a pinned load

The criterion: "A helicoid-to-catenoid family with θ on a slider rebuilds a 128 × 128 grid within 2 ms on the reference
Mac, a seek to a slider entry gives the same vertex hash as playing to it, and its two marked curves keep their lengths
within 1e-4 relative, read from evaluated data". One test, `family.test.mjs`, written blind at the base `98d8c9d0e` from
issue #224's body, issue #4609's body and the criterion. This is a first draft from these sources; the implementer
doesn't edit it.

## What was read

AGENTS.md, GLOSSARY.md, `docs/technical-design.md` (How we know version 0 works), `docs/parallel-proof.md`,
`docs/canvas-primitives.md` (Builder `surface`: surfaces from a formula, implicit surfaces, grid lines),
`scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`), `tests/acceptance/1832/README.md`
(the line form of a twin), for surfaces only: `benchmarks/surface.mjs` and `benchmarks/tasks/0154-canvas-surface.json`
(the budget's family, slider and `geometry` call with `timings`), `benchmarks/canvas.mjs` (`release`, `once`, `runs`),
`crates/deep-show/src/geometry.rs` (`geometry`'s `track`, `play`, `timings`, the row's `positions`, `indices`, `uv0`,
`grid_lines` and `build_ms`), `crates/deep-canvas-scene3d/src/surface.rs` (knots, grid lines, uv0), `packs/examples/surfaces.json`
(the family with grid lines), and for conventions `tests/acceptance/311-redraft-4609/`, `tests/acceptance/4609/` and
`tests/acceptance/3502/common.mjs`.

## How to run

On a reference Mac, on mains power, Low Power Mode off, thermal state nominal, the machine otherwise idle, with Rust and
Node 24:

```sh
node --test --test-reporter=spec tests/acceptance/224-redraft-4688/family.test.mjs
```

The test builds `cargo build --locked --release -p deep-show --bin deep-show` itself (a build that fails or leaves no
binary throws `BLOCKED`, a failure). After the build, about 10 to 30 s: one `deep-show run` that seeks and plays the family
(154 frames played in all), then one warm-up and five timed `deep-show run` processes. `lane.json` runs the folder alone
and marks the file timed. No network, model, hub or sign-in.

## Expected values

| | Value |
|---|---|
| Family | `surface@1`, x = cos θ sinh v sin u + sin θ cosh v cos u, y = −cos θ sinh v cos u + sin θ cosh v sin u, z = u cos θ + v sin θ, u ∈ [−π/2, π/2], v ∈ [−1, 1], `tolerance` 1e-5 m, `max` [128, 128], θ bound to the document slider `controls/theta/value` (range [0, π/2], default 0): `benchmarks/surface.mjs`'s fixture. Two documents carry it: the timed one is that fixture as it stands (budget class `figure`, no grid lines); the marked one adds `grid_lines` and names no budget class |
| Slider entries | an input track of four entries, θ = π/8, π/4, 3π/8, π/2 at 0.25, 0.5, 0.75 and 1 s |
| Grid | every row has 128 × 128 = 16,384 vertices |
| Seek | `geometry` at an entry's t with the track: a clean evaluation at t |
| Play | the same with `play: {fps: 60}`: every frame from 0 to t played in order |
| Vertex hash | SHA-256 over the row's positions as float64 (little-endian) then its indices as uint32; play's equals seek's at each of the four entries; each entry's differs from θ 0's and every earlier entry's |
| Seek is the entry | every vertex of the sought row lies within 1e-9 m of the family at that entry's θ, its (u, v) read from its `uv0` |
| Marked curves | `grid_lines: {u: 2, v: 2}`, so the only whole multiples in range are u = 0 and v = 0: two rows of `grid_lines`, each along 127 mesh edges; a curve's length is the sum of its edges' lengths between the row's positions. True lengths 2 sinh 1 (u = 0) and π (v = 0) for every θ, the family being isometric |
| Lengths kept | each curve's length, sought and played to each entry, within 1e-4 relative of its length at θ 0 |
| Timing | one warm-up run, then five runs, each a fresh `deep-show run` with 16 `geometry` calls with `timings: true` (four rounds of the four entries, each a build afresh at that θ); a run's reading is the median `build_ms` of its 16 |
| Judge | `judgeLimit({ limit: 2, runs, fingerprint, loads, idle })` from `scripts/benchmark.mjs`, under the fingerprint read before the five runs and the one read after; `idle` from `idleMark()`/`idleSince(mark)` around each run's process; `loads` from `os.loadavg()` at each run's start and end |

## The pinned load

Before importing `scripts/benchmark.mjs`, the test replaces `os.loadavg` in its own process with one answering the
machine's core count + 8 and calls `module.syncBuiltinESMExports()`, so every one-minute load the judge could read is above
the cores; `os.cpus()` stays the kernel's, so `idle` is real. It restores `os.loadavg` after the test.

Outcomes: PASS under both fingerprints passes. FAIL fails at an assertion starting `FAIL`. INCONCLUSIVE fails at an
assertion starting `FAIL the judge read the load` when the machine is a fit reference Mac (`references`' model, chip and
memory, power `ac`, Low Power Mode off, thermal state `nominal`, a macOS build), every run's `idle` is at least 1000 and
the five readings are all within 2 ms or all over it by more than the margin; any other INCONCLUSIVE (not a reference Mac,
a run with `idle` under 1000 or unread, an unfit machine, readings that straddle the limit) is a skip whose message starts
`INCONCLUSIVE`. BLOCKED from the judge is thrown.

## Twin

`twins/judge-reads-load/lines.json` (named in `twins.json` under `#224.e2f417bd`) replaces `judgeLimit`'s three `idle`
lines in `scripts/benchmark.mjs` with three that call a run loaded when its one-minute load, at start or end, is at or
above `cpus().length`, and never read `idle`. With the load pinned above the cores, it reads INCONCLUSIVE on every run,
so on a fit reference Mac whose runs left a core idle the test fails at `FAIL the judge read the load`. Off a reference
Mac the twin's INCONCLUSIVE is a skip, as the base's is.

## Readings where the issue leaves a choice

- "Its two marked curves" are read as the family's grid lines at u = 0 and v = 0 (#224's grid lines on `surface`, which run
  along mesh edges), their lengths summed from the evaluated row's positions, sought and played. Their length is kept
  relative to θ 0's reading, not to the closed form; the closed form is printed only.
- The family, ranges, tolerance and slider follow `benchmarks/surface.mjs`, the budget task the criterion names. The
  rebuild is timed on that fixture as it stands (budget class `figure`, no grid lines); the seek, play and marked
  curves are read from the same family with `grid_lines` added, in a document that names no budget class.
- "A seek to a slider entry": `geometry` at each of the four entries' own t. The test also checks the sought mesh is the
  family at that entry's θ, so a seek and a play that both ignore the slider can't pass.
- "Vertex hash" is the test's own SHA-256 of positions and indices, as `geometry` returns them.
- "Rebuilds ... within 2 ms": `build_ms` of `geometry` with `timings`, the build afresh at an entry's θ; a run's reading is
  the median of 16 builds so a run lasts well over the 100 ms the idle counters need (one fresh process each, as the budget
  task runs).

## Changed on this return

The first draft's single document was the benchmark fixture with `grid_lines` added, keeping its `budget: {class:
'figure'}`. On the reference-Mac run `deep_show` refused it `over_budget` ("GPU 3.274 ms past 2 ms" of the figure
class's frame estimate), so the test failed before reading anything the criterion names. The figure class's frame
budget isn't part of the criterion, and no class can loosen it (a document's own caps only tighten). So the draft now
uses two documents: the timed rebuild runs on `benchmarks/surface.mjs`'s fixture unchanged (figure class, as the budget
task measures it), and the seek/play hashes and marked-curve lengths are read from the family with `grid_lines` in a
document that names no budget class, so no frame-budget check applies to it. Expected values, the twin and
`lane.json` are unchanged.

## Checks made here

`node --check tests/acceptance/224-redraft-4688/family.test.mjs`: clean. The twin's `find` matches exactly one place in
`scripts/benchmark.mjs`, and the file with its `wrong` lines laid passes `node --check`. The test was not run: no build or
machine slot was granted to this job. The folder is JavaScript, so it has no `tsconfig.json`.
