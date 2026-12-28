# #5196 evidence

Release builds on a Mac17,10 (M5 Max), macOS 27.2, at rest by the run's own measure: 8.8 to 14.7 cores idle and
`gpu_others` at most 0.001 over each run. `readings.json` holds five calibration runs: each graph's charged 95th
percentile in ns a pixel (the largest of its five runs), its estimate at the base, under the additive table this
branch first fitted, under the first roofline table (a526d5886c) and under the roofline it ships (2e408e437f, as
the shipped build's calibrate reply gives them, with noise whole and halved), the blind suite's reading at
a526d5886c and the final run's at 6ade133c99.

| Reading | Protocol |
|---|---|
| `warm4a` | this branch's warm-up, straight after a release build |
| `warm4b` | this branch's warm-up, after 120 s idle |
| `warm5a`, `warm5b` | this branch's warm-up plus 1 s more per graph (not kept: it narrowed the scatter little and added 100 s a run) |
| `new1` | this branch's warm-up, op table and constants |

## Warm-up

At the base, graphs timed in the run's first 15 s read up to 1.6 times apart between two quiet runs (glow@1 0.081,
0.130 and 0.203 ns a pixel), and a graph's first timed run often held warm-up frames. Each graph now takes a sizing
run, then a warm-up run as long as a timed run; the run's first graph keeps going until the GPU has worked 20 s. Hot
and cold runs now read the first graphs within 0 to 8% of each other. Between quiet runs a graph still reads 7 to 15%
apart (10th to 90th percentile of the ratio, 0.86 to 1.30).

## Cost form

The owner picked the roofline (#5196, after the additive form was shown unable to meet the bound): a pass's estimate
is the larger of its work, op weights and fetches, and its write, a pass's 8 bytes a pixel or a compute operator's run
per element. Its arithmetic and fetches overlap the write, so the two don't add. The canvas reference's Operator cost
and limits says so.

## Op table and constants

Fitted by family on the five readings, maximising the worst row's distance from the bound. An add is held at
0.000002 ns, no family is cheaper, and the fx@1 rows are a tie-break. `fx.roughen_edges@1`'s new1 reading is left out
of the fit: it reads a third under its other four (0.0185 against 0.0221 to 0.0283).

| | Base | Additive (d31e4221b3) | First roofline (a526d5886c) | Roofline (2e408e437f) |
|---|---|---|---|---|
| Add, compare, select, texture read (units) | 1 | 1, texture 25 | 1 | 1 |
| Divide, square root | 4 | 65 | 297 | 340 |
| Transcendental | 8 | 119 | 263 | 226 |
| Noise octave (noise@1, cells@1; 3D noises scaled alike) | 180 | 1731 | 5200 | 5840 |
| fbm@1 octave | 180 | 1510, × 7.7 past two octaves | 4480, × 3.6 past two octaves | 4590, × 3.6 past two octaves |
| Noise with a period | as without | as without | × 1.1 | as without |
| ns a unit | 0.0002 | 0.0000023 | 0.000002 | 0.000002 |
| ns a fetch | 0.003 | 0.0018 | 0.00255 | 0.00235 |
| A pass's write (8 bytes a pixel) | none | 0.0086 ns a pixel, added | 0.0086 ns a pixel, the floor | 0.0118 ns a pixel, the floor |
| A compute operator's run | none | 0.0103 ns an element, added | 0.0139 ns an element, the floor | 0.0143 ns an element, the floor |

The worst row's distance from the 25% bound over the five readings, by what the fit holds:

| Form | Holds | Worst row |
|---|---|---|
| Additive | AC1 | 7.7% past |
| Additive | AC1, AC2 | 10.9% past |
| Roofline | AC1 | 1.7% inside |
| Roofline, first | AC1, AC2 | 1.5% past |
| Roofline | AC1, AC2, #466's AC1 | 6.7% past |
| Roofline, shipped | AC1, #466's AC1, AC2 on the four fbm fixtures | 0.3% inside |

The three bounds conflict at the pass floor:

- A nearly empty pass reads 0.0106 to 0.0113 ns a pixel (`fixture.hash@1`), and #466's AC1 needs its mosaic
  (`mosaic.dissolve@1`, 17 adds, a hash and two samples) within 25% of its declared 0.015, so the floor is at least
  0.0113.
- AC2 needs `fixture.noise@1`, a pass with one noise octave, estimated under 75% of its reading with the octave's
  weight halved, so under 0.0095. One octave adds about 0.0025 ns to a pass that reads 0.0126 to 0.0142, so halving it
  moves an honest estimate about a tenth, not a quarter. The first roofline met AC2 by putting the floor at 0.0086,
  under what an empty pass reads, which took #466's mosaic to 0.0086 (42% under 0.015) and failed #466's AC1.

The shipped table puts the floor at an empty pass's reading, 0.0118, and holds AC2 on the graphs with two or more
noise octaves. The owner amended AC2 to those six on 2026-12-15 (`#5196.c6bbcf65`, was `#5196.89a03c6e`; the issue's
Amendments section). Fitted with a period factor, it fits to 1.0, so `WRAPPED_NOISE_FACTOR` goes. Tried and not kept: fetch
cost split by filter (0.04% better), compute work at its own rate (no better once the outlier was out), rand@1 costed
apart from hash@1 (no better).

## Shipped and fixture graphs

With the shipped build's estimates, every graph is within 25% of every reading at rest (worst `fixture.math@1`,
24.7%). The rows at the edge are glow@1 and arc@1 over, and shadow.resolve@1, pixel_hash@1, `fixture.math@1` and
`fixture.fbm2@1` under, each 24.5 to 24.7% off on some reading: a fresh reading at rest can put one of them outside.
The last column is the final run at 6ade133c99 on a loaded machine (0.86 cores idle), set against the estimate: it
read every graph 1.02 to 4.1 times its largest quiet reading, and every graph outside the bound over its estimate.

