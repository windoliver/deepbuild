# Acceptance tests for #477's first criterion: rays in the combined envelope

Written blind from issue #477, the issues it leans on (#404, #1903, #475, #476), their design sections and base commit
`590cd351f8`, by a job that saw no implementation. Nobody edits these files; a dispute goes to a blind redraft. Three
surfaces were given to that job after its first draft, as facts fixed by the suite for the issue's other criteria: the
rebuild's pass name, the planted program and the record's shape (Given surfaces). It didn't read that suite.

Criterion `AC1 #477.81ef88eb`: "In the combined envelope (#404), with ray-traced light on beside every other pass, the
scene holds the envelope's totals on the reference Mac, the runs on the M1, the M3 and any later Mac at hand, such as an
M5, recorded as readings beside it, with each moving frame's top-level rebuild counted in its frame time".

## What each test does

| File | Test | Fails on |
|---|---|---|
| `ac1-top-level.test.ts` | A 1 s envelope at 1280 × 720. The scene's timed passes hold the ray passes beside skin, hair and subsurface. Each of the 5 × 60 timed frames moves twelve boxes, times its top-level rebuild, and has a GPU time equal to what all its passes cover; each run's p95 is its frames' p95, an invalid frame counted as over. | the base, whose frame time lists no ray pass and no rebuild |
| the same | The planted `ray_rebuild_untimed` fails that check, naming the frame and `scene3d.rays_build`, the one pass its lists lack. | a check that doesn't read the rebuild |
| the same | `docs/evidence/477/envelope.json` holds the reference Mac's run with its verdict and, beside it, the M1's and the M3's as readings with none. | no record, a measured row with no numbers, a reading with a verdict, a PASS over the class's totals |
| `ac1-totals.timed.test.ts` | The scene at the reference Mac's full screen, five 60 s runs after 60 warm-up frames, under a timed grant: p95 within the showpiece class's 10 ms and GPU memory within its 512 MB. | a scene refused, over 10 ms in all five runs, or over 512 MB |

The first three read no clock of their own: they compare the numbers in one reply with each other. The timed one turns its
reading into PASS, FAIL, BLOCKED or INCONCLUSIVE in `judgeTotals` and asserts on that status. It is INCONCLUSIVE off a
reference Mac in its conditions, with under one core idle, or with other processes using over 5% of the GPU or unread.
A memory total over the class fails whatever the load, since bytes don't depend on it.

The totals are the ones the design holds the scene to: "its p95 frame time and GPU memory stay within the showpiece
class". Input on screen needs a display or a stub and has its own proof (#1903 AC3); the calibration metrics have limits
only the owner sets.

An M1 or M3 with no measured row, a `BLOCKED` one included, leaves the third test INCONCLUSIVE, never passed. It is a test of its own so that a Mac
nobody has can't hide what the others show.

## The scene

`scene.ts` takes #482's generated head (skin through the pre-skin, a subsurface face, 50,000 hair strands, a turning
clip, a casting sun, a sky) and adds what the envelope names: `light_policy` with rays on auto and all four effects, a
casting lamp, a polished stand that reflects, an irradiance probe grid, a fog volume, twelve boxes that cross the stand
over the 60 s so every frame moves, a physics world of eight falling cubes, a line of text, and a look with frame
history, ambient occlusion and a filmic tone map. Narration and music have no GPU pass and the `envelope` call takes none.

The timed scene leaves the fog volume out. At 3472 × 2266 the check refuses it before anything draws: "GPU 12.418 ms past
10 ms, GPU memory 708.080 MB past 512 MB". The volume runs beside the rays in the 1280 × 720 scene, which the check takes.

Rays draw only from a `deep-gpu` built with `--features test-seam` and run with `--ray-verdicts <file>`, as in #476.

## Given surfaces

1. `scene3d.rays_build` is the work that builds or refits acceleration structures in a frame, the top level's rebuild
   included, timed like any other pass: a key of a frame's `passes_ms`, a row of the envelope's `frame_time.passes` and
   part of `gpu_ms`. A frame in which nothing moved lists no such pass; in this scene every frame moves.
2. `--planted ray_rebuild_untimed` builds the structures outside any timed pass, so the envelope and `passes_ms` leave
   them out.
3. `docs/evidence/477/envelope.json` is `{"issue": 477, "machines": [{"chip": "Apple M5 Max", "role": "reference",
   "status": "measured", "frame_p95_ms": number, "gpu_memory_bytes": number, "verdict": status}, ...]}`. A row for another
   chip has no `role: "reference"` and no `verdict`; one not at hand has `"status": "BLOCKED"`.

The record has no field for its passes or its five runs, so this suite can't tell from it that rays were on. The timed
test shows that for the run it takes itself.

## Assumed surfaces

The base has the `envelope` call and none of these; each is the nearest extension of what it has.

1. `fixtures[].frame_time.passes[]` lists the ray passes under the names the renderer already gives them:
   `{"item": null, "name": "scene3d.rays", "p95_ms": n}`, and the same for `scene3d.ray_light` and `scene3d.probe_trace`.
2. With `report: ["frames"]`, each row of `frames[]` keeps its fields and gains `gpu_ms: number | null`, the frame's GPU time as
   its run's p95 reads it (null when invalid), and `passes: [{"name": string, "begin_ms": number, "end_ms": number}]`, every pass the frame
   timed, on one clock per frame. `gpu_ms` is the length of the union of those intervals, the meter's own rule.

## Run it

```
node node_modules/typescript/bin/tsc -p tests/acceptance/477-redraft-ac1/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/477-redraft-ac1 ac1-top-level --testTimeout=7200000 --hookTimeout=7200000
npx vitest run --root tests/acceptance/477-redraft-ac1 ac1-totals --testTimeout=7200000 --hookTimeout=7200000
```

The timed file asks for its own timed grant, so it isn't started under another.
