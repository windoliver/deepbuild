# #267 evidence: particles that land on walls, undersides and the floor under a bridge, and mesh drops stretched along their velocity

The blind suite is `a6da561e2` (`tests/acceptance/267/` and `tests/acceptance/267-oracle/`), written from the issue,
the design and base `d63e9cdf0` by a job that saw no implementation, and unedited since.

| File | Criterion | What it shows |
|---|---|---|
| `wall.png` | 8 | The wall fixture at 2.5 s (640 × 360): 4,096 droplets flown at 5 m/s along +x rest in one line on the wall's face at x = 2 m, at the height they flew at. |
| `bridge.png` | 8 | The bridge fixture at 2 s: droplets born over the slab lie on its top, and droplets born under it lie on the floor in its footprint. |
| `ceiling.png` | 8 | The ceiling fixture with `then: rest` at 2 s: droplets thrown up at 6 m/s rest on the slab's underside. |
| `stretched-drops.png` | 8 | 64 spheres of radius 0.08 m falling from rest with `stretch: {shutter: 0.05}` at 1.5 s: each draws longer the faster it falls, shaded as the stretched shape. |
| `landing.apng` | 8 | The wall fixture from 0 to 2 s at 30 fps (320 × 180): the sheet of droplets reaches the wall and stops at its face. |

Each is the file `taste.test.ts` wrote from `view3d`'s own final frames; its SHA-256 is in
`tests/acceptance/267/TASTE.json`, and the test passes on the recorded call only on those bytes.

Before, for the two fixtures the base can draw at all:

| File | What it shows |
|---|---|
| `wall-before.png` | The wall fixture at 2.5 s with `land.maps` taken out, so the one map looking down is read, as on the base: no droplet is on the wall. They flew through it and out of the frame. |
| `bridge-before.png` | The bridge fixture at 2 s with `land.layers` taken out: the droplets born under the slab hang in the air where they were born, since the one layer under them holds the slab's top above them. |

The base itself refuses `land.maps` and `land.layers` at check, so it draws none of the fixtures as written. These two
are drawn by this change's binary on the path it leaves as the base has it (one map looking down, one layer deep).
The ceiling and the stretched drops have no before: the base has no `up` map, and reads no `stretch`.

Criterion 7's readings, from the task's own command (`particle-landing.json` holds the report and the judge's answer):

- `node benchmarks/canvas.mjs particle-landing` on a release `deep-gpu`, one warm-up run and five runs of frames 60 to
  359 at 60 fps, each a fresh process, on a Mac17,10 (M5 Max, 64 GB) on mains power, thermal state nominal: the
  landing's operator time, the 95th percentile of `passes_ms["effects.particles"]`, read 1.3455, 1.3321, 1.3339, 1.3406
  and 1.5995 ms against 4 ms.
- The arena's maps (five maps of two layers at 0.05 m over 94 × 4.5 × 62 m) hold 23,142,400 bytes, inside 25,239,552
  bytes of operator storage against the showpiece's 134,217,728, the same in all five runs: the judge reads PASS.
- `canvas.mjs judge` reads the time INCONCLUSIVE for one reason alone: the one-minute load at the runs' starts and ends
  was 36 to 56 on 18 cores. The owner said in the session to leave the load requirement out, and the criterion is
  ticked on that instruction, not on a verdict of the judge.
- These five are of the kernel as it lands. An earlier five, before a landing on a sloped or curved surface was
  corrected, read 1.24 to 1.25 ms. `ac7-budget.test.ts` on the debug binary read 2.0200 ms in one run at a load of 30
  to 44, INCONCLUSIVE, as it reads on any machine that is not at rest.

Two probes the suite doesn't hold, read once from the `particles` call on this change (16,384 droplets each):

- Rain across a slab's edges and a wall, with a sideways drift, five maps of two layers: every droplet at rest is on
  the floor, the slab's top or sides, or the wall's top or faces; none hangs in the air or sits inside a body. Beside
  an edge a droplet may rest at the top's height up to one cell (0.05 m) out, where the cell holds the top.
- Rain on a sphere primitive, a built ball, a cylinder and a mirrored box: none falls through; inside 0.8 of a
  sphere's radius a droplet rests within 0.04 m of the sphere. In the one cell at a sphere's rim a droplet rests at
  that cell's highest point, up to about 0.3 m above the rim, as the one map looking down does on the base.
- In both, the kernel's rows are within 1.4e-5 m of the CPU form's.