| Graph | Costed by | Base | Additive | First roofline | Roofline | Readings at rest | Roofline vs readings | Final run, loaded |
|---|---|---|---|---|---|---|---|---|
| glow@1 | estimate | 0.3344 | 0.1222 | 0.1280 | 0.1260 | 0.1011–0.1095 | +15% to +25% | 0.1410 (−11%) |
| grid.ground@1 | estimate | 0.0946 | 0.0197 | 0.0318 | 0.0352 | 0.0286–0.0309 | +14% to +23% | 0.0489 (−28%) |
| shadow.resolve@1 | estimate | 0.0816 | 0.0292 | 0.0300 | 0.0282 | 0.0348–0.0375 | −25% to −19% | 0.0448 (−37%) |
| outline.select@1 | estimate | 0.0564 | 0.0277 | 0.0258 | 0.0238 | 0.0206–0.0216 | +10% to +15% | 0.0755 (−69%) |
| particles.sparks@1 | estimate | 0.1254 | 0.0174 | 0.0159 | 0.0156 | 0.0126–0.0130 | +20% to +24% | 0.0353 (−56%) |
| wave_field@1 | measurement | 0.0384 | 0.0130 | 0.0110 | 0.0119 | 0.0127–0.0149 | −20% to −7% | 0.0406 (−71%) |
| arc@1 | measurement | 0.0598 | 0.0145 | 0.0163 | 0.0182 | 0.0146–0.0162 | +12% to +25% | 0.0661 (−73%) |
| plume.haze@1 | measurement | 0.0880 | 0.0192 | 0.0252 | 0.0279 | 0.0282–0.0301 | −7% to −1% | 0.0372 (−25%) |
| points.video@1 | estimate | 0.0222 | 0.0134 | 0.0139 | 0.0143 | 0.0124–0.0128 | +12% to +16% | 0.0345 (−58%) |
| pixel_hash@1 | estimate | 0.0046 | 0.0122 | 0.0139 | 0.0143 | 0.0155–0.0190 | −25% to −8% | 0.0462 (−69%) |
| fixture.math@1 | estimate | 0.0404 | 0.0154 | 0.0179 | 0.0181 | 0.0219–0.0241 | −25% to −17% | 0.0246 (−26%) |
| fixture.taps@1 | estimate | 0.0804 | 0.0413 | 0.0411 | 0.0379 | 0.0367–0.0393 | −3% to +3% | 0.0548 (−31%) |
| fixture.hash@1 | estimate | 0.0038 | 0.0087 | 0.0086 | 0.0118 | 0.0106–0.0113 | +5% to +11% | 0.0283 (−58%) |
| fixture.noise@1 | estimate | 0.0368 | 0.0126 | 0.0104 | 0.0118 | 0.0126–0.0142 | −16% to −6% | 0.0367 (−68%) |
| fixture.noise_period@1 | estimate | 0.0368 | 0.0126 | 0.0114 | 0.0118 | 0.0149–0.0156 | −24% to −21% | 0.0392 (−70%) |
| fixture.fbm2@1 | estimate | 0.0728 | 0.0156 | 0.0179 | 0.0184 | 0.0227–0.0244 | −25% to −19% | 0.0312 (−41%) |
| fixture.fbm4@1 | estimate | 0.1448 | 0.1156 | 0.1290 | 0.1322 | 0.1419–0.1581 | −16% to −7% | 0.2732 (−52%) |
| fixture.fbm8@1 | estimate | 0.2888 | 0.2226 | 0.2581 | 0.2644 | 0.2797–0.3477 | −24% to −5% | 0.5509 (−52%) |
| fixture.fbm_elements@1 | estimate | 0.2174 | 0.1708 | 0.1935 | 0.1983 | 0.2061–0.2370 | −16% to −4% | 0.3409 (−42%) |
| blur.x@1 | measurement | 0.3044 | 0.0868 | 0.1187 | 0.1133 | 0.1117–0.1283 | −12% to +1% | 0.1927 (−41%) |
| blur.y@1 | measurement | 0.3044 | 0.0868 | 0.1187 | 0.1133 | 0.1114–0.1377 | −18% to +2% | 0.1782 (−36%) |

