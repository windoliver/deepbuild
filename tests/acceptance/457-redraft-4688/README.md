# Blind redraft of #457's budget criterion, judged on each run's idle cores

Criterion `#457.5b7ca30a`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: the cheap
loop checks of a 1,000-item scene run in under 100 ms off the UI thread, the scene audit within 500 ms per 1,000 parts, a
pixel check adds under 0.2 ms of GPU and a few kilobytes of readback per checked time, the occluded share of 10 kept
items at 64 samples each takes under 5 ms, geometry.shading counts 100,000 triangles in under 50 ms, and the ID view adds
under 2 ms to a render-back; the camera path measures of a 60 s film take under 50 ms".

Written blind for the redraft named 4688. Every timing here is judged as #4609 rules: `judgeLimit` in
`scripts/benchmark.mjs` gets each run's `idle` (the cores the machine left idle over the run) beside its `loads`, and the
load decides nothing. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Only the inputs this job was given: issue #457's body (its scope, fields and ten criteria, of which this suite covers
the one above), issue #4609's body, the criterion and its ID, and the base export. In the export: `AGENTS.md`,
`GLOSSARY.md`; `docs/technical-design.md` (How we know version 0 works, Wrong programs, Dogfooding, the loaded-run rule);
`docs/parallel-proof.md`; `docs/canvas-primitives.md` (Check input: loop kinds, and its occluded share, camera paths,
shading defects, quad ratio and ID view sections, with their Cost lines; Shot); `tests/acceptance/1832/README.md` (the
line form of a twin); `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`);
`scripts/lanes-lists.mjs` (`lane.json`); and, for the surfaces only, `crates/deep-show/src/verdict.rs` (each loop row's
`timing`), `review.rs` (`id_view_ms`), `scene3d.rs` and `hub.rs` (the light reductions' GPU ms and bytes),
`crates/deep-canvas-loop/src/framing.rs`, `occluded.rs`, `paths.rs`, `scale.rs`, `scene.rs`, `lib.rs` and `exposure.rs`,
and `crates/deep-scene3d-render/src/exposure.rs` (`readback_bytes`). For conventions: `tests/acceptance/1938/`,
`456/`, `506/helpers.ts` (channels and shots), `311-redraft-4609/` and `1015-redraft-4644a/`. Nothing is imported from
another suite; the fixture builders and the GLB writer are written here.

## Run it

On a reference Mac (`references` in `scripts/benchmark.mjs`), on mains power, Low Power Mode off, thermal state nominal:

```sh
npm ci --ignore-scripts   # once, if node_modules is missing
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/457-redraft-4688 --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/457-redraft-4688/tsconfig.json
rm -rf tests/acceptance/457-redraft-4688/node_modules/.vite
```

One file, seven tests, run one after another. The file first builds `deep-show` as the other loop suites do
(`cargo build --locked --bin deep-show --no-default-features --features full`, the dev profile, honoring
`CARGO_TARGET_DIR`) and copies it out of `target/`. Every test then runs that binary's `run` command (one scenario line
in, one answer line out) once to warm up and five times timed, each run its own process with a fresh evidence store
that is deleted after it. `lane.json` runs the folder alone and marks the file timed. Off macOS every test skips at once
as `INCONCLUSIVE not a reference Mac`, and nothing is built.

## How each run is read and judged

- **One run** is one `deep-show run` process holding one claim and a number of `verdict` calls on it. Its first verdict
  is left out; the run's reading is the mean, over the rest, of the time the verdict's requirement row reports in its
  `timing` (in ms). Each run logs every verdict's reading beside the run's wall time as a reading only; no assertion
  compares a reading with a clock difference (the wait ratchet's rule), so timing is decided by `judgeLimit` alone.
- **idle** is `idleSince(idleMark())` from `scripts/benchmark.mjs`, taken around each whole run (the process, its parse
  and its reading), so a run is hundreds of ms or more, well over the 100 ms floor.
- **The load is pinned.** On import, `helpers.ts` replaces `os.loadavg` in the test's process with one that answers
  `2 × cores + 1` and calls `syncBuiltinESMExports()`. `os.cpus()` stays real. Each run's `loads` entry is that planted
  reading at its start and end, and the test asserts each is above the cores. So the verdict can come only from `idle`.
- **Judged** by `judgeLimit({ limit, runs, fingerprint, loads, idle })` under the fingerprint read before the runs and
  the one read after. BLOCKED throws. FAIL fails. INCONCLUSIVE fails when both fingerprints are a fit reference Mac
  (model, chip and memory of one of `references`, mains power, Low Power Mode off, thermal nominal, a macOS build) and
  every run's `idle` is 1000 or more: the judge read the load. Any other INCONCLUSIVE skips with a reason starting
  `INCONCLUSIVE`. A row that couldn't be drawn on this machine (`gpu_unavailable`, `unsupported_platform`,
  `software_adapter`, or pixels drawn where they hold on no machine) also skips as `INCONCLUSIVE`. A row that is BLOCKED
  or INVALID for any other reason throws `BLOCKED`: an unrun check has no time.

## Expected values

