# Acceptance tests for #477's first criterion: rays in the combined envelope

Written blind from issue #477, the issues it leans on (#404, #1903, #475, #476), their design sections and base commit
`590cd351f8`, by a job that saw no implementation. Nobody edits these files; a dispute goes to a blind redraft.

Criterion `AC1 #477.81ef88eb`: "In the combined envelope (#404), with ray-traced light on beside every other pass, the
scene holds the envelope's totals on the reference Mac, the runs on the M1, the M3 and any later Mac at hand, such as an
M5, recorded as readings beside it, with each moving frame's top-level rebuild counted in its frame time".

## What each test does

| File | Test | Fails on |
|---|---|---|
| `ac1-top-level.test.ts` | A 1 s envelope at 1280 × 720. The scene's timed passes hold the ray passes beside skin, hair and subsurface. Each of the 5 × 60 timed frames moves twelve boxes, times its top-level rebuild, and has a GPU time equal to what all its passes cover; each run's p95 is its frames' p95, an invalid frame counted as over. | the base, whose frame time lists no ray pass and no rebuild |
| the same | The planted `frame_time_leaves_out_top_level` fails that check, naming the frame and the rebuild. | a check that doesn't read the rebuild |
| the same | `docs/evidence/477/envelope.json` holds the reference Mac's runs and, beside them, the M1's and the M3's as readings with no verdict. | no record, a reading with a verdict, a run taken without rays |
| `ac1-totals.timed.test.ts` | The scene at the reference Mac's full screen, five 60 s runs after 60 warm-up frames, under a timed grant: p95 within the showpiece class's 10 ms and GPU memory within its 512 MB. | a scene refused, over 10 ms in all five runs, or over 512 MB |

The first three read no clock of their own: they compare the numbers in one reply with each other. The timed one turns its
reading into PASS, FAIL, BLOCKED or INCONCLUSIVE in `judgeTotals` and asserts on that status. It is INCONCLUSIVE off a
reference Mac in its conditions, with under one core idle, or with other processes using over 5% of the GPU or unread.
A memory total over the class fails whatever the load, since bytes don't depend on it.

The totals are the ones the design holds the scene to: "its p95 frame time and GPU memory stay within the showpiece
class". Input on screen needs a display or a stub and has its own proof (#1903 AC3); the calibration metrics have limits
only the owner sets.

An M1 or M3 with no recorded run leaves the third test INCONCLUSIVE, never passed. It is a test of its own so that a Mac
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

## Assumed surfaces

The base has the `envelope` call and none of these; each is the nearest extension of what it has.

1. `fixtures[].frame_time.passes[]` lists the ray passes under the names the renderer already gives them:
   `{"item": null, "name": "scene3d.rays", "p95_ms": n}`, and the same for `scene3d.ray_light` and `scene3d.probe_trace`.
2. The top-level rebuild is a timed pass of its own there: `{"item": null, "name": "scene3d.rays_top_level", "p95_ms": n}`.
3. With `report: ["frames"]`, each row of `frames[]` keeps its fields and gains `gpu_ms: number`, the frame's GPU time as
   its run's p95 reads it, and `passes: [{"name": string, "begin_ms": number, "end_ms": number}]`, every pass the frame
   timed, on one clock per frame. `gpu_ms` is the length of the union of those intervals, the meter's own rule.
4. `--planted frame_time_leaves_out_top_level`: the frame still logs its `scene3d.rays_top_level` interval, and `gpu_ms`
   and the run's p95 are taken over the other passes alone.
5. `docs/evidence/477/envelope.json`: `{"reference": Run, "readings": [Run]}`. A run that was taken is
   `{"device": {"model": string, "chip": string}, "runs": [{"p50_ms", "p95_ms", "p99_ms"} × 5], "peak_bytes": number,
   "passes": [pass names]}`, with no `verdict`. One that wasn't is `{"device": {"model": null, "chip": "Apple M1"},
   "not_run": "<why>"}`.

## Run it

```
node node_modules/typescript/bin/tsc -p tests/acceptance/477-redraft-ac1/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/477-redraft-ac1 ac1-top-level --testTimeout=7200000 --hookTimeout=7200000
npx vitest run --root tests/acceptance/477-redraft-ac1 ac1-totals --testTimeout=7200000 --hookTimeout=7200000
```

The timed file asks for its own timed grant, so it isn't started under another.
