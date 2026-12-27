# #1269 evidence: road traffic

Every number is read from `deep-logic` and from headless Chrome on the blind suite's own scenes (`tests/acceptance/1269/scenes.ts`), over the calls the suite makes. The film and stills are frames `deep-show` exported from a canvas document with that network.

## The network

6 × 4 blocks of 160 m, every street 50 km/h and two lanes. One pair of avenues is one-way, one north and one south. Twelve junctions have signals (30 s green, 4 s amber, 2 s all-red a phase). The movement h0_1 → v1_1 at j1_1 is removed. A streetcar line runs the middle street from west to east with 6 stops of 20 s, one streetcar every 10 minutes. The check makes 152 lanes of it. Sixteen entry edges carry counts per quarter hour, 2,320 vehicles in the hour.

- `traffic.mp4`: three shots of the running map: the whole grid from 5:00 to 7:00, the signalled streets nearer from 5:30 to 6:30, then one street from 2:15 to 3:20, where the first streetcar waits at a red, dwells and holds the car behind it. They run at 10, 6 and 3 times real speed, as the strip under each frame says.
- `grid.png`, `lights.png`, `street.png`: frames of the same three shots, at 5:20, 5:36 and 2:55. Light grey vehicles drive, red ones wait at a light, amber ones queue, blue ones dwell at a stop; the streetcar is green while it drives. The bar at each stop line shows that approach's light.
- `counts.png`: given and counted at the 16 edges.
- `stop-line.png`: the two stop-line cases.
- `web.png`: the same street at 2:55 in the exported web page, in headless Chrome, above the page's own Share button. The page has no bars at the stop lines: their lights never come to rest, and the page export needs a state at rest. Its 1920 × 1080 picture equals the app's picture of that document in every pixel.

## The hour

36,000 steps of 0.1 s, seed 1269: 2,361 vehicles entered, 2,288 left, up to 156 at once (read every 10 s).

| Rule | What it holds | Result | Steps read | Fails |
|---|---|---|---|---|
| `roads.red` | no vehicle crosses a stop line on red, or on amber when it could have stopped | PASS | 36,000 | 0 |
| `roads.clear` | no two vehicles overlap; at a standstill none is nearer than its least gap | PASS | 36,000 | 0 |
| `roads.lanes` | none drives a one-way lane backwards or takes a removed movement | PASS | 36,000 | 0 |
| `roads.conserve` | entered = left + present | PASS | 36,000 | 0 |
| `roads.stuck` | none waits longer than 180 s, red lights and dwelling streetcars aside | PASS | 36,000 | 0 |
| `roads.counts` | every counted edge within GEH 5 | PASS | 36,000 | 0 |
| `roads.dwell` | every streetcar dwells its 20 s at every stop | PASS | 36,000 | 0 |

| Edge | Given | Counted | GEH |
|---|---|---|---|
| e0 | 120 | 135 | 1.33 |
| e1 | 160 | 144 | 1.30 |
| e2 | 140 | 156 | 1.32 |
| e3 | 120 | 116 | 0.37 |
| n1 | 120 | 113 | 0.65 |
| n3 | 240 | 253 | 0.83 |
| n4 | 140 | 131 | 0.77 |
| n5 | 120 | 114 | 0.55 |
| s1 | 140 | 140 | 0.00 |
| s2 | 260 | 282 | 1.34 |
| s4 | 120 | 112 | 0.74 |
| s5 | 120 | 115 | 0.46 |
| w0 | 120 | 125 | 0.45 |
| w1 | 140 | 143 | 0.25 |
| w2 | 120 | 144 | 2.09 |
| w3 | 140 | 132 | 0.69 |

The largest GEH is 2.09.

## Stop lines

- **Red.** A car starts 120 m out at 50 km/h. It stands 0.20 m before the line and is never nearer than 0.20 m.
- **Amber, too near to stop.** The light turns amber with the car 50.0 m out at 50.0 km/h; at 1.5 m/s² it needs 64.3 m. It goes on, and its rear is 36.1 m past the junction when all-red ends.
- **Amber, room to stop.** The same car 75.0 m out brakes, and is still 6.2 m before the line at 12.4 km/h when all-red ends.

## Planted libraries

The suite's crossing, 9,000 steps. The reference library passes every rule there.

| Library | Fails | Its first fail |
|---|---|---|
| `roads_ignores_red`, which ignores red lights | `roads.red` | vehicle 1, step 227: crosses the stop line of south at cross on red |
| `roads_drives_backwards`, which lets a vehicle drive the one-way street backwards | `roads.lanes` | vehicle 9, step 284: faces against south |
| `roads_drops_vehicle`, which drops a vehicle in the junction | `roads.conserve` | vehicle 6, step 425: vanishes at south, where none leaves |
| `roads_no_dwell`, which does not dwell at stops | `roads.dwell` | vehicle 0, step 115: dwells 0.0 s at stop before, not 20.0 s |

## Demand

- With the south entry's counts 20% higher (900 → 1,080 in the hour), that edge counts 862 → 1,043, GEH 1.14.
- With no plan the crossing runs 2 phases by approach axis, listed `certainty: "inferred"`: 30 s green, 5 s amber, 2 s all-red; 30 s green, 5 s amber, 2 s all-red.

## Hashes

The crossing with a streetcar every 60 s, 1,500 steps, in two `deep-logic` processes and twice in headless Chrome 159.0.0.0: all 1,500 step hashes are the same in the four runs.

| Step | Hash, both app runs and both Chrome runs |
|---|---|
| 0 | `08636bbe5db4f6cf` |
| 150 | `9b8eed1630e90147` |
| 300 | `b8f55a8de657dfef` |
| 450 | `f9be2bff0b48a0bc` |
| 600 | `8be7fc260d3a9e74` |
| 750 | `0048de8fc6d7d05e` |
| 900 | `6fb6570b0384fae8` |
| 1,050 | `41709958de5929ad` |
| 1,200 | `b6095688649fc2d9` |
| 1,350 | `d1795e4258c21c0c` |
| 1,499 | `cf5d5fbacd635169` |

## Step budget

2,080 seated cars on ten four-lane avenues, their lights inferred. The step meter's fuel times the time per unit of fuel the logic module keeps for each host, so the machine's load doesn't change it:

| Where | Busiest step | Fuel | Time | Budget |
|---|---|---|---|---|
| the app | 33 | 3,297,456 | 0.65 ms | 2 ms |
| headless Chrome 159.0.0.0 | 19 | 3,297,075 | 0.66 ms | 4 ms |