| Test | Fixture | Reading per run (ms) | Limit | Also asserted on every verdict |
|---|---|---|---|---|
| cheap loop checks | the town: 1,000 items (camera, sky, 20 walls each with a 2.1 m door, 10 kept 0.2 m cubes in a row 10 m before the camera, 948 crates behind them), 640 × 360 | `check_ms` of camera.framing (`keep`: the 10 cubes) + `check_ms` of scene.scale | 100 | each kept cube has an occluded share read at 64 points; scene.scale measured the 20 doors |
| scene audit | the yard: a 40 m floor (declared floating) and 999 0.5 m blocks standing on it, 1,000 parts | geometry.audit (`scope: scene`) `check_ms` × 1,000 ÷ 1,000 parts | 500 | the row isn't BLOCKED or INVALID |
| pixel check | the stage: a 1.2 m block and a backdrop, unlit middle grey, 640 × 360, checked at 0, ¼, ½ and ¾ s | render.exposure's `gpu_ms` ÷ its `times` | 0.2 | `times` is 4; `readback_bytes` ÷ `times` is at most 8,192 bytes |
| occluded share | the town, camera.framing with `occluded_samples: 64` | camera.framing's `occluded_ms` (one checked time) | 5 | as the cheap checks: 10 kept items, 64 points each |
| geometry.shading | a GLB grid of 250 × 200 quads, 100,000 triangles, one primitive | geometry.shading `check_ms` | 50 | the result for `grid` counts 100,000 triangles |
| ID view | the stage, render.review (`keep: [subject]`, the stub model answering each call) | render.review's `id_view_ms` (one frame) | 2 | the reading holds one ID view |
| camera paths | a 60 s film: one keyed shot, the camera dollied 12 m along a line by a channel, aimed at a 2 m statue, 17 pillars 1.5 m behind its path, a floor and 80 props | camera.framing's `paths_ms` | 50 | 1,801 checked times (60 s at 30 Hz, its ends included); the path readings include clearance |

Verdict calls per run: seven (one left out) for all but the film, which has two (one left out).

## Readings where the issue leaves a choice (mine)

- **"compared with the merge base".** The criterion gives each budget as an absolute limit, and `judgeLimit` judges
  five runs against a limit. I judge the change's own runs against each limit and run nothing on the merge base.
- **"in the local preflight".** The preflight runs the acceptance lanes, which build `deep-show` in the dev profile, as
  the root `Cargo.toml`'s comments say other budgets are read "off the dev binaries the acceptance tests run". So these
  budgets are read off that binary. Where a crate is too slow at the dev default, raising its `opt-level` in the root
  `Cargo.toml` (as #96, #160, #1486 and #1935 did) is the implementer's to do.
- **What each budget times.** The issue names no surface for a part's time. Each reading is the `timing` the verdict's
  requirement row carries: the whole check's `check_ms` for the cheap checks, the scene audit and geometry.shading
  ("counts 100,000 triangles" read as the check run on a 100,000-triangle mesh, its hidden faces and quad pairing
  included); camera.framing's `occluded_ms` and `paths_ms` for the occluded share and the camera path measures;
  render.exposure's `gpu_ms` and `readback_bytes` per checked time for the pixel check; render.review's `id_view_ms` for
  the ID view.
- **"the cheap loop checks".** The loop kinds that run on evaluated data and draw nothing, on a scene of that kind:
  scene.scale and camera.framing, summed per verdict. geometry.shading has its own budget, and the animation kinds need
  clips the 1,000-item scene doesn't hold.
- **"off the UI thread".** `deep-show run` is a headless process with no UI thread; the checks run in it.
- **"a few kilobytes"**: at most 8,192 bytes per checked time. It is a count, the same on any machine, so it is asserted
  on every run and not given to `judgeLimit`.
- **"a 60 s film"**: one 60 s keyed shot whose camera a channel moves along a line, so every span between samples can be
  bounded; a film of more shots, glides or moves is not timed here.
- **Frame size.** The issue names none for the pixel check or the render-back; 640 × 360, the loop's own default size
  for a document with none, is used.
- **Warm-up.** One whole run before the five, and the first verdict of each run left out.

## The wrong program

`twins/decides-by-load/lines.json` (named in `twins.json` under `#457.5b7ca30a`) replaces `judgeLimit`'s three lines
that read `idle` with three that read `loads`: a run is loaded, and the result INCONCLUSIVE, when its one-minute load at
its start or end is at or above `cpus().length`, and `idle` is ignored. Its `find` lines match once in the export's
`scripts/benchmark.mjs`, and the result parses (`node --check`). Under it, with the load pinned above the cores, every
test on a fit reference Mac whose runs each left a core or more idle reads INCONCLUSIVE and fails at its assertion
"INCONCLUSIVE on a fit reference Mac with every run leaving a core or more idle". The tests import
`scripts/benchmark.mjs` at run time, so the twin reaches them. No twin is planted for a slow check: a slow program can
only be shown on a reference Mac with cores to spare.

## What the implementer provides outside this folder

The surfaces these tests read, as the base export already has them: `deep-show run` with stored documents, claims and
`verdict`; each loop requirement row's `timing` with the keys above; camera.framing's `results` (one per checked time,
each with `occluded` items and their `points`, the first with `paths`); geometry.shading's per-item `triangles`; the
`review_model` stub; and `scripts/benchmark.mjs`'s `judgeLimit`, `idleMark`, `idleSince`, `fingerprint` and
`references`.

## What this suite does not prove

- That the same budgets hold on a release build: they are read off the dev binary the lanes build.
- The merge base's own times; see the reading above.
- A scene or film unlike these fixtures: the costs grow with items, kept items, triangles, frame size and shot length.
- The issue's other criteria, which other suites cover.