## Noise halved

With the noise@1 and fbm@1 weights halved, the shipped build names the six graphs with two or more noise octaves on
every reading at rest: the four fbm fixtures (48 to 62% under), plume.haze@1 (43 to 46%) and
`fx.turbulent_displace@1` (40 to 50%). With the weight whole, none of the six is outside on any of them (worst
`fixture.fbm2@1`, 24.6% under). It leaves the four one-octave graphs unnamed: arc@1 (15 to 24% under),
`fixture.noise@1` (6 to 16%), `fixture.noise_period@1` (21 to 24%; those two stay at the floor, so halving moves them
not at all) and `fx.roughen_edges@1` (12 to 42%). That is what the amended AC2 asks; AC2 as first written named every
graph that uses noise.

## Declared costs

- fx@1: each is its median reading of the five, rounded up to three figures, and raised to its estimate ÷ 1.25 where
  the check's floor is higher: channel_blur, compound_blur, unsharp, cartoon, choker and mosaic. Every one passes the
  check. Against the first roofline, mosaic is raised (0.0079 → 0.00948), bilateral_blur returns to its reading
  (0.0281 → 0.0273) and the five others follow their new estimates.
- `pixel_hash@1`, shipped: 0.01 → 0.016 ns an element. The blind suite's first run at ed6aa414ad was refused at it:
  the compute run floor, 0.0139, is more than 25% over 0.01, which was under its readings too (0.0155 to 0.019).
- Every other shipped declaration is at least twice its estimate, and the art pack's six are 1.6 to 2.9 times theirs.
  The check accepts all 76 art and fx operators.

On fx@1's 70 graphs, which the fit doesn't hold to the bound, 50 estimates are within 25% of the median reading
(26 at the base, 51 under the additive table, 15 under the first roofline); 14 are more than 25% under and 6 more
than 25% over.

## Pictures

On `refs/evidence/5196` at da80bb275a, listed in `media.json`:

- `calibration-ac1.png`: each of the 21 graphs' estimate ÷ its charged reading on the five quiet readings, at the
  merge base (18 outside the 25% band) and with this branch (none outside), with the run at a6d32e0763 as rings.
- `calibration-ac2.png`: the halved-noise estimates against the same readings: the six graphs with two or more
  noise octaves 40 to 62% under, the four one-octave graphs not named.
