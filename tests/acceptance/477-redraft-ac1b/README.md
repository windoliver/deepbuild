# Acceptance tests for #477, criterion 1, second blind redraft: the combined envelope with rays on

Written blind, before any implementation was seen, from issue #477 (its first criterion, `AC1 #477.81ef88eb`), #404,
#1903, #475 and #476, the design (`docs/canvas-primitives.md`: Light: ray traced, Frame budget; the issue's own
sections) and base commit `590cd351f8`. No other branch, worktree or pull request was read. The implementer never edits
these files; a dispute goes to this job's blind redraft (AGENTS.md, Proof).

These names were handed to this job as contract facts, and are used as given: the pass `scene3d.rays_build`, the planted
program `ray_rebuild_untimed`, the record `docs/evidence/477/envelope.json` and the frame log's `gpu_ms` and `passes`.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/477-redraft-ac1b ac1-rebuild \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs timed --wait 60 -- npx vitest run --root tests/acceptance/477-redraft-ac1b ac1-totals \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/477-redraft-ac1b/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`, the timed one in release. `lane.json` runs the
folder alone and the timed file under a timed grant.

## Criterion to tests

| File | Test | The wrong program it fails on |
|---|---|---|
| `ac1-rebuild.test.ts` | Five 1 s runs at 960 × 600, no clock judged. The run raises no device error; the scene's `frame_time.passes` lists the rays' passes, the rebuild, and skin, hair, volume, frame history and text; each of the 300 timed frames lists `scene3d.rays_build` with some time, and its GPU reading equals the time its passes cover, the rebuild among them | A build that loses frames when rays meet strands (the base), one that draws the rays or the rebuild outside any timed pass (the base), one that lists the rebuild and leaves it out of `gpu_ms` |
| `ac1-rebuild.test.ts` | The planted twin `ray_rebuild_untimed` fails both checks: the scene's passes and run 1 frame 0 lack `scene3d.rays_build` | |
| `ac1-totals.timed.test.ts` | Five 60 s runs full screen on this reference Mac: `judgeTotals` reads PASS on 10 ms of GPU at p95 and 512,000,000 bytes of GPU memory, with the same passes listed; the reading is written to the record | A scene over either total, or one that meets them with a pass missing |
| `ac1-totals.timed.test.ts` | The record holds a measured reading from an M1 and an M3, with no role and no verdict | A record with a Mac missing or unrun (BLOCKED), or that judges another Mac (FAIL) |

`judgeTotals` gives FAIL for a missing pass or for memory over its limit; INCONCLUSIVE off the M5 Max, out of the
reference conditions, with the GPU's other users over 0.05 of the run or unread, or with under one core idle; otherwise
the envelope's own five-run verdict. Tests assert the status is PASS, so INCONCLUSIVE and BLOCKED are red.

## Assumed surfaces

1. **The envelope's frame log.** With `report: ["frames"]`, each row of the reply's `frames` keeps the base's fields and
   gains `"gpu_ms": number | null` (the frame's GPU reading, null when its timestamps are invalid) and `"passes":
   [{"name": string, "begin_ms": number, "end_ms": number}]`, every interval on one clock. `gpu_ms` is the time the
   union of those intervals covers. The field names are given; that an invalid reading is null is this job's reading.
2. **Pass names in the envelope.** The scene row's `frame_time.passes` names the passes inside the 3D scene as
   `view3d`'s `passes_ms` does at the base: `scene3d.rays` (shadows and ambient occlusion), `scene3d.ray_light`
   (reflections and bounce light), `scene3d.volumes`, `scene3d.labels`, beside today's `preskin`, `scene3d.strands`,
   `scene3d.subsurface_share`, `scene3d.subsurface_spread` and `look.history`.
3. **`scene3d.rays_build`** (given): the work that builds or refits acceleration structures in a frame, the top level's
   rebuild included, timed like any other pass; a key of a frame's `passes_ms`, a row of `frame_time.passes` and part of
   `gpu_ms`. A frame in which nothing moved lists no such pass.
4. **`--planted ray_rebuild_untimed`** (given): builds the structures outside any timed pass, so no list holds it.
5. **`docs/evidence/477/envelope.json`** (given): `{"issue": 477, "machines": [{"chip": "Apple M5 Max", "role":
   "reference", "status": "measured", "frame_p95_ms": ms, "gpu_memory_bytes": bytes, "verdict": status}, …]}`; rows of
   other chips have no `role` and no `verdict`, and one not at hand has `"status": "BLOCKED"`. The timed test writes the
   row of the Mac it runs on, keeps the others, and adds a BLOCKED row for an M1 or M3 the record lacks. This job's
   choice: `frame_p95_ms` is the median of the five runs' p95, and a run with no whole reading is written BLOCKED.

`--ray-verdicts` plants both classes as `yes`, so an M1, whose class is emulated, gives a reading with rays on.

## Readings

- **Every other pass** is the design's list: skin and hair, a volume, frame history, a physics world and text around
  #482's generated head, which has a subsurface face, 50,000 strands and a skinned turn. Narration runs no GPU pass.
- **The envelope's totals** are frame time and GPU memory, as #173's and #482's envelope tests read them. Input on
  screen, the third, is #1903's own and needs a display seam this call lacks.
- **Moving frame**: a box carried along the stand for all 60 s moves something in every frame.
- **The document's size** is 2560 × 1600, played at the display's 3472 × 2266, as #2692's redraft does: at the display's
  own size the base's check refuses the fog volume by its estimate (12.0 ms and 692 MB).
- **The M1 and the M3** are both needed; "at hand" is read as qualifying only the later Macs. Neither is here, so that
  test stays BLOCKED until they are run.
