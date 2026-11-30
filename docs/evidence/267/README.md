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

Readings, each one run on a loaded machine (not a reference Mac at rest), so none is a budget result:

- The arena's maps (five maps of two layers at 0.05 m over 94 × 4.5 × 62 m): 23,142,400 bytes, inside 25,239,552 bytes
  of operator storage against the showpiece's 134,217,728.
- The landing's operator time for 65,536 particles, the 95th percentile of `passes_ms["effects.particles"]` over 300
  frames of the debug binary: 1.6300 ms against 4 ms, at a one-minute load of 60.57 to 43.58 on 18 cores, on battery,
  thermal state fair. `ac7-budget.test.ts` reads INCONCLUSIVE there.