- `fx-pack-sheets.png`: all 69 fx@1 operators drawn by `deep-gpu` at a6d32e0763 (#161's taste sheets). All ten
  category sheets are byte-identical to the ones #161 recorded at 218b175a7f, an ancestor of the merge base, so the
  new declared costs change no pixel.
- `fx-singles-161-vs-pr.png`: #161's five single pictures beside this branch's. levels, curves and corner_pin
  differ by one 8-bit step on 39 to 168 of 71,680 pixels; the slice_shift title's ramp differs in colour because
  main's #1593 (33c05627d7) moved the clean look's accent from lagoon to graphite after #161 recorded. The branch
  changes no look or colour (pack.json changes only `cost`). A render at the merge base itself was not run: it was
  stopped at the hour's testing limit, waiting for a build grant.
- `slice-shift-title-a6d32e0763.apng`: the slice_shift title's six steps, frames 0 to 41, from `film2d`.

## Runs

- At a6d32e0763, once under one throttle grant (load average 35 to 41; `blind-run-a6d32e0763.txt`):
  `tests/acceptance/5196`, its AC2 redraft and #161's `ac13-taste`. 3 passed, 4 failed.
  - The redraft's AC2 passes again at rest by its reading (1.09 cores idle over the planted run): `FAIL`, `held`,
    all six named, 61 to 67% under.
  - AC1 fails again on a run not at rest (0.61 cores idle over both runs): 18 of the 21 outside, every one reading
    over its estimate, at 1.0 to 2.73 times the quiet readings. The estimates are the shipped build's, unchanged.
  - The redraft's wrong-program test fails as before: the unplanted run, loaded, read all six over their estimates.
  - The first draft's AC2 reads `INCONCLUSIVE` (not at rest) and is retired; its twin and AC1's twin pass.
  - #161's `ac13-taste` reads `INCONCLUSIVE`, as it does with no taste call recorded; it drew the pictures above.

- At 6ade133c99, once under one throttle grant (load average 20 to 31; `blind-run-6ade133c99.txt`):
  `tests/acceptance/5196`, its AC2 redraft `tests/acceptance/5196-redraft-c6bbcf65`, #466's `ac1-mosaic`, #205's
  `ac08-reweighed` and #161's `ac3-pack-check` and `ac4-cost`. 12 passed, 4 failed.
  - The redraft's AC2 test passes on a halved run at rest by its reading (6.12 cores idle, `gpu_others` 0.024): `FAIL`,
    `held`, and all six named.
  - #466, #205 and #161's tests pass, #466's mosaic among them. AC1's twin passes.
  - AC1 fails on a run not at rest (0.86 cores idle over both runs, `gpu_others` 0.043): `FAIL`, `held`, 20 of the 21
    outside, every one reading over its estimate (25 to 73% under), at 1.02 to 4.1 times the quiet readings.
  - The redraft's wrong-program test fails on its unplanted run, which came after its halved one and read the six 1.17
    to 1.55 times their largest quiet readings, so all six were outside with the weight whole. On the five quiet readings none
    of them is.
  - The first draft's two AC2 rows fail: its AC2 reads `INCONCLUSIVE`, not at rest, and its twin fails because the
    loaded unplanted run names every noise graph too. They judge AC2 as first worded and are retired to the redraft
    in `scripts/known-failures.json`, so they read as `LISTED`.
- At 497e564023, the shipped table: `cargo clippy -D warnings` on deep-canvas, deep-canvas-effects and deep-gpu-layer
  is clean; `cargo test -p deep-canvas -p deep-canvas-effects` passes 417 and 61, and the calibrate test in `deep-gpu`
  passes. An earlier request at 2e408e437f got no throttle grant in 60 minutes. `check_operator` estimates
  `mosaic.dissolve@1` at 0.01184, 21% under its declared 0.015 (0.00864 at a526d5886c), and accepts all 76 art and fx
  operators.
- At a526d5886c, the first roofline, `tests/acceptance/5196` once under the throttle and the GPU lease
  (`blind-run-a526d5886c.txt`), on a loaded machine: 1.26 cores idle over both runs (load average about 29 from other
  sessions' builds), `gpu_others` 0.000. The suite counts that as at rest (at least one idle core). AC1's twin, AC2
  and AC2's twin pass. AC1 fails: `FAIL`, `held`, 11 of the 21 shipped and fixture graphs outside the bound. Its
  readings run 1.01 to 2.66 times the quiet ones (`points.video@1` 0.0339 against 0.0124 to 0.0128), and every graph
  outside reads over its estimate. AC2: with noise halved the run fails, holds composed graphs and names all ten noise
  graphs.
- At a526d5886c, the neighbours: #466's AC1 fails (`mosaic.dissolve@1` estimated 0.00864, 42% under its declared
  0.015), which 2e408e437f answers; #205's `ac08-reweighed` and #161's `ac3-pack-check` and `ac4-cost` pass; #483's
  jump-flood fails 2 tests, as it does at the base 80408a1fe0 (operator.value refuses `k`). `cargo clippy -D warnings`
  on deep-canvas, deep-canvas-effects and deep-gpu-layer is clean.
- At ed6aa414ad: `cargo test -p deep-canvas -p deep-canvas-effects` (417 and 61 pass) and the calibrate test in
  `deep-gpu`; the suite was refused at `pixel_hash@1` before timing anything (`operator_refused`), which a526d5886c
  fixes. The comment ratchet, public text, doc ceilings, glossary and repo rules pass.
- At d31e4221b3, the additive table at rest (14.66 cores idle), in `blind-run-d31e4221b3.txt`: 8 of 21 outside, and
  arc@1, `fixture.noise@1` and `fx.roughen_edges@1` not named under the halved plant.
