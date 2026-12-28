# Blind redraft of #457's ac9-budgets.test.ts under #3227's qualified keys

This folder holds one file, #457's `ac9-budgets.test.ts` (criterion `#457.5b7ca30a`, the loop's budgets), redrafted so
that its render.review row is judged by a reviewer key that #3227's review kit has qualified. It was written by the job
that redrafted `tests/acceptance/456-redraft-3227/`, from the same reading; that folder's README lists what was read and
the surfaces assumed. It never saw an implementation of #3227.

The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job
(design: Dogfooding).

## Why a redraft

The file reads the ID view's cost from render.review's row on #456's review room (`timing.id_view_ms`), with a stub
model, `review_model: {name, replies}`, that no kit run ever qualified. Under #3227's criterion 5 that row is BLOCKED
`unqualified` with no reading, so no ID view is drawn and the reading is never taken: the test fails for that reason
alone. The redraft keeps the criterion, the test's title, every limit, fixture and reading, and qualifies the key first.

## Which file it runs in place of

| This file | Runs in place of | Criterion |
|---|---|---|
| `ac9-budgets.test.ts` | `tests/acceptance/457/ac9-budgets.test.ts` | `#457.5b7ca30a` |

The swap is the implementer's: it adds
`redrafted['tests/acceptance/457/ac9-budgets.test.ts'] = 'tests/acceptance/457-redraft-3227/';` to
`scripts/lanes-lists.mjs`. This folder's `lane.json` lists the file in `timed`, so `scripts/lanes.mjs` times it in the
local preflight, and the test checks that for its own path. The rest of `tests/acceptance/457/` runs as it does.

## What changed

- #456's review room, claim and quiet reply come from `../456-redraft-3227/helpers.ts`, with the kit's helpers there;
  #457's fixtures, builds and perf judge still come from `../457/helpers.ts`.
- The kit is listed once, on the debug build, and a stub naming every plant and nothing else is built from it.
- Each reading's process gets its own fresh evidence folder, as before, and a process before it runs `kit_run` on that
  folder with the same `review_model` (`qualified`). The kit run is kept with the folder's evidence store, so the timed
  process that follows is qualified by it. The timed process is #457's own, its `review_model` gaining `version`,
  `prompt` and `kit_replies`.

## What the file asserts

#457's file opened with this as a comment block; the comment ratchet allows none in a new suite, so it is here and the
code carries none.

The criterion, `#457.5b7ca30a`: "Budgets, on the reference Mac in the local preflight, compared with the merge base:
the cheap loop checks of a 1,000-item scene run in under 100 ms off the UI thread, the scene audit within 500 ms per
1,000 parts, a pixel check adds under 0.2 ms of GPU and a few kilobytes of readback per checked time, the occluded share
of 10 kept items at 64 samples each takes under 5 ms, geometry.shading counts 100,000 triangles in under 50 ms, and the
ID view adds under 2 ms to a render-back; the camera path measures of a 60 s film take under 50 ms".

Fixtures (#457's `helpers.ts`), each the one deliverable of a claim of alpha's, all judged in one `deep-show run` per
reading:

- `bigScene`: a still 1,000-part scene (a plate and 999 0.3 m boxes on it), ten boxes kept as the collection `hero`;
  its requirements `scene.scale`, `camera.framing` keeping the ten (occluded share at 64 samples), the scene audit
  `{kind: geometry.audit, scope: scene, support: {floating: [plate]}}` and `render.exposure` on `hero`;
- `torusDoc`: a closed torus of exactly 100,000 triangles, `geometry.shading`;
- `longFilm`: a 60 s keyed shot circling a kept fountain, `camera.framing` keeping it;
- #456's review room with its render.review claim, the stub answering QUIET.

Readings, each from its row's `timing`, in ms unless said: the cheap loop checks are scene.scale's `check_ms` plus
camera.framing's `check_ms` (< 100); the scene audit is geometry.audit's `check_ms` (< 500); the pixel check is
render.exposure's `gpu_ms` ÷ `times` (< 0.2), and `readback_bytes` ÷ `times` is at most 8,192 bytes on every machine and
run; the occluded share is camera.framing's `occluded_ms` ÷ its checked times (< 5); geometry.shading is its `check_ms`
(< 50); the ID view is render.review's `id_view_ms` (< 2); the camera paths are the film's `paths_ms` (< 50).

The test first takes every reading once on the debug build, on any Mac: every row but render.review's decided, every
reading present, each of the ten kept boxes with an occluded share, the film with clearance readings, the readback
within its count. Then `scripts/lanes.mjs` must list this file in `timed`. Then the perf lane's `judgeLimit`
(`scripts/benchmark.mjs`) says whether this machine can judge a timing now (a reference Mac on mains power, Low Power
Mode off, thermal state nominal, the load under the core count); if not, INCONCLUSIVE before a release build. If so,
`full` is built in release, one warm-up process runs, then five fresh processes, each held to the debug run's checks,
and `judgeLimit` judges each reading over the five with each run's load at its start and end: a FAIL fails, anything
but PASS is INCONCLUSIVE, never a pass. "Off the UI thread": `deep-show run` is headless. "Compared with the merge
base": the preflight's edit guard runs this file on the merge base too, where its debug run fails. Wrong programs: the
base (no such timings); a reading over its limit on the reference Mac; a readback over 8 KiB per checked time; a timing
taken where the work doesn't run.

## Readings

- **The kit run happens before the timed process, not inside it.** A kit run draws every kit frame on Metal and takes on
  the order of a minute. Run inside the timed process it would warm the GPU and the caches before the checks it times;
  run in an earlier process on the same evidence folder it leaves the timed process as #457 runs it, and each run's
  load reading, taken at the timed process's start and end, brackets that process alone.
- **Nothing else is read from the kit run.** The budgets are #457's; a kit run whose `not_read` isn't empty fails the
  test before any timing, with its table.

## Run it

```sh
npm ci --ignore-scripts
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/457-redraft-3227 --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/457-redraft-3227/tsconfig.json
```

Off a reference Mac at rest every reading is still taken on the debug build, then the test fails `INCONCLUSIVE:`, never
passes. `BASE-FAILURE.txt` holds the run at the base.
